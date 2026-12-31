package httpx

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"

	"personal-copilot/common/go/buildinfo"
)

// captureLogs sends slog to the returned buffer for the length of a test.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var logs bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(previous) })
	return &logs
}

func testMux() *http.ServeMux {
	mux := http.NewServeMux()
	AddHealth(mux, buildinfo.New("test", time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)))
	mux.Handle("GET /items/{id}", Handler(func(w http.ResponseWriter, r *http.Request) error {
		return WriteJSON(w, http.StatusOK, map[string]string{"id": r.PathValue("id")})
	}))
	mux.Handle("GET /problem", Handler(func(http.ResponseWriter, *http.Request) error {
		return fmt.Errorf("wrapped: %w", NewProblem(http.StatusConflict, "Email is already registered"))
	}))
	mux.Handle("GET /invalid", Handler(func(http.ResponseWriter, *http.Request) error {
		return Invalid([]string{"lat is out of range", "lon is out of range"})
	}))
	mux.Handle("GET /broken", Handler(func(http.ResponseWriter, *http.Request) error {
		return errors.New("secret detail")
	}))
	mux.Handle("GET /panic", Handler(func(http.ResponseWriter, *http.Request) error {
		panic("secret detail")
	}))
	mux.Handle("GET /late-panic", Handler(func(w http.ResponseWriter, _ *http.Request) error {
		w.WriteHeader(http.StatusOK)
		panic("secret detail")
	}))
	return mux
}

func request(t *testing.T, method, target, body string) *http.Request {
	t.Helper()
	return httptest.NewRequestWithContext(t.Context(), method, target, strings.NewReader(body))
}

func TestAnswers(t *testing.T) {
	captureLogs(t)
	const internal = `{"statusCode":500,"message":"Internal server error","error":"Internal Server Error"}`
	tests := []struct {
		method, path string
		status       int
		body         string
	}{
		{"GET", "/items/7", 200, `{"id":"7"}`},
		{"GET", "/health", 200, `{"status":"ok","service":"test","version":null,"builtAt":null,"startedAt":"2027-01-01T00:00:00Z"}`},
		{"GET", "/problem", 409, `{"statusCode":409,"message":"Email is already registered","error":"Conflict"}`},
		{"GET", "/invalid", 400, `{"statusCode":400,"message":["lat is out of range","lon is out of range"],"error":"Bad Request"}`},
		{"GET", "/broken", 500, internal},
		{"GET", "/panic", 500, internal},
		{"GET", "/nowhere", 404, `{"statusCode":404,"message":"Not Found","error":"Not Found"}`},
		{"POST", "/items/7", 405, `{"statusCode":405,"message":"Method Not Allowed","error":"Method Not Allowed"}`},
	}
	handler := Wrap(testMux())
	for _, tt := range tests {
		t.Run(tt.method+" "+tt.path, func(t *testing.T) {
			answer := httptest.NewRecorder()
			handler.ServeHTTP(answer, request(t, tt.method, tt.path, ""))
			if answer.Code != tt.status || answer.Body.String() != tt.body {
				t.Errorf("got  %d %s\nwant %d %s", answer.Code, answer.Body, tt.status, tt.body)
			}
			if got := answer.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
				t.Errorf("Content-Type = %q", got)
			}
			if allow := answer.Header().Get("Allow"); tt.status == 405 && allow != "GET, HEAD" {
				t.Errorf("Allow = %q", allow)
			}
		})
	}
}

func TestPanicAfterAnswerDropsTheConnection(t *testing.T) {
	captureLogs(t)
	defer func() {
		if cause, _ := recover().(error); !errors.Is(cause, http.ErrAbortHandler) {
			t.Errorf("recovered %v, want http.ErrAbortHandler", cause)
		}
	}()
	Wrap(testMux()).ServeHTTP(httptest.NewRecorder(), request(t, "GET", "/late-panic", ""))
}

func TestLogsAndSpansNameTheRoute(t *testing.T) {
	logs := captureLogs(t)
	spans := tracetest.NewSpanRecorder()
	previous := otel.GetTracerProvider()
	otel.SetTracerProvider(sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(spans)))
	t.Cleanup(func() { otel.SetTracerProvider(previous) })

	handler := Wrap(testMux())
	for _, path := range []string{"/items/private-id?q=private-query", "/broken", "/health"} {
		handler.ServeHTTP(httptest.NewRecorder(), request(t, "GET", path, ""))
	}

	var names []string
	for _, span := range spans.Ended() {
		names = append(names, span.Name()+" "+span.Status().Code.String())
	}
	if got, want := strings.Join(names, ", "), "GET /items/{id} Unset, GET /broken Error"; got != want {
		t.Errorf("spans = %s, want %s", got, want)
	}
	if text := logs.String(); !strings.Contains(text, `route="GET /items/{id}" status=200`) {
		t.Errorf("no line for the route in:\n%s", text)
	}
	if text := logs.String(); !strings.Contains(text, "secret detail") {
		t.Errorf("the cause of a 500 isn't logged:\n%s", text)
	}
	for _, private := range []string{"private-id", "private-query", "/health"} {
		if strings.Contains(logs.String(), private) {
			t.Errorf("%q is in the logs:\n%s", private, logs)
		}
	}
}

func TestTraceShowsWhyARequestWasRefused(t *testing.T) {
	type input struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	many := make([]string, 0, 20)
	for i := range 20 {
		many = append(many, fmt.Sprintf(`"extra%02d":1`, i))
	}
	tests := map[string]struct{ body, unknown, problem string }{
		"only known fields": {`{"email":"a","password":"b"}`, "", "refused"},
		"in another case":   {`{"email":"a","PASSWORD":"b"}`, "", "password must be written in this case"},
		"unknown fields":    {`{"email":"a","theme":"private-value","age":1}`, `["age","theme"]`, "refused"},
		"with a wrong type": {`{"email":1,"theme":"private-value"}`, `["theme"]`, "email has the wrong type"},
		"not JSON":          {`{"theme"`, "", "The body isn't valid JSON"},
		"a very long name":  {`{"` + strings.Repeat("x", 500) + `":1}`, `["` + strings.Repeat("x", 50) + `"]`, "refused"},
		"more than ten":     {"{" + strings.Join(many, ",") + "}", `["extra00","extra01","extra02","extra03","extra04","extra05","extra06","extra07","extra08","extra09"]`, "refused"},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			spans := tracetest.NewSpanRecorder()
			ctx, span := sdktrace.NewTracerProvider(sdktrace.WithSpanProcessor(spans)).Tracer("test").Start(t.Context(), "request")
			Handler(func(w http.ResponseWriter, r *http.Request) error {
				if _, err := ReadJSON[input](w, r); err != nil {
					return err
				}
				return NewProblem(http.StatusBadRequest, "refused")
			}).ServeHTTP(httptest.NewRecorder(), request(t, "POST", "/", tt.body).WithContext(ctx))
			span.End()

			got := map[string]string{}
			for _, attribute := range spans.Ended()[0].Attributes() {
				got[string(attribute.Key)] = attribute.Value.String()
			}
			if got["app.request.unknown_fields"] != tt.unknown || got["app.problem"] != tt.problem {
				t.Errorf("got %v\nwant %q, %q", got, tt.unknown, tt.problem)
			}
			if strings.Contains(fmt.Sprint(got), "private-value") {
				t.Errorf("a value is on the trace: %v", got)
			}
		})
	}
}

func TestReadJSON(t *testing.T) {
	type input struct {
		Name string  `json:"name"`
		Lat  float64 `json:"lat"`
	}
	padding := func(size int) string { return `{"name":"a","pad":"` + strings.Repeat("x", size) + `"}` }
	tests := map[string]struct {
		body   string
		status int // 0: accepted
	}{
		"valid":              {`{"name":"a","lat":1.5}`, 0},
		"unknown field":      {`{"name":"a","extra":true}`, 0},
		"trailing space":     {"{\"name\":\"a\"}\n", 0},
		"just under 100 kB":  {padding(100<<10 - 30), 0},
		"over 100 kB":        {padding(100 << 10), 413},
		"space over 100 kB":  {`{"name":"a"}` + strings.Repeat(" ", 100<<10), 413},
		"empty":              {"", 400},
		"cut short":          {`{"name":`, 400},
		"two values":         {`{"name":"a"}{"name":"b"}`, 400},
		"wrong type":         {`{"name":1}`, 400},
		"not an object":      {`[]`, 400},
		"another case":       {`{"Name":"a"}`, 400},
		"both cases":         {`{"name":"a","NAME":"b"}`, 400},
		"wrong nested value": {`{"lat":"north"}`, 400},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			got, err := ReadJSON[input](httptest.NewRecorder(), request(t, "POST", "/", tt.body))
			if tt.status == 0 {
				if err != nil || got.Name != "a" {
					t.Errorf("got %+v, %v", got, err)
				}
				return
			}
			if problem, ok := errors.AsType[*Problem](err); !ok || problem.Status != tt.status {
				t.Errorf("err = %#v, want a %d", err, tt.status)
			}
			if got != (input{}) {
				t.Errorf("a refused body still gave %+v", got)
			}
		})
	}
}

func TestUserID(t *testing.T) {
	r := request(t, "GET", "/", "")
	_, err := UserID(r)
	if problem, ok := errors.AsType[*Problem](err); !ok || problem.Status != 401 || problem.Message != "Missing forwarded user id" {
		t.Errorf("without the header: %#v", err)
	}
	r.Header.Set("X-User-Id", "42")
	if id, err := UserID(r); id != "42" || err != nil {
		t.Errorf("with the header: %q, %v", id, err)
	}
}

func TestServeFinishesRunningRequests(t *testing.T) {
	captureLogs(t)
	started, release := make(chan struct{}), make(chan struct{})
	mux := testMux()
	mux.HandleFunc("GET /slow", func(w http.ResponseWriter, _ *http.Request) {
		close(started)
		<-release
		_, _ = io.WriteString(w, "finished")
	})
	listener, err := new(net.ListenConfig).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := listener.Addr().String()
	ctx, stop := context.WithCancel(t.Context())
	served := make(chan error, 1)
	go func() { served <- serve(ctx, listener, Wrap(mux)) }()

	if err := CheckHealth(t.Context(), address); err != nil {
		t.Errorf("CheckHealth while running: %v", err)
	}

	answer := make(chan string, 1)
	go func() {
		r, _ := http.NewRequestWithContext(t.Context(), http.MethodGet, "http://"+address+"/slow", nil)
		response, err := new(http.Client).Do(r)
		if err != nil {
			answer <- err.Error()
			return
		}
		defer func() { _ = response.Body.Close() }()
		body, _ := io.ReadAll(response.Body)
		answer <- string(body)
	}()
	<-started
	stop()
	select {
	case err := <-served:
		t.Fatalf("stopped before the request finished: %v", err)
	case <-time.After(50 * time.Millisecond):
	}
	close(release)
	if got := <-answer; got != "finished" {
		t.Errorf("the running request got %q", got)
	}
	if err := <-served; err != nil {
		t.Errorf("serve = %v", err)
	}
	if err := CheckHealth(t.Context(), address); err == nil {
		t.Error("CheckHealth passed after the stop")
	}
}

func TestServeReportsATakenPort(t *testing.T) {
	listener, err := new(net.ListenConfig).Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	if err := Serve(t.Context(), listener.Addr().String(), http.NewServeMux()); err == nil {
		t.Error("no error")
	}
}

// Package httpx is the HTTP server every service runs: its limits, errors, logs and health.
package httpx

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"runtime/debug"
	"time"

	"go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"

	"personal-copilot/internal/platform/buildinfo"
)

const healthPath = "/health"

// Docker kills a container 10 seconds after asking it to stop; what's left is for flushing telemetry.
const shutdownTimeout = 7 * time.Second

// AddHealth answers GET /health.
func AddHealth(mux *http.ServeMux, info buildinfo.Info) {
	mux.Handle("GET "+healthPath, Handler(func(w http.ResponseWriter, _ *http.Request) error {
		return WriteJSON(w, http.StatusOK, struct {
			Status string `json:"status"`
			buildinfo.Info
		}{"ok", info})
	}))
}

// Wrap adds what every route needs: a span, a log line, errors in our shape, and a 500 for a panic.
func Wrap(mux *http.ServeMux) http.Handler {
	handler := logged(recovered(unmatched(mux)))
	return otelhttp.NewHandler(handler, "http.server",
		// The route's pattern, never the URL: ids in names make every request its own series.
		otelhttp.WithSpanNameFormatter(func(_ string, r *http.Request) string {
			if r.Pattern != "" {
				return r.Pattern
			}
			return r.Method
		}),
		otelhttp.WithFilter(func(r *http.Request) bool { return r.URL.Path != healthPath }),
	)
}

// Serve listens on address until ctx ends, then lets the running requests finish.
func Serve(ctx context.Context, address string, handler http.Handler) error {
	listener, err := new(net.ListenConfig).Listen(ctx, "tcp", address)
	if err != nil {
		return fmt.Errorf("listen: %w", err)
	}
	return serve(ctx, listener, handler)
}

func serve(ctx context.Context, listener net.Listener, handler http.Handler) error {
	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       2 * time.Minute,
		ErrorLog:          slog.NewLogLogger(slog.Default().Handler(), slog.LevelWarn),
	}
	stopped := make(chan error, 1)
	go func() { stopped <- server.Serve(listener) }()
	slog.InfoContext(ctx, "listening", "address", listener.Addr().String())

	select {
	case err := <-stopped:
		return fmt.Errorf("serve: %w", err)
	case <-ctx.Done():
	}
	slog.InfoContext(ctx, "stopping")
	timeout, cancel := context.WithTimeout(context.WithoutCancel(ctx), shutdownTimeout)
	defer cancel()
	if err := server.Shutdown(timeout); err != nil {
		return errors.Join(fmt.Errorf("finish running requests: %w", err), server.Close())
	}
	return nil
}

// CheckHealth asks a running service for its health: an image without a shell has no other way to do it.
func CheckHealth(ctx context.Context, address string) error {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+address+healthPath, nil)
	if err != nil {
		return fmt.Errorf("health request: %w", err)
	}
	response, err := new(http.Client).Do(request)
	if err != nil {
		return fmt.Errorf("ask for health: %w", err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("health answered %s", response.Status)
	}
	return nil
}

// unmatched answers an unknown path or method in our error shape; ServeMux would send plain text.
func unmatched(mux *http.ServeMux) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler, pattern := mux.Handler(r)
		if pattern != "" {
			mux.ServeHTTP(w, r)
			return
		}
		answer := &discarded{header: http.Header{}, status: http.StatusNotFound}
		handler.ServeHTTP(answer, r)
		if allow := answer.header.Get("Allow"); allow != "" {
			w.Header().Set("Allow", allow)
		}
		writeProblem(w, NewProblem(answer.status, http.StatusText(answer.status)))
	})
}

// recovered turns a panic into a 500. An answer already begun can't be changed, so its connection is dropped.
func recovered(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer := &recorder{ResponseWriter: w}
		defer func() {
			cause := recover()
			if cause == nil {
				return
			}
			if err, ok := cause.(error); ok && errors.Is(err, http.ErrAbortHandler) {
				panic(cause)
			}
			fail(r, "request panicked", fmt.Errorf("panic: %v", cause), "stack", string(debug.Stack()))
			if answer.status != 0 {
				panic(http.ErrAbortHandler)
			}
			writeProblem(w, NewProblem(http.StatusInternalServerError, "Internal server error"))
		}()
		next.ServeHTTP(answer, r)
	})
}

// logged writes one line per request, by its route: a URL may hold what a user typed.
func logged(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, started := r.Context(), time.Now()
		answer := &recorder{ResponseWriter: w}
		// Deferred, so a dropped connection is logged too.
		defer func() {
			status := answer.status
			if status == 0 {
				status = http.StatusOK
			}
			level := slog.LevelInfo
			if status >= http.StatusInternalServerError {
				level = slog.LevelError
			} else if r.URL.Path == healthPath {
				return
			}
			slog.Log(ctx, level, "request",
				"method", r.Method, "route", r.Pattern, "status", status, "ms", time.Since(started).Milliseconds())
		}()
		next.ServeHTTP(answer, r)
	})
}

type recorder struct {
	http.ResponseWriter
	status int
}

func (r *recorder) WriteHeader(status int) {
	if r.status == 0 && status >= http.StatusOK {
		r.status = status
	}
	r.ResponseWriter.WriteHeader(status)
}

func (r *recorder) Write(body []byte) (int, error) {
	if r.status == 0 {
		r.status = http.StatusOK
	}
	return r.ResponseWriter.Write(body)
}

// Unwrap lets http.ResponseController reach the connection.
func (r *recorder) Unwrap() http.ResponseWriter { return r.ResponseWriter }

type discarded struct {
	header http.Header
	status int
}

func (d *discarded) Header() http.Header            { return d.header }
func (d *discarded) Write(body []byte) (int, error) { return len(body), nil }
func (d *discarded) WriteHeader(status int)         { d.status = status }

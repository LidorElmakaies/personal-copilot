package httpx

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/trace"
)

// Problem is an error the client may see, in the shape every service answers with.
type Problem struct {
	Status  int    `json:"statusCode"`
	Message any    `json:"message"`
	Title   string `json:"error"`
}

// NewProblem has one message.
func NewProblem(status int, message string) *Problem {
	return &Problem{Status: status, Message: message, Title: http.StatusText(status)}
}

// Invalid is a 400 with one sentence for each field that breaks a rule.
func Invalid(problems []string) *Problem {
	return &Problem{Status: http.StatusBadRequest, Message: problems, Title: http.StatusText(http.StatusBadRequest)}
}

func (p *Problem) Error() string {
	if list, ok := p.Message.([]string); ok {
		return strings.Join(list, "; ")
	}
	message, _ := p.Message.(string)
	return message
}

// Handler is an HTTP handler that may fail: a *Problem is sent as it is, anything else is logged and sent as a bare 500.
type Handler func(w http.ResponseWriter, r *http.Request) error

func (h Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	err := h(w, r)
	if err == nil {
		return
	}
	problem, ok := errors.AsType[*Problem](err)
	if !ok {
		fail(r, "request failed", err)
		problem = NewProblem(http.StatusInternalServerError, "Internal server error")
	}
	trace.SpanFromContext(r.Context()).SetAttributes(attribute.String("app.problem", problem.Error()))
	writeProblem(w, problem)
}

func fail(r *http.Request, message string, err error, attrs ...any) {
	span := trace.SpanFromContext(r.Context())
	span.RecordError(err)
	span.SetStatus(codes.Error, message)
	slog.ErrorContext(r.Context(), message, append(attrs, "error", err)...)
}

func writeProblem(w http.ResponseWriter, problem *Problem) {
	// The client is gone if this fails: nobody is left to tell.
	_ = WriteJSON(w, problem.Status, problem)
}

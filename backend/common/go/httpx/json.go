package httpx

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"reflect"
	"slices"
	"strings"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
)

const maxJSONBody = 100 << 10

// WriteJSON sends value with a status.
func WriteJSON(w http.ResponseWriter, status int, value any) error {
	body, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("encode response: %w", err)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if _, err := w.Write(body); err != nil {
		return fmt.Errorf("write response: %w", err)
	}
	return nil
}

// ReadJSON decodes a request's body, up to 100 kB. Fields that T, a struct, doesn't have are ignored, as the contract
// says, and named on the trace.
func ReadJSON[T any](w http.ResponseWriter, r *http.Request) (T, error) {
	var value, zero T
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxJSONBody))
	if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
		return zero, NewProblem(http.StatusRequestEntityTooLarge, "The body is too large")
	}
	if err == nil {
		traceUnknownFields(r, body, reflect.TypeFor[T]())
		err = json.Unmarshal(body, &value)
	}
	if err == nil {
		return value, nil
	}
	if wrongType, ok := errors.AsType[*json.UnmarshalTypeError](err); ok && wrongType.Field != "" {
		return zero, Invalid([]string{wrongType.Field + " has the wrong type"})
	}
	return zero, NewProblem(http.StatusBadRequest, "The body isn't valid JSON")
}

// traceUnknownFields names the body's top-level fields that the struct doesn't have. Never their values: one may be a
// password. The client picks the names, so their number and length are limited.
func traceUnknownFields(r *http.Request, body []byte, target reflect.Type) {
	const maxNames, maxLength = 10, 50
	var sent map[string]json.RawMessage
	if target.Kind() != reflect.Struct || json.Unmarshal(body, &sent) != nil {
		return
	}
	for _, field := range reflect.VisibleFields(target) {
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		if name == "" {
			name = field.Name
		}
		// Like the decoder, which doesn't mind the case.
		maps.DeleteFunc(sent, func(key string, _ json.RawMessage) bool { return strings.EqualFold(key, name) })
	}
	if len(sent) == 0 {
		return
	}
	names := slices.Sorted(maps.Keys(sent))
	names = names[:min(len(names), maxNames)]
	for i, name := range names {
		names[i] = strings.ToValidUTF8(name[:min(len(name), maxLength)], "")
	}
	trace.SpanFromContext(r.Context()).SetAttributes(attribute.StringSlice("app.request.unknown_fields", names))
}

// UserID returns who the request is from. Gateway sets the header from the token it checked.
func UserID(r *http.Request) (string, error) {
	if id := r.Header.Get("X-User-Id"); id != "" {
		return id, nil
	}
	return "", NewProblem(http.StatusUnauthorized, "Missing forwarded user id")
}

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
// says, and named on the trace. One written in another case ("Email") is refused: the decoder would take it, but Gateway's
// rules, which mind the case, wouldn't have seen it.
func ReadJSON[T any](w http.ResponseWriter, r *http.Request) (T, error) {
	var value, zero T
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxJSONBody))
	if _, ok := errors.AsType[*http.MaxBytesError](err); ok {
		return zero, NewProblem(http.StatusRequestEntityTooLarge, "The body is too large")
	}
	if err == nil {
		if wrongCase := checkFields(r, body, reflect.TypeFor[T]()); len(wrongCase) > 0 {
			return zero, Invalid(wrongCase)
		}
		err = json.Unmarshal(body, &value)
	}
	if err == nil {
		return value, nil
	}
	if wrongType, ok := errors.AsType[*json.UnmarshalTypeError](err); ok {
		if wrongType.Field == "" {
			return zero, NewProblem(http.StatusBadRequest, "The body has a value of the wrong type")
		}
		return zero, Invalid([]string{wrongType.Field + " has the wrong type"})
	}
	return zero, NewProblem(http.StatusBadRequest, "The body isn't valid JSON")
}

// checkFields returns a problem for each of the struct's fields that the body has in another case, and names on the trace
// the body's top-level fields that the struct doesn't have. Never their values: one may be a password. The client picks the
// names, so their number and length are limited.
func checkFields(r *http.Request, body []byte, target reflect.Type) (wrongCase []string) {
	const maxNames, maxLength = 10, 50
	var sent map[string]json.RawMessage
	if target.Kind() != reflect.Struct || json.Unmarshal(body, &sent) != nil {
		return nil
	}
	for _, field := range reflect.VisibleFields(target) {
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		if name == "" {
			name = field.Name
		}
		delete(sent, name)
		known := len(sent)
		maps.DeleteFunc(sent, func(key string, _ json.RawMessage) bool { return strings.EqualFold(key, name) })
		if len(sent) < known {
			wrongCase = append(wrongCase, name+" must be written in this case")
		}
	}
	if len(sent) == 0 {
		return wrongCase
	}
	names := slices.Sorted(maps.Keys(sent))
	names = names[:min(len(names), maxNames)]
	for i, name := range names {
		names[i] = strings.ToValidUTF8(name[:min(len(name), maxLength)], "")
	}
	trace.SpanFromContext(r.Context()).SetAttributes(attribute.StringSlice("app.request.unknown_fields", names))
	return wrongCase
}

// UserID returns who the request is from. Gateway sets the header from the token it checked.
func UserID(r *http.Request) (string, error) {
	if id := r.Header.Get("X-User-Id"); id != "" {
		return id, nil
	}
	return "", NewProblem(http.StatusUnauthorized, "Missing forwarded user id")
}

// ReadValid is ReadJSON, then the body's own rules: Problems has a sentence for each broken one.
func ReadValid[T any, P interface {
	*T
	Problems() []string
}](w http.ResponseWriter, r *http.Request) (T, error) {
	value, err := ReadJSON[T](w, r)
	if err != nil {
		return value, err
	}
	if problems := P(&value).Problems(); len(problems) > 0 {
		return value, Invalid(problems)
	}
	return value, nil
}

// Package answers is what the routes send back: the JSON of each, and what each error becomes.
package answers

import (
	"net/http"
	"time"

	"personal-copilot/common/go/httpx"
)

// One sends a value in its shape: One(w, http.StatusOK, saved, answers.Card).
func One[T any](w http.ResponseWriter, status int, value T, shape func(T) any) error {
	return httpx.WriteJSON(w, status, shape(value))
}

// List sends values in their shape; none is [], never null.
func List[T any](w http.ResponseWriter, values []T, shape func(T) any) error {
	shaped := make([]any, len(values))
	for i, value := range values {
		shaped[i] = shape(value)
	}
	return httpx.WriteJSON(w, http.StatusOK, shaped)
}

func moment(at time.Time) time.Time { return at.UTC().Truncate(time.Millisecond) }

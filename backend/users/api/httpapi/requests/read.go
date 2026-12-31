// Package requests is what each route takes: its JSON, and what may be wrong with it.
package requests

import (
	"net/http"

	"personal-copilot/common/go/httpx"
)

// Read reads a request's body and checks its rules.
func Read[T any, P interface {
	*T
	Problems() []string
}](w http.ResponseWriter, r *http.Request) (T, error) {
	value, err := httpx.ReadJSON[T](w, r)
	if err != nil {
		return value, err
	}
	return value, invalidIfAny(P(&value).Problems())
}

func invalidIfAny(problems []string) error {
	if len(problems) == 0 {
		return nil
	}
	return httpx.Invalid(problems)
}

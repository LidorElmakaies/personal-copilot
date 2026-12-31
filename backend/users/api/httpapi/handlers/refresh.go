package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/requests"
)

// Refresh answers POST /auth/refresh.
func (h Handlers) Refresh(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.ReadValid[requests.Refresh](w, r)
	if err != nil {
		return err
	}
	tokens, err := h.app.Accounts().Refresh(r.Context(), *in.RefreshToken)
	if err != nil {
		return err
	}
	return answers.Tokens(w, http.StatusOK, tokens)
}

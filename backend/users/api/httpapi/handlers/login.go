package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/requests"
)

// Login answers POST /auth/login.
func (h Handlers) Login(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.ReadValid[requests.Login](w, r)
	if err != nil {
		return err
	}
	tokens, err := h.app.Accounts().Login(r.Context(), in.Email, *in.Password)
	if err != nil {
		return err
	}
	return answers.Tokens(w, http.StatusOK, tokens)
}

package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/requests"
	"personal-copilot/users/models"
)

// Register answers POST /auth/register.
func (h Handlers) Register(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.ReadValid[requests.Register](w, r)
	if err != nil {
		return err
	}
	tokens, err := h.app.Accounts().Register(r.Context(), in.Email, in.Password,
		models.Details{FirstName: in.FirstName.Value, LastName: in.LastName.Value, Phone: in.Phone.Value})
	if err != nil {
		return err
	}
	return answers.Tokens(w, http.StatusCreated, tokens)
}

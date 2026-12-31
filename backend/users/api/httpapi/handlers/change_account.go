package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/requests"
	"personal-copilot/users/models"
)

// ChangeAccount answers POST /auth/account.
func (h Handlers) ChangeAccount(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.ReadValid[requests.ChangeAccount](w, r)
	if err != nil {
		return err
	}
	if in.NewEmail == nil && in.NewPassword == nil {
		return httpx.NewProblem(http.StatusBadRequest, "At least one of newEmail or newPassword is required")
	}
	tokens, err := h.app.Accounts().Change(r.Context(), in.Email, *in.CurrentPassword,
		models.CredentialsChange{Email: in.NewEmail, Password: in.NewPassword})
	if err != nil {
		return err
	}
	return answers.Tokens(w, http.StatusOK, tokens)
}

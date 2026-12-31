package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/requests"
)

// DeleteAccount answers DELETE /auth/account.
func (h Handlers) DeleteAccount(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.ReadValid[requests.DeleteAccount](w, r)
	if err != nil {
		return err
	}
	if err := h.app.Accounts().Delete(r.Context(), in.Email, *in.CurrentPassword); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

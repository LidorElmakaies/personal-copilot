package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/requests"
)

// Logout answers POST /auth/logout.
func (h Handlers) Logout(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.ReadValid[requests.Refresh](w, r)
	if err != nil {
		return err
	}
	if err := h.app.Accounts().Logout(r.Context(), *in.RefreshToken); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

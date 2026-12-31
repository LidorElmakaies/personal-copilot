package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/models"
)

// GetProfile answers GET /users/me.
func (h Handlers) GetProfile(w http.ResponseWriter, r *http.Request) error {
	id, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	profile, err := h.app.Profiles().Get(r.Context(), models.UserID(id))
	if err != nil {
		return err
	}
	return answers.Profile(w, profile)
}

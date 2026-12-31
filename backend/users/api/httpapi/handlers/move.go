package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/requests"
	"personal-copilot/users/models"
)

// Move answers PUT /users/me/location.
func (h Handlers) Move(w http.ResponseWriter, r *http.Request) error {
	id, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	in, err := httpx.ReadValid[requests.Move](w, r)
	if err != nil {
		return err
	}
	profile, err := h.app.Profiles().Move(r.Context(), models.UserID(id), *in.Lat, *in.Lon)
	if err != nil {
		return err
	}
	return answers.Profile(w, profile)
}

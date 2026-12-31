package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/requests"
	"personal-copilot/users/models"
)

// EditProfile answers PATCH /users/me.
func (h Handlers) EditProfile(w http.ResponseWriter, r *http.Request) error {
	id, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	in, err := httpx.ReadValid[requests.Details](w, r)
	if err != nil {
		return err
	}
	change := models.DetailsChange{FirstName: in.FirstName.Edit, LastName: in.LastName.Edit, Phone: in.Phone.Edit}
	if change.Empty() {
		return httpx.NewProblem(http.StatusBadRequest, "Nothing to update")
	}
	profile, err := h.app.Profiles().Edit(r.Context(), models.UserID(id), change)
	if err != nil {
		return err
	}
	return answers.Profile(w, profile)
}

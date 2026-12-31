package handlers

import (
	"net/http"

	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
	"personal-copilot/finance/models"
)

// EditEntry answers PATCH /finance/entries/{id}.
func (h Handlers) EditEntry(w http.ResponseWriter, r *http.Request) error {
	user, in, err := userAndBody[requests.EditEntry](w, r)
	if err != nil {
		return err
	}
	entry, err := h.app.Entries().Edit(r.Context(), user, models.EntryID(r.PathValue("id")), in.Change())
	if err != nil {
		return err
	}
	return answers.One(w, http.StatusOK, entry, answers.Entry)
}

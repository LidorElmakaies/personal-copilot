package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/models"
)

// DeleteEntry answers DELETE /finance/entries/{id}.
func (h Handlers) DeleteEntry(w http.ResponseWriter, r *http.Request) error {
	user, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	if err := h.app.Entries().Delete(r.Context(), models.UserID(user), models.EntryID(r.PathValue("id"))); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

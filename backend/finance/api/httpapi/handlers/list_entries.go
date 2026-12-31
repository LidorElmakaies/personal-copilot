package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/models"
)

// ListEntries answers GET /finance/entries?month=2027-01.
func (h Handlers) ListEntries(w http.ResponseWriter, r *http.Request) error {
	user, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	entries, err := h.app.Entries().Month(r.Context(), models.UserID(user), models.Month(r.URL.Query().Get("month")))
	if err != nil {
		return err
	}
	return answers.List(w, entries, answers.Entry)
}

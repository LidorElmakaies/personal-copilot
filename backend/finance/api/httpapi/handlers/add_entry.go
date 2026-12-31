package handlers

import (
	"net/http"

	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
)

// AddEntry answers POST /finance/entries.
func (h Handlers) AddEntry(w http.ResponseWriter, r *http.Request) error {
	user, in, err := userAndBody[requests.NewEntry](w, r)
	if err != nil {
		return err
	}
	entry, err := h.app.Entries().Add(r.Context(), user, in.ClientID, in.Fields())
	if err != nil {
		return err
	}
	return answers.One(w, http.StatusCreated, entry, answers.Entry)
}

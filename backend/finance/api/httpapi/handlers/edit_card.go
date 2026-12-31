package handlers

import (
	"net/http"

	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
	"personal-copilot/finance/models"
)

// EditCard answers PATCH /finance/cards/{id}.
func (h Handlers) EditCard(w http.ResponseWriter, r *http.Request) error {
	user, in, err := userAndBody[requests.EditCard](w, r)
	if err != nil {
		return err
	}
	card, err := h.app.Cards().SetBillingDay(r.Context(), user, models.CardID(r.PathValue("id")), in.BillingDay)
	if err != nil {
		return err
	}
	return answers.One(w, http.StatusOK, card, answers.Card)
}

package handlers

import (
	"net/http"

	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
)

// AddCard answers POST /finance/cards.
func (h Handlers) AddCard(w http.ResponseWriter, r *http.Request) error {
	user, in, err := userAndBody[requests.NewCard](w, r)
	if err != nil {
		return err
	}
	card, err := h.app.Cards().Add(r.Context(), user, in.CardLast4)
	if err != nil {
		return err
	}
	return answers.One(w, http.StatusCreated, card, answers.Card)
}

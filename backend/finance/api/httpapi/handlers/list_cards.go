package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/models"
)

// ListCards answers GET /finance/cards.
func (h Handlers) ListCards(w http.ResponseWriter, r *http.Request) error {
	user, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	cards, err := h.app.Cards().List(r.Context(), models.UserID(user))
	if err != nil {
		return err
	}
	return answers.List(w, cards, answers.Card)
}

package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/models"
)

// RemoveCard answers DELETE /finance/cards/{id}.
func (h Handlers) RemoveCard(w http.ResponseWriter, r *http.Request) error {
	user, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	if err := h.app.Cards().Remove(r.Context(), models.UserID(user), models.CardID(r.PathValue("id"))); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

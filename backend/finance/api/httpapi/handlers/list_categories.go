package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
	"personal-copilot/finance/models"
)

// ListCategories answers GET /finance/categories.
func (h Handlers) ListCategories(w http.ResponseWriter, r *http.Request) error {
	user, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	categories, err := h.app.Categories().List(r.Context(), models.UserID(user), requests.Language(r))
	if err != nil {
		return err
	}
	return answers.List(w, categories, answers.Category)
}

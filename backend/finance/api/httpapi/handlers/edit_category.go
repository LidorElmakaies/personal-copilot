package handlers

import (
	"net/http"

	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
	"personal-copilot/finance/models"
)

// EditCategory answers PATCH /finance/categories/{id}.
func (h Handlers) EditCategory(w http.ResponseWriter, r *http.Request) error {
	user, in, err := userAndBody[requests.EditCategory](w, r)
	if err != nil {
		return err
	}
	category, err := h.app.Categories().Edit(r.Context(), user, models.CategoryID(r.PathValue("id")), in.Change())
	if err != nil {
		return err
	}
	return answers.One(w, http.StatusOK, category, answers.Category)
}

package handlers

import (
	"net/http"

	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/requests"
	"personal-copilot/finance/models"
)

// AddCategory answers POST /finance/categories.
func (h Handlers) AddCategory(w http.ResponseWriter, r *http.Request) error {
	user, in, err := userAndBody[requests.NewCategory](w, r)
	if err != nil {
		return err
	}
	category, err := h.app.Categories().Add(r.Context(), user, requests.Language(r), models.CategoryLook(in))
	if err != nil {
		return err
	}
	return answers.One(w, http.StatusCreated, category, answers.Category)
}

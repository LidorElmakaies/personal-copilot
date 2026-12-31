// Package handlers has one handler for each route.
package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/application"
	"personal-copilot/finance/models"
)

// Handlers answer the routes, each in a file of its own: read the request, call one use case, send its answer.
type Handlers struct {
	app application.Providers
}

// New returns the handlers over the use cases.
func New(app application.Providers) Handlers { return Handlers{app} }

// userAndBody is who the request is from, and its JSON.
func userAndBody[T any](w http.ResponseWriter, r *http.Request) (models.UserID, T, error) {
	var none T
	user, err := httpx.UserID(r)
	if err != nil {
		return "", none, err
	}
	body, err := httpx.ReadJSON[T](w, r)
	return models.UserID(user), body, err
}

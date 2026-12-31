// Package handlers has one handler for each route.
package handlers

import (
	"personal-copilot/users/application"
)

// Handlers answer the routes, each in a file of its own: read the request, call one use case, send its answer.
type Handlers struct {
	app application.Providers
}

// New returns the handlers over the use cases.
func New(app application.Providers) Handlers { return Handlers{app} }

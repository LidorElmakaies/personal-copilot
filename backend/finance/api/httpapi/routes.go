package httpapi

import (
	"net/http"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/api/httpapi/answers"
	"personal-copilot/finance/api/httpapi/handlers"
	"personal-copilot/finance/application"
)

// Routes answers /finance/* and /health.
func Routes(info buildinfo.Info, app application.Providers) http.Handler {
	h := handlers.New(app)
	routes := map[string]httpx.Handler{
		"GET /finance/ping":              handlers.Ping,
		"GET /finance/cards":             h.ListCards,
		"POST /finance/cards":            h.AddCard,
		"PATCH /finance/cards/{id}":      h.EditCard,
		"DELETE /finance/cards/{id}":     h.RemoveCard,
		"GET /finance/categories":        h.ListCategories,
		"POST /finance/categories":       h.AddCategory,
		"PATCH /finance/categories/{id}": h.EditCategory,
		"GET /finance/entries":           h.ListEntries,
		"POST /finance/entries":          h.AddEntry,
		"PATCH /finance/entries/{id}":    h.EditEntry,
		"DELETE /finance/entries/{id}":   h.DeleteEntry,
	}
	mux := http.NewServeMux()
	httpx.AddHealth(mux, info)
	for route, handler := range routes {
		mux.Handle(route, answers.Errors(handler))
	}
	return httpx.Wrap(mux)
}

package httpapi

import (
	"net/http"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/httpx"
	"personal-copilot/users/api/httpapi/answers"
	"personal-copilot/users/api/httpapi/handlers"
	"personal-copilot/users/application"
)

// Routes answers /auth/*, /users/me* and /health.
func Routes(info buildinfo.Info, app application.Providers) http.Handler {
	h := handlers.New(app)
	routes := map[string]httpx.Handler{
		"POST /auth/register":    h.Register,
		"POST /auth/login":       h.Login,
		"POST /auth/refresh":     h.Refresh,
		"POST /auth/logout":      h.Logout,
		"POST /auth/account":     h.ChangeAccount,
		"DELETE /auth/account":   h.DeleteAccount,
		"GET /users/me":          h.GetProfile,
		"PATCH /users/me":        h.EditProfile,
		"PUT /users/me/location": h.Move,
	}
	mux := http.NewServeMux()
	httpx.AddHealth(mux, info)
	for route, handler := range routes {
		mux.Handle(route, answers.Errors(handler))
	}
	return httpx.Wrap(mux)
}

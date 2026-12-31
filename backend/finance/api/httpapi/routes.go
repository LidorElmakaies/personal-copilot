package httpapi

import (
	"net/http"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/api/httpapi/handlers"
)

// Routes answers /finance/* and /health.
func Routes(info buildinfo.Info) http.Handler {
	mux := http.NewServeMux()
	httpx.AddHealth(mux, info)
	mux.Handle("GET /finance/ping", httpx.Handler(handlers.Ping))
	return httpx.Wrap(mux)
}

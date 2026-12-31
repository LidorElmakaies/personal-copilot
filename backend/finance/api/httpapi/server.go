// Package httpapi is the finance service over HTTP: docs/specs/services.md says what each route answers.
package httpapi

import (
	"context"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/application"
)

const port = ":8002"

// Serve answers requests until ctx ends.
func Serve(ctx context.Context, info buildinfo.Info, app application.Providers) error {
	return httpx.Serve(ctx, port, Routes(info, app))
}

// CheckHealth asks the running service for its health; the image's health check runs it.
func CheckHealth(ctx context.Context, _ []string) error {
	return httpx.CheckHealth(ctx, "127.0.0.1"+port)
}

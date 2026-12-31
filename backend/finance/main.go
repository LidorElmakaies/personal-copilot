// The finance service: what the user spent and received, by category and card. The monthly check comes later.
package main

import (
	"context"
	"time"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/service"
	"personal-copilot/finance/api/httpapi"
	usecases "personal-copilot/finance/application/factory"
	infrastructure "personal-copilot/finance/infrastructure/factory"
)

func main() {
	service.Run("finance", serve, service.Commands{"healthcheck": httpapi.CheckHealth})
}

func serve(ctx context.Context, info buildinfo.Info) error {
	settings, err := loadConfig()
	if err != nil {
		return err
	}
	outside, stop, err := infrastructure.New(ctx, settings)
	if err != nil {
		return err
	}
	defer stop()
	return httpapi.Serve(ctx, info, usecases.New(outside, time.Now))
}

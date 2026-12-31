// The finance service: spending entries and the monthly check. So far it only starts, with an empty schema.
package main

import (
	"context"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/service"
	"personal-copilot/finance/api/httpapi"
	"personal-copilot/finance/infrastructure/postgres"
)

func main() {
	service.Run("finance", serve, service.Commands{"healthcheck": httpapi.CheckHealth})
}

func serve(ctx context.Context, info buildinfo.Info) error {
	settings, err := loadConfig()
	if err != nil {
		return err
	}
	pool, err := postgres.Open(ctx, settings.databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	return httpapi.Serve(ctx, info)
}

// The users service: accounts, in front of Keycloak, and profiles.
package main

import (
	"context"
	"time"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/service"
	"personal-copilot/users/api/cli"
	"personal-copilot/users/api/httpapi"
	"personal-copilot/users/application"
	usecases "personal-copilot/users/application/factory"
	infrastructure "personal-copilot/users/infrastructure/factory"
)

func main() {
	service.Run("users", serve, service.Commands{
		"healthcheck": httpapi.CheckHealth,
		"set-role":    setRole,
	})
}

func serve(ctx context.Context, info buildinfo.Info) error {
	app, stop, err := build(ctx)
	if err != nil {
		return err
	}
	defer stop()
	return httpapi.Serve(ctx, info, app)
}

func setRole(ctx context.Context, args []string) error {
	app, stop, err := build(ctx)
	if err != nil {
		return err
	}
	defer stop()
	return cli.SetRole(ctx, app, args)
}

// build puts the layers together, the same for every way in.
func build(ctx context.Context) (app application.Providers, stop func(), err error) {
	settings, err := loadConfig()
	if err != nil {
		return app, nil, err
	}
	outside, stop, err := infrastructure.New(ctx, settings)
	if err != nil {
		return app, nil, err
	}
	return usecases.New(outside, time.Now), stop, nil
}

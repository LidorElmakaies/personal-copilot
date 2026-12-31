// The users service: accounts, in front of Keycloak, and profiles.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/config"
	"personal-copilot/common/go/httpx"
	"personal-copilot/common/go/otel"
	"personal-copilot/common/go/postgres"
	"personal-copilot/users/api"
	"personal-copilot/users/application"
	"personal-copilot/users/infrastructure/keycloak"
	store "personal-copilot/users/infrastructure/postgres"
)

const (
	service = "users"
	port    = ":8001"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	run := serve
	if len(os.Args) > 1 && os.Args[1] == "healthcheck" {
		run = func(ctx context.Context) error { return httpx.CheckHealth(ctx, "127.0.0.1"+port) }
	}
	if err := run(ctx); err != nil {
		slog.ErrorContext(ctx, "stopped", "error", err)
		os.Exit(1)
	}
}

func serve(ctx context.Context) (err error) {
	info := buildinfo.New(service, time.Now())
	flush, err := otel.Start(ctx, service, info.Version)
	if err != nil {
		return fmt.Errorf("start telemetry: %w", err)
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		err = errors.Join(err, flush(ctx))
	}()

	var env config.Env
	databaseURL := env.String("DATABASE_URL")
	keycloakSecret := env.String("KEYCLOAK_USERS_SECRET")
	keycloakURL := env.Or("KEYCLOAK_URL", "http://keycloak:8080")
	adminEmail, adminPassword := env.Or("ADMIN_EMAIL", ""), env.Or("ADMIN_PASSWORD", "")
	if err := env.Err(); err != nil {
		return fmt.Errorf("settings: %w", err)
	}

	pool, err := postgres.Open(ctx, databaseURL)
	if err != nil {
		return fmt.Errorf("open the database: %w", err)
	}
	defer pool.Close()
	migrations, err := store.Migrations()
	if err != nil {
		return fmt.Errorf("find the migrations: %w", err)
	}
	if err := postgres.Migrate(ctx, pool, store.Schema, migrations); err != nil {
		return err
	}

	users := store.NewStore(pool)
	accounts := application.NewAccounts(keycloak.New(keycloakURL, keycloakSecret), users)
	if err := seedAdmin(ctx, accounts, adminEmail, adminPassword); err != nil {
		return fmt.Errorf("make the admin account: %w", err)
	}

	mux := http.NewServeMux()
	httpx.AddHealth(mux, info)
	api.AddRoutes(mux, accounts, application.NewProfiles(users, time.Now))
	return httpx.Serve(ctx, port, httpx.Wrap(mux))
}

func seedAdmin(ctx context.Context, accounts *application.Accounts, email, password string) error {
	if email == "" || password == "" {
		slog.InfoContext(ctx, "no admin account: ADMIN_EMAIL and ADMIN_PASSWORD aren't both set")
		return nil
	}
	made, err := accounts.SeedAdmin(ctx, email, password)
	if made {
		slog.InfoContext(ctx, "admin account made")
	}
	return err
}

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
	"personal-copilot/users/models"
)

const (
	service = "users"
	port    = ":8001"

	keycloakURL = "http://keycloak:8080"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	run := serve
	switch args := os.Args[1:]; {
	case len(args) == 0:
	case len(args) == 1 && args[0] == "healthcheck":
		run = func(ctx context.Context) error { return httpx.CheckHealth(ctx, "127.0.0.1"+port) }
	case len(args) == 3 && args[0] == "set-role":
		run = func(ctx context.Context) error { return setRole(ctx, args[1], args[2]) }
	default:
		run = func(context.Context) error { return errors.New("unknown command") }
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

	mux := http.NewServeMux()
	httpx.AddHealth(mux, info)
	api.AddRoutes(mux, accounts, application.NewProfiles(users, time.Now))
	return httpx.Serve(ctx, port, httpx.Wrap(mux))
}

// setRole is "/service set-role <id> <role>", run in the container by scripts/admin.js. It's not a route, so nobody can
// reach it from outside this PC.
func setRole(ctx context.Context, id, role string) error {
	var env config.Env
	secret := env.String("KEYCLOAK_USERS_SECRET")
	if err := env.Err(); err != nil {
		return fmt.Errorf("settings: %w", err)
	}
	accounts := application.NewAccounts(keycloak.New(keycloakURL, secret), nil)
	return accounts.SetRole(ctx, models.UserID(id), models.Role(role))
}

// Package factory chooses the technology behind each interface of infrastructure, and how long it lives.
package factory

import (
	"context"

	"personal-copilot/common/go/di"
	"personal-copilot/users/infrastructure"
	"personal-copilot/users/infrastructure/keycloak"
	"personal-copilot/users/infrastructure/postgres"
)

// Settings is what the technologies are told from outside.
type Settings struct {
	DatabaseURL    string
	KeycloakURL    string
	KeycloakSecret string
}

// New connects to what has to be there at start. Call stop when the service ends.
func New(ctx context.Context, settings Settings) (providers infrastructure.Providers, stop func(), err error) {
	pool, err := postgres.Open(ctx, settings.DatabaseURL)
	if err != nil {
		return infrastructure.Providers{}, nil, err
	}
	return infrastructure.Providers{
		// Always one: it keeps our token for Keycloak, and its connections.
		Identity: di.Singleton(func() infrastructure.Identity {
			return keycloak.New(settings.KeycloakURL, settings.KeycloakSecret)
		}),
		Users:    di.Singleton(func() infrastructure.UserStore { return postgres.NewUserStore(pool) }),
		Profiles: di.Singleton(func() infrastructure.ProfileStore { return postgres.NewProfileStore(pool) }),
	}, pool.Close, nil
}

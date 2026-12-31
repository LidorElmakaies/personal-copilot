package main

import (
	"fmt"

	"personal-copilot/common/go/config"
	"personal-copilot/users/infrastructure/factory"
)

// loadConfig reads everything the service is told from outside; docs/users/environment.md explains each.
func loadConfig() (factory.Settings, error) {
	var env config.Env
	settings := factory.Settings{
		DatabaseURL:    env.String("DATABASE_URL"),
		KeycloakURL:    "http://keycloak:8080", // the same in every stack
		KeycloakSecret: env.String("KEYCLOAK_USERS_SECRET"),
	}
	if err := env.Err(); err != nil {
		return factory.Settings{}, fmt.Errorf("settings: %w", err)
	}
	return settings, nil
}

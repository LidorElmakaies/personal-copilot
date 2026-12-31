package main

import (
	"fmt"

	"personal-copilot/common/go/config"
	"personal-copilot/finance/infrastructure/factory"
)

// loadConfig reads everything the service is told from outside; docs/finance/environment.md explains each.
func loadConfig() (factory.Settings, error) {
	var env config.Env
	settings := factory.Settings{DatabaseURL: env.String("DATABASE_URL")}
	if err := env.Err(); err != nil {
		return factory.Settings{}, fmt.Errorf("settings: %w", err)
	}
	return settings, nil
}

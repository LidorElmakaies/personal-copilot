package main

import (
	"fmt"

	"personal-copilot/common/go/config"
)

// settings is everything the service is told from outside; docs/finance/environment.md explains each.
type settings struct {
	databaseURL string
}

func loadConfig() (settings, error) {
	var env config.Env
	loaded := settings{databaseURL: env.String("DATABASE_URL")}
	if err := env.Err(); err != nil {
		return settings{}, fmt.Errorf("settings: %w", err)
	}
	return loaded, nil
}

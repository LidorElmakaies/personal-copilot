// Package config reads a service's settings from the environment.
package config

import (
	"errors"
	"fmt"
	"os"
)

// Env reads variables and remembers the missing ones, so a service reports them all at once.
type Env struct {
	missing []error
}

// String returns a variable that must be set.
func (e *Env) String(name string) string {
	value := os.Getenv(name)
	if value == "" {
		e.missing = append(e.missing, fmt.Errorf("%s is not set", name))
	}
	return value
}

// Or returns a variable, or fallback when it isn't set.
func (e *Env) Or(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

// Err returns every missing variable, by name only.
func (e *Env) Err() error {
	return errors.Join(e.missing...)
}

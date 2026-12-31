package config_test

import (
	"testing"

	"personal-copilot/internal/platform/config"
)

func TestEnv(t *testing.T) {
	t.Setenv("SET", "value")
	t.Setenv("EMPTY", "")

	var env config.Env
	if got := env.String("SET"); got != "value" {
		t.Errorf("String(SET) = %q", got)
	}
	if got := env.Or("SET", "fallback"); got != "value" {
		t.Errorf("Or(SET) = %q", got)
	}
	if got := env.Or("EMPTY", "fallback"); got != "fallback" {
		t.Errorf("Or(EMPTY) = %q", got)
	}
	if err := env.Err(); err != nil {
		t.Errorf("Err() = %v, want nil", err)
	}

	env.String("EMPTY")
	env.String("UNSET_VARIABLE")
	want := "EMPTY is not set\nUNSET_VARIABLE is not set"
	if err := env.Err(); err == nil || err.Error() != want {
		t.Errorf("Err() = %v, want %q", err, want)
	}
}

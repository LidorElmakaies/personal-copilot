package service

import (
	"context"
	"errors"
	"slices"
	"testing"

	"personal-copilot/common/go/buildinfo"
)

func TestRun(t *testing.T) {
	t.Setenv("OTEL_EXPORTER_OTLP_ENDPOINT", "")
	errServed, errCommand := errors.New("served"), errors.New("command")
	var got []string
	serve := func(_ context.Context, info buildinfo.Info) error {
		got = []string{info.Service}
		return errServed
	}
	commands := Commands{"set": func(_ context.Context, args []string) error {
		got = args
		return errCommand
	}}
	cases := []struct {
		name string
		args []string
		want error
		got  []string
	}{
		{"no command serves", nil, errServed, []string{"users"}},
		{"a command gets the rest", []string{"set", "a", "b"}, errCommand, []string{"a", "b"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got = nil
			if err := run(t.Context(), "users", c.args, serve, commands); !errors.Is(err, c.want) || !slices.Equal(got, c.got) {
				t.Errorf("err = %v, got = %q", err, got)
			}
		})
	}
	got = nil
	if err := run(t.Context(), "users", []string{"other"}, serve, commands); err == nil || got != nil {
		t.Errorf("unknown command: err = %v, got = %q", err, got)
	}
}

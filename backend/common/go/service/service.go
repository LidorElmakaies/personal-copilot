// Package service runs a service's process: its commands, its signals and its telemetry.
package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/otel"
)

// Serve runs until ctx ends.
type Serve func(ctx context.Context, info buildinfo.Info) error

// Commands are what the program does instead of serving, by its first argument. Each gets the arguments after it.
type Commands map[string]func(ctx context.Context, args []string) error

// Run is a service's whole main: it serves, or runs a command, until it's done or told to stop.
func Run(name string, serve Serve, commands Commands) {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	err := run(ctx, name, os.Args[1:], serve, commands)
	stop()
	if err != nil {
		slog.ErrorContext(ctx, "stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, name string, args []string, serve Serve, commands Commands) error {
	if len(args) == 0 {
		return withTelemetry(ctx, buildinfo.New(name, time.Now()), serve)
	}
	command, known := commands[args[0]]
	if !known {
		return fmt.Errorf("unknown command %q", args[0])
	}
	return command(ctx, args[1:])
}

func withTelemetry(ctx context.Context, info buildinfo.Info, serve Serve) (err error) {
	flush, err := otel.Start(ctx, info.Service, info.Version)
	if err != nil {
		return fmt.Errorf("start telemetry: %w", err)
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		err = errors.Join(err, flush(ctx))
	}()
	return serve(ctx, info)
}

// Package buildinfo says which build of a service is running.
package buildinfo

import "time"

// Set by the Dockerfile's -ldflags; empty outside an image.
var (
	version string
	builtAt string
)

// Info is what GET /health answers beside its status.
type Info struct {
	Service   string    `json:"service"`
	Version   *string   `json:"version"`
	BuiltAt   *string   `json:"builtAt"`
	StartedAt time.Time `json:"startedAt"`
}

// New describes the running build of a service that started at startedAt.
func New(service string, startedAt time.Time) Info {
	return Info{
		Service:   service,
		Version:   orNil(version),
		BuiltAt:   orNil(builtAt),
		StartedAt: startedAt.UTC().Truncate(time.Millisecond),
	}
}

func orNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

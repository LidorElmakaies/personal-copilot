// Package factory chooses the technology behind each interface of infrastructure, and how long it lives.
package factory

import (
	"context"

	"personal-copilot/common/go/di"
	"personal-copilot/finance/infrastructure"
	"personal-copilot/finance/infrastructure/postgres"
)

// Settings is what the technologies are told from outside.
type Settings struct {
	DatabaseURL string
}

// New connects to what has to be there at start. Call stop when the service ends.
func New(ctx context.Context, settings Settings) (providers infrastructure.Providers, stop func(), err error) {
	pool, err := postgres.Open(ctx, settings.DatabaseURL)
	if err != nil {
		return infrastructure.Providers{}, nil, err
	}
	return infrastructure.Providers{
		Cards:      di.Singleton(func() infrastructure.CardStore { return postgres.NewCardStore(pool) }),
		Categories: di.Singleton(func() infrastructure.CategoryStore { return postgres.NewCategoryStore(pool) }),
		Entries:    di.Singleton(func() infrastructure.EntryStore { return postgres.NewEntryStore(pool) }),
	}, pool.Close, nil
}

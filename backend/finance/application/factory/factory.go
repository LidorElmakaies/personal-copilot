// Package factory chooses the implementation of each interface of application, and how long it lives.
package factory

import (
	"time"

	"personal-copilot/common/go/di"
	"personal-copilot/finance/application"
	"personal-copilot/finance/application/cards"
	"personal-copilot/finance/application/categories"
	"personal-copilot/finance/application/entries"
	"personal-copilot/finance/infrastructure"
)

// New builds the use cases over what outside gives; now is the clock.
func New(outside infrastructure.Providers, now func() time.Time) application.Providers {
	return application.Providers{
		Cards:      di.Singleton(func() application.Cards { return cards.New(outside.Cards()) }),
		Categories: di.Singleton(func() application.Categories { return categories.New(outside.Categories()) }),
		Entries: di.Singleton(func() application.Entries {
			return entries.New(outside.Entries(), outside.Cards(), outside.Categories(), now)
		}),
	}
}

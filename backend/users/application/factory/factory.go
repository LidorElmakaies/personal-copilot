// Package factory chooses the implementation of each interface of application, and how long it lives.
package factory

import (
	"time"

	"personal-copilot/common/go/di"
	"personal-copilot/users/application"
	"personal-copilot/users/application/accounts"
	"personal-copilot/users/application/profiles"
	"personal-copilot/users/infrastructure"
)

// New builds the use cases over what outside gives; now is the clock.
func New(outside infrastructure.Providers, now func() time.Time) application.Providers {
	return application.Providers{
		Accounts: di.Singleton(func() application.Accounts { return accounts.New(outside.Identity(), outside.Users()) }),
		Profiles: di.Singleton(func() application.Profiles { return profiles.New(outside.Profiles(), now) }),
	}
}

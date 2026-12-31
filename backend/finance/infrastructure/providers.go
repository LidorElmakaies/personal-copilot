// Package infrastructure is what the finance service needs from outside, as interfaces. Each technology that implements them
// is a package below this one, and only factory knows which is used.
package infrastructure

import "personal-copilot/common/go/di"

// Providers gives the application what it needs from outside.
type Providers struct {
	Cards      di.Provider[CardStore]
	Categories di.Provider[CategoryStore]
	Entries    di.Provider[EntryStore]
}

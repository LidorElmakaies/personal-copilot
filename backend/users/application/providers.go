// Package application is what the users service can do, as interfaces: all that a way in (api) knows. Each is implemented in
// a package below this one, and only factory knows which is used.
package application

import "personal-copilot/common/go/di"

// Providers gives every way in the use cases.
type Providers struct {
	Accounts di.Provider[Accounts]
	Profiles di.Provider[Profiles]
}

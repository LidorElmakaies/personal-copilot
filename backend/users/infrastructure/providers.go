// Package infrastructure is what the users service needs from outside, as interfaces. Each technology that implements them
// is a package below this one, and only factory knows which is used.
package infrastructure

import "personal-copilot/common/go/di"

// Providers gives the application what it needs from outside.
type Providers struct {
	Identity di.Provider[Identity]
	Users    di.Provider[UserStore]
	Profiles di.Provider[ProfileStore]
}

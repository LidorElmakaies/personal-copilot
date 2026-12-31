// Package models holds the accounts' and profiles' types and rules.
package models

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf16"
)

// UserID is Keycloak's id of an account.
type UserID string

// Role is what an account may do; one string in the access token.
type Role string

// The roles Keycloak's realm knows.
const (
	RoleUser  Role = "user"
	RoleAdmin Role = "admin"
)

// Tokens is what an app holds while it's logged in.
type Tokens struct {
	Access  string
	Refresh string
}

// CredentialsChange has the parts of a login to change; nil stays as it is.
type CredentialsChange struct {
	Email    *string
	Password *string
}

// MinPasswordLength is the Keycloak realm's rule too: it answers a shorter one with a bare 500.
const MinPasswordLength = 8

var emailPattern = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

const maxEmailLength = 254 // the longest address there is

// ValidEmail is the app's own rule, and a limit. Keycloak's is stricter and has the last word.
func ValidEmail(email string) bool {
	return len(email) <= maxEmailLength && emailPattern.MatchString(email) && !strings.ContainsFunc(email, unicode.IsControl)
}

// ValidPassword counts as Keycloak does, in UTF-16 units.
func ValidPassword(password string) bool {
	return len(utf16.Encode([]rune(password))) >= MinPasswordLength
}

// IsTestEmail tells a test account by its email; see scripts/test-accounts.js.
func IsTestEmail(email string) bool {
	return strings.HasSuffix(strings.ToLower(email), ".test")
}

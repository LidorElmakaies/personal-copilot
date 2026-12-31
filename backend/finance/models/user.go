// Package models holds the finance service's types and rules.
package models

import "regexp"

// UserID is an account's id, given by Gateway.
type UserID string

var idPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$`)

// ValidID tells whether anything of ours could have this id: they're all UUIDs.
func ValidID(id string) bool { return idPattern.MatchString(id) }

package models

import (
	"regexp"
	"time"
	"unicode/utf8"
)

// Details is what users write about themselves; nil isn't set.
type Details struct {
	FirstName *string
	LastName  *string
	Phone     *string
}

// Profile is an account's details and last known place.
type Profile struct {
	Details
	Location *Location
}

// Location is a place, and when the server was told of it.
type Location struct {
	Lat, Lon  float64
	UpdatedAt time.Time
}

// Edit is a change to one detail: not Set leaves it, a nil Value clears it.
type Edit struct {
	Set   bool
	Value *string
}

// DetailsChange has an Edit for each detail.
type DetailsChange struct {
	FirstName, LastName, Phone Edit
}

// Empty tells a change that changes nothing.
func (c DetailsChange) Empty() bool {
	return !c.FirstName.Set && !c.LastName.Set && !c.Phone.Set
}

const maxNameLength = 100

var (
	// The same rule as the app's, in frontend/src/shared/utils/validation.js.
	namePattern  = regexp.MustCompile(`^[A-Za-zא-ת]+(?: [A-Za-zא-ת]+)*$`)
	phonePattern = regexp.MustCompile(`^\+[1-9]\d{6,14}$`)
)

// ValidName wants English or Hebrew letters, with single spaces.
func ValidName(name string) bool {
	return utf8.RuneCountInString(name) <= maxNameLength && namePattern.MatchString(name)
}

// ValidPhone wants the international format.
func ValidPhone(phone string) bool { return phonePattern.MatchString(phone) }

// ValidPlace wants a point on Earth.
func ValidPlace(lat, lon float64) bool {
	return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
}

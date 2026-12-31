package models

import (
	"regexp"
	"time"
)

// CardID is a card's id.
type CardID string

// Last4 is a card's last 4 digits: all that's ever kept of its number.
type Last4 string

// Card is one of the user's cards.
type Card struct {
	ID         CardID
	Last4      Last4
	Issuer     *string // MAX and the like, when known
	BillingDay int     // the day of the month that the monthly check's reminder is for
	CreatedAt  time.Time
}

// FirstBillingDay is a new card's, until the user changes it.
const FirstBillingDay = 10

var last4Pattern = regexp.MustCompile(`^[0-9]{4}$`)

// Valid wants exactly 4 digits.
func (l Last4) Valid() bool { return last4Pattern.MatchString(string(l)) }

// ValidBillingDay wants a day that some month has.
func ValidBillingDay(day int) bool { return day >= 1 && day <= 31 }

package models

import (
	"errors"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// EntryID is an entry's id.
type EntryID string

// ClientID is the phone's own id for an entry: a create sent twice with it makes one entry.
type ClientID string

// Agorot is money, whole: a hundredth of a shekel.
type Agorot int64

// MaxAgorot is what the database's integer holds, about ₪21 million.
const MaxAgorot Agorot = 1<<31 - 1

// Direction says which way the money went; the amount itself is always above 0.
type Direction string

// The directions.
const (
	Expense Direction = "expense"
	Income  Direction = "income"
	Refund  Direction = "refund"
)

// PaidWith is how it was paid.
type PaidWith string

// The ways to pay.
const (
	PaidByCard     PaidWith = "card"
	PaidByBit      PaidWith = "bit"
	PaidByPayBox   PaidWith = "paybox"
	PaidByCash     PaidWith = "cash"
	PaidByTransfer PaidWith = "transfer"
)

// Source is who made an entry.
type Source string

// SourceManual is an entry the user typed.
const SourceManual Source = "manual"

// EntryFields is what the user says of an entry.
type EntryFields struct {
	OccurredOn  Day
	Amount      Agorot
	Direction   Direction
	Category    CategoryID
	PaidWith    PaidWith
	Card        *Last4 // only when paid with a card
	Description string
}

// Entry is money spent or received.
type Entry struct {
	ID       EntryID
	ClientID ClientID
	EntryFields
	Merchant             *string // the shop, once a statement's charge matched
	Source               Source
	CreatedAt, UpdatedAt time.Time
}

// CardChange is an edit of an entry's card: not Set leaves it, a nil Card clears it.
type CardChange struct {
	Set  bool
	Card *Last4
}

// EntryChange has the parts to change; nil stays as it is.
type EntryChange struct {
	OccurredOn  *Day
	Amount      *Agorot
	Direction   *Direction
	Category    *CategoryID
	PaidWith    *PaidWith
	Card        CardChange
	Description *string
}

// Of returns the fields with the change made.
func (c EntryChange) Of(fields EntryFields) EntryFields {
	set(&fields.OccurredOn, c.OccurredOn)
	set(&fields.Amount, c.Amount)
	set(&fields.Direction, c.Direction)
	set(&fields.Category, c.Category)
	set(&fields.PaidWith, c.PaidWith)
	set(&fields.Description, c.Description)
	if c.Card.Set {
		fields.Card = c.Card.Card
	}
	return fields
}

func set[T any](field, value *T) {
	if value != nil {
		*field = *value
	}
}

const maxDescription = 100

var (
	// What the app's typedDescription keeps, in frontend/src/features/finance/utils/format.js. Empty is fine.
	descriptionPattern = regexp.MustCompile(`^(?:[A-Za-zא-ת0-9-]+(?: [A-Za-zא-ת0-9-]+)*)?$`)
	clientIDPattern    = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

// Valid wants a short id of letters, digits, "-" and "_".
func (c ClientID) Valid() bool { return clientIDPattern.MatchString(string(c)) }

// Cleaned trims the description.
func (f EntryFields) Cleaned() EntryFields {
	f.Description = strings.TrimSpace(f.Description)
	return f
}

// Check returns every rule the fields break, by themselves. Whether the card and the category are the user's, see CheckOwn.
func (f EntryFields) Check(today Day) error {
	var broken []error
	want := func(ok bool, otherwise error) {
		if !ok {
			broken = append(broken, otherwise)
		}
	}
	want(f.Amount > 0 && f.Amount <= MaxAgorot, ErrAmount)
	want(slices.Contains([]Direction{Expense, Income, Refund}, f.Direction), ErrDirection)
	want(slices.Contains([]PaidWith{PaidByCard, PaidByBit, PaidByPayBox, PaidByCash, PaidByTransfer}, f.PaidWith), ErrPaidWith)
	if f.PaidWith == PaidByCard {
		want(f.Card != nil && f.Card.Valid(), ErrEntryCard)
	} else {
		want(f.Card == nil, ErrEntryCard)
	}
	want(f.OccurredOn.Valid() && f.OccurredOn <= today, ErrDay)
	want(utf8.RuneCountInString(f.Description) <= maxDescription && descriptionPattern.MatchString(f.Description), ErrDescription)
	return errors.Join(broken...)
}

// CheckOwn wants the card and the category to be the user's. was is the entry before an edit, nil for a new one: an edit may
// keep a card since removed, or a category since archived.
func (f EntryFields) CheckOwn(was *EntryFields, cards []Card, categories []Category) error {
	keepsCard := was != nil && was.PaidWith == f.PaidWith && was.Card != nil && f.Card != nil && *was.Card == *f.Card
	if f.Card != nil && !keepsCard && !slices.ContainsFunc(cards, func(c Card) bool { return c.Last4 == *f.Card }) {
		return ErrNotYourCard
	}
	at := slices.IndexFunc(categories, func(c Category) bool { return c.ID == f.Category })
	if at < 0 {
		return ErrNotYourCategory
	}
	if was == nil && categories[at].ArchivedAt != nil {
		return ErrCategoryArchived
	}
	return nil
}

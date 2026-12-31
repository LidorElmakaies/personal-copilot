package models

import "errors"

// Something that isn't there, or isn't this user's: nobody is told which.
var (
	ErrAccountNotFound  = errors.New("account not found")
	ErrCardNotFound     = errors.New("card not found")
	ErrCategoryNotFound = errors.New("category not found")
	ErrEntryNotFound    = errors.New("entry not found")
)

// Something the user already has.
var (
	ErrCardExists        = errors.New("card already exists")
	ErrCategoryNameTaken = errors.New("category name is taken")
)

// A broken rule: one for each, so every way in can say it in its own words.
var (
	ErrLast4            = errors.New("not the last 4 digits of a card")
	ErrBillingDay       = errors.New("not a day of the month")
	ErrCategoryName     = errors.New("not a category name")
	ErrIcon             = errors.New("not an icon")
	ErrClientID         = errors.New("not a client id")
	ErrDay              = errors.New("not a day up to today")
	ErrMonth            = errors.New("not a month")
	ErrAmount           = errors.New("not an amount")
	ErrDirection        = errors.New("not a direction")
	ErrPaidWith         = errors.New("not a way to pay")
	ErrEntryCard        = errors.New("card digits missing, or without a card")
	ErrDescription      = errors.New("not a description")
	ErrNotYourCard      = errors.New("not one of the user's cards")
	ErrNotYourCategory  = errors.New("not one of the user's categories")
	ErrCategoryArchived = errors.New("category is archived")
)

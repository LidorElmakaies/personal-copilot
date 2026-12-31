package models

import "errors"

// What may go wrong through no fault of ours.
var (
	ErrInvalidCredentials  = errors.New("invalid email or password")
	ErrInvalidRefreshToken = errors.New("invalid or expired refresh token")
	ErrEmailTaken          = errors.New("email is already registered")
	ErrEmailRefused        = errors.New("not an email address")
	ErrAccountNotFound     = errors.New("account not found")
)

// Package application holds what the users service does: accounts, which live in Keycloak, and profiles, which live here.
package application

import (
	"context"
	"errors"
	"fmt"
	"time"

	"personal-copilot/users/models"
)

// What may go wrong through no fault of ours.
var (
	ErrInvalidCredentials  = errors.New("invalid email or password")
	ErrInvalidRefreshToken = errors.New("invalid or expired refresh token")
	ErrEmailTaken          = errors.New("email is already registered")
	ErrEmailRefused        = errors.New("not an email address")
	ErrAccountNotFound     = errors.New("account not found")
)

// Identity keeps the accounts, passwords and sessions.
type Identity interface {
	Create(ctx context.Context, email, password string, role models.Role) (models.UserID, error)
	// Change saves an email and a password together, or neither.
	Change(ctx context.Context, id models.UserID, change models.CredentialsChange) error
	// Delete succeeds when there's nothing to delete.
	Delete(ctx context.Context, id models.UserID) error
	Login(ctx context.Context, email, password string) (models.UserID, models.Tokens, error)
	Refresh(ctx context.Context, refreshToken string) (models.Tokens, error)
	// EndSession succeeds for a token that's no good.
	EndSession(ctx context.Context, refreshToken string) error
	EndAllSessions(ctx context.Context, id models.UserID) error
}

// UserStore keeps the row other services' tables point at.
type UserStore interface {
	Create(ctx context.Context, id models.UserID, isTest bool, details models.Details) error
	// Ensure makes a missing row, with an empty profile, and corrects isTest.
	Ensure(ctx context.Context, id models.UserID, isTest bool) error
	// Delete succeeds when there's nothing to delete.
	Delete(ctx context.Context, id models.UserID) error
}

// Accounts makes, changes and deletes accounts, and logs people in.
type Accounts struct {
	identity Identity
	users    UserStore
}

// NewAccounts returns the use cases over their stores.
func NewAccounts(identity Identity, users UserStore) *Accounts {
	return &Accounts{identity: identity, users: users}
}

// A change over two systems isn't left halfway because the caller hung up.
const changeTimeout = 15 * time.Second

func detached(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), changeTimeout)
}

// Register makes an account and logs it in. If any step fails, nothing is left of it.
func (a *Accounts) Register(ctx context.Context, email, password string, details models.Details) (models.Tokens, error) {
	ctx, cancel := detached(ctx)
	defer cancel()
	id, err := a.create(ctx, email, password, models.RoleUser, details)
	if err != nil {
		return models.Tokens{}, err
	}
	_, tokens, err := a.identity.Login(ctx, email, password)
	if err != nil {
		return models.Tokens{}, errors.Join(fmt.Errorf("log in the new account %s: %w", id, err), a.undo(ctx, id))
	}
	return tokens, nil
}

func (a *Accounts) create(ctx context.Context, email, password string, role models.Role, details models.Details) (models.UserID, error) {
	id, err := a.identity.Create(ctx, email, password, role)
	if err != nil {
		return "", fmt.Errorf("make the account: %w", err)
	}
	if err := a.users.Create(ctx, id, models.IsTestEmail(email), details); err != nil {
		return "", errors.Join(fmt.Errorf("save user %s: %w", id, err), a.undo(ctx, id))
	}
	return id, nil
}

// undo has time of its own: what failed may have been the time running out.
func (a *Accounts) undo(ctx context.Context, id models.UserID) error {
	ctx, cancel := detached(ctx)
	defer cancel()
	if err := errors.Join(a.users.Delete(ctx, id), a.identity.Delete(ctx, id)); err != nil {
		return fmt.Errorf("undo the register: %w", err)
	}
	return nil
}

// Login checks a password and starts a session.
func (a *Accounts) Login(ctx context.Context, email, password string) (models.Tokens, error) {
	id, tokens, err := a.identity.Login(ctx, email, password)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("log in: %w", err)
	}
	// Repairs an account whose register or delete stopped halfway.
	if err := a.users.Ensure(ctx, id, models.IsTestEmail(email)); err != nil {
		return models.Tokens{}, fmt.Errorf("check user %s: %w", id, err)
	}
	return tokens, nil
}

// Refresh trades a refresh token, which works once, for a new pair.
func (a *Accounts) Refresh(ctx context.Context, refreshToken string) (models.Tokens, error) {
	tokens, err := a.identity.Refresh(ctx, refreshToken)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("refresh: %w", err)
	}
	return tokens, nil
}

// Logout ends the token's session.
func (a *Accounts) Logout(ctx context.Context, refreshToken string) error {
	if err := a.identity.EndSession(ctx, refreshToken); err != nil {
		return fmt.Errorf("log out: %w", err)
	}
	return nil
}

// Change sets a new email, a new password or both, and returns a new pair. A new password ends every other session.
func (a *Accounts) Change(ctx context.Context, email, password string, change models.CredentialsChange) (models.Tokens, error) {
	ctx, cancel := detached(ctx)
	defer cancel()
	id, session, err := a.identity.Login(ctx, email, password)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("check the password: %w", err)
	}
	if err := a.identity.Change(ctx, id, change); err != nil {
		return models.Tokens{}, errors.Join(fmt.Errorf("change account %s: %w", id, err), a.identity.EndSession(ctx, session.Refresh))
	}
	if change.Email != nil {
		email = *change.Email
	}
	if err := a.users.Ensure(ctx, id, models.IsTestEmail(email)); err != nil {
		return models.Tokens{}, fmt.Errorf("mark user %s: %w", id, err)
	}
	if change.Password == nil {
		// The session just started, with the new email in its token.
		return a.Refresh(ctx, session.Refresh)
	}
	if err := a.identity.EndAllSessions(ctx, id); err != nil {
		return models.Tokens{}, fmt.Errorf("end the sessions of %s: %w", id, err)
	}
	_, tokens, err := a.identity.Login(ctx, email, *change.Password)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("log in with the new password: %w", err)
	}
	return tokens, nil
}

// Delete removes the account and its data. One that stopped halfway can be repeated.
func (a *Accounts) Delete(ctx context.Context, email, password string) error {
	ctx, cancel := detached(ctx)
	defer cancel()
	id, _, err := a.identity.Login(ctx, email, password)
	if err != nil {
		return fmt.Errorf("check the password: %w", err)
	}
	// The data first: until the account itself is gone, its owner can log in and ask again.
	if err := a.users.Delete(ctx, id); err != nil {
		return fmt.Errorf("delete the data of %s: %w", id, err)
	}
	if err := a.identity.Delete(ctx, id); err != nil {
		return fmt.Errorf("delete account %s: %w", id, err)
	}
	return nil
}

// SeedAdmin makes the one admin, unless its email has an account: that one is never changed.
func (a *Accounts) SeedAdmin(ctx context.Context, email, password string) (made bool, err error) {
	if !models.ValidPassword(password) {
		return false, fmt.Errorf("the admin's password is under %d characters", models.MinPasswordLength)
	}
	_, err = a.create(ctx, email, password, models.RoleAdmin, models.Details{})
	if errors.Is(err, ErrEmailTaken) {
		return false, nil
	}
	return err == nil, err
}

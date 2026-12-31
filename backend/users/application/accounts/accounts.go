// Package accounts is application's Accounts: accounts and sessions, over Identity and UserStore.
package accounts

import (
	"context"
	"errors"
	"fmt"
	"time"

	"personal-copilot/users/infrastructure"
	"personal-copilot/users/models"
)

// Service is the use cases of accounts.
type Service struct {
	identity infrastructure.Identity
	users    infrastructure.UserStore
}

// New returns the use cases over what they need from outside.
func New(identity infrastructure.Identity, users infrastructure.UserStore) *Service {
	return &Service{identity: identity, users: users}
}

// A change over two systems isn't left halfway because the caller hung up.
const changeTimeout = 15 * time.Second

func detached(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(context.WithoutCancel(ctx), changeTimeout)
}

// Register makes an account and logs it in. A step that fails is undone; an account whose making went unanswered can
// only be repaired, by its first login.
func (a *Service) Register(ctx context.Context, email, password string, details models.Details) (models.Tokens, error) {
	ctx, cancel := detached(ctx)
	defer cancel()
	id, err := a.identity.Create(ctx, email, password)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("make the account: %w", err)
	}
	if err := a.users.Create(ctx, id, models.IsTestEmail(email), details); err != nil {
		return models.Tokens{}, errors.Join(fmt.Errorf("save user %s: %w", id, err), a.undo(ctx, id))
	}
	_, tokens, err := a.identity.Login(ctx, email, password)
	if err != nil {
		return models.Tokens{}, errors.Join(fmt.Errorf("log in the new account %s: %w", id, err), a.undo(ctx, id))
	}
	return tokens, nil
}

// undo has time of its own: what failed may have been the time running out.
func (a *Service) undo(ctx context.Context, id models.UserID) error {
	ctx, cancel := detached(ctx)
	defer cancel()
	if err := errors.Join(a.users.Delete(ctx, id), a.identity.Delete(ctx, id)); err != nil {
		return fmt.Errorf("undo the register: %w", err)
	}
	return nil
}

// Delete removes the account and its data. One that stopped halfway can be repeated.
func (a *Service) Delete(ctx context.Context, email, password string) error {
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

// SetRole makes an account an admin, or a user again. Its app gets the new role with its next access token.
func (a *Service) SetRole(ctx context.Context, id models.UserID, role models.Role) error {
	if role != models.RoleUser && role != models.RoleAdmin {
		return fmt.Errorf("no such role: %q", role)
	}
	if err := a.identity.SetRole(ctx, id, role); err != nil {
		return fmt.Errorf("set the role of %s: %w", id, err)
	}
	return nil
}

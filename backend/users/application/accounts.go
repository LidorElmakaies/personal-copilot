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
	// Create makes an account with the role user.
	Create(ctx context.Context, email, password string) (models.UserID, error)
	SetRole(ctx context.Context, id models.UserID, role models.Role) error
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
	// EnsureWhile is Ensure in a transaction that do runs inside: a second one for the same user waits for it to end, and
	// if do fails, the row is as it was.
	EnsureWhile(ctx context.Context, id models.UserID, isTest bool, do func(context.Context) error) error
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

// Register makes an account and logs it in. A step that fails is undone; an account whose making went unanswered can
// only be repaired, by its first login.
func (a *Accounts) Register(ctx context.Context, email, password string, details models.Details) (models.Tokens, error) {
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

// Refresh trades a refresh token, which is then replaced, for a new pair.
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

// Change sets a new email, a new password or both, and returns a new pair. A new password ends every session. Two changes
// of one account take turns: the second finds that its password or email is no longer right.
func (a *Accounts) Change(ctx context.Context, email, password string, change models.CredentialsChange) (models.Tokens, error) {
	ctx, cancel := detached(ctx)
	defer cancel()
	// Only to learn whose account it is.
	id, session, err := a.identity.Login(ctx, email, password)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("check the password: %w", err)
	}
	if err := a.identity.EndSession(ctx, session.Refresh); err != nil {
		return models.Tokens{}, fmt.Errorf("end the session of the check: %w", err)
	}
	newEmail := email
	if change.Email != nil {
		newEmail = *change.Email
	}
	var tokens models.Tokens
	err = a.users.EnsureWhile(ctx, id, models.IsTestEmail(newEmail), func(ctx context.Context) error {
		// Again: another change may have just finished.
		_, session, err := a.identity.Login(ctx, email, password)
		if err != nil {
			return fmt.Errorf("check the password again: %w", err)
		}
		if change.Password == nil {
			tokens, err = a.changeEmail(ctx, id, session, change)
		} else {
			tokens, err = a.changePassword(ctx, id, newEmail, change)
		}
		return err
	})
	if err != nil {
		return models.Tokens{}, fmt.Errorf("change account %s: %w", id, err)
	}
	return tokens, nil
}

func (a *Accounts) changeEmail(ctx context.Context, id models.UserID, session models.Tokens, change models.CredentialsChange) (models.Tokens, error) {
	if err := a.identity.Change(ctx, id, change); err != nil {
		return models.Tokens{}, errors.Join(fmt.Errorf("save the email: %w", err), a.identity.EndSession(ctx, session.Refresh))
	}
	// The session just started, with the new email in its token.
	return a.Refresh(ctx, session.Refresh)
}

// changePassword ends the sessions before saving, so a crash after it leaves none open, and again after, for a login with
// the old password in between.
func (a *Accounts) changePassword(ctx context.Context, id models.UserID, email string, change models.CredentialsChange) (models.Tokens, error) {
	if err := a.endAllSessions(ctx, id); err != nil {
		return models.Tokens{}, err
	}
	if err := a.identity.Change(ctx, id, change); err != nil {
		err = fmt.Errorf("save the password: %w", err)
		if refused(err) {
			return models.Tokens{}, err
		}
		// It may have been saved.
		return models.Tokens{}, errors.Join(err, a.endAllSessions(ctx, id))
	}
	if err := a.endAllSessions(ctx, id); err != nil {
		return models.Tokens{}, err
	}
	_, tokens, err := a.identity.Login(ctx, email, *change.Password)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("log in with the new password: %w", err)
	}
	return tokens, nil
}

// refused tells a change that surely wasn't made.
func refused(err error) bool {
	return errors.Is(err, ErrEmailTaken) || errors.Is(err, ErrEmailRefused) || errors.Is(err, ErrAccountNotFound)
}

// endAllSessions tries twice, in time of its own: the old password's sessions mustn't outlive it.
func (a *Accounts) endAllSessions(ctx context.Context, id models.UserID) error {
	ctx, cancel := detached(ctx)
	defer cancel()
	err := a.identity.EndAllSessions(ctx, id)
	if err != nil {
		err = a.identity.EndAllSessions(ctx, id)
	}
	if err != nil {
		return fmt.Errorf("end the sessions of %s: %w", id, err)
	}
	return nil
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

// SetRole makes an account an admin, or a user again. Its app gets the new role with its next access token.
func (a *Accounts) SetRole(ctx context.Context, id models.UserID, role models.Role) error {
	if role != models.RoleUser && role != models.RoleAdmin {
		return fmt.Errorf("no such role: %q", role)
	}
	if err := a.identity.SetRole(ctx, id, role); err != nil {
		return fmt.Errorf("set the role of %s: %w", id, err)
	}
	return nil
}

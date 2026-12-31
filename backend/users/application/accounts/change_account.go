package accounts

import (
	"context"
	"errors"
	"fmt"

	"personal-copilot/users/models"
)

// Change sets a new email, a new password or both, and returns a new pair. A new password ends every session. Two changes
// of one account take turns: the second finds that its password or email is no longer right.
func (a *Service) Change(ctx context.Context, email, password string, change models.CredentialsChange) (models.Tokens, error) {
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

func (a *Service) changeEmail(ctx context.Context, id models.UserID, session models.Tokens, change models.CredentialsChange) (models.Tokens, error) {
	if err := a.identity.Change(ctx, id, change); err != nil {
		return models.Tokens{}, errors.Join(fmt.Errorf("save the email: %w", err), a.identity.EndSession(ctx, session.Refresh))
	}
	// The session just started, with the new email in its token.
	return a.Refresh(ctx, session.Refresh)
}

// changePassword ends the sessions before saving, so a crash after it leaves none open, and again after, for a login with
// the old password in between.
func (a *Service) changePassword(ctx context.Context, id models.UserID, email string, change models.CredentialsChange) (models.Tokens, error) {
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
	return errors.Is(err, models.ErrEmailTaken) || errors.Is(err, models.ErrEmailRefused) || errors.Is(err, models.ErrAccountNotFound)
}

// endAllSessions tries twice, in time of its own: the old password's sessions mustn't outlive it.
func (a *Service) endAllSessions(ctx context.Context, id models.UserID) error {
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

package accounts

import (
	"context"
	"fmt"

	"personal-copilot/users/models"
)

// Login checks a password and starts a session.
func (a *Service) Login(ctx context.Context, email, password string) (models.Tokens, error) {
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
func (a *Service) Refresh(ctx context.Context, refreshToken string) (models.Tokens, error) {
	tokens, err := a.identity.Refresh(ctx, refreshToken)
	if err != nil {
		return models.Tokens{}, fmt.Errorf("refresh: %w", err)
	}
	return tokens, nil
}

// Logout ends the token's session.
func (a *Service) Logout(ctx context.Context, refreshToken string) error {
	if err := a.identity.EndSession(ctx, refreshToken); err != nil {
		return fmt.Errorf("log out: %w", err)
	}
	return nil
}

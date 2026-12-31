package infrastructure

import (
	"context"

	"personal-copilot/users/models"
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

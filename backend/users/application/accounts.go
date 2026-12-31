package application

import (
	"context"

	"personal-copilot/users/models"
)

// Accounts makes, changes and deletes accounts, and logs people in. What may go wrong is in models' errors.
type Accounts interface {
	// Register makes an account with the role user, and logs it in.
	Register(ctx context.Context, email, password string, details models.Details) (models.Tokens, error)
	Login(ctx context.Context, email, password string) (models.Tokens, error)
	// Refresh trades a refresh token, which is then replaced, for a new pair.
	Refresh(ctx context.Context, refreshToken string) (models.Tokens, error)
	// Logout succeeds for a token that's no good.
	Logout(ctx context.Context, refreshToken string) error
	// Change sets a new email, a new password or both, and returns a new pair. A new password ends every other session.
	Change(ctx context.Context, email, password string, change models.CredentialsChange) (models.Tokens, error)
	// Delete removes the account and its data.
	Delete(ctx context.Context, email, password string) error
	SetRole(ctx context.Context, id models.UserID, role models.Role) error
}

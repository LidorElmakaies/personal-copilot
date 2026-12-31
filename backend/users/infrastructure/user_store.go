package infrastructure

import (
	"context"

	"personal-copilot/users/models"
)

// UserStore keeps the users, which other services' data points at.
type UserStore interface {
	Create(ctx context.Context, id models.UserID, isTest bool, details models.Details) error
	// Ensure makes a missing user, with an empty profile, and corrects isTest.
	Ensure(ctx context.Context, id models.UserID, isTest bool) error
	// EnsureWhile is Ensure, holding the user while do runs: a second one for the same user waits for it to end, and if do
	// fails, the user is as it was.
	EnsureWhile(ctx context.Context, id models.UserID, isTest bool, do func(context.Context) error) error
	// Delete succeeds when there's nothing to delete.
	Delete(ctx context.Context, id models.UserID) error
}

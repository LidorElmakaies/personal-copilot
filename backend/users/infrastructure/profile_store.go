package infrastructure

import (
	"context"

	"personal-copilot/users/models"
)

// ProfileStore answers ErrAccountNotFound for a user it doesn't have, and then writes nothing.
type ProfileStore interface {
	Find(ctx context.Context, id models.UserID) (models.Profile, error)
	Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error)
	Move(ctx context.Context, id models.UserID, to models.Location) (models.Profile, error)
}

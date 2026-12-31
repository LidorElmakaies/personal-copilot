package application

import (
	"context"

	"personal-copilot/users/models"
)

// Profiles reads and changes the caller's own profile.
type Profiles interface {
	Get(ctx context.Context, id models.UserID) (models.Profile, error)
	// Edit changes the details that were sent.
	Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error)
	// Move saves where the user is now.
	Move(ctx context.Context, id models.UserID, lat, lon float64) (models.Profile, error)
}

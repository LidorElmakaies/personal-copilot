// Package profiles is application's Profiles: the caller's own profile, over ProfileStore.
package profiles

import (
	"context"
	"time"

	"personal-copilot/users/infrastructure"
	"personal-copilot/users/models"
)

// Service reads and changes the caller's own profile.
type Service struct {
	store infrastructure.ProfileStore
	now   func() time.Time
}

// New takes the clock that dates a location.
func New(store infrastructure.ProfileStore, now func() time.Time) *Service {
	return &Service{store: store, now: now}
}

// Get returns a user's profile.
func (p *Service) Get(ctx context.Context, id models.UserID) (models.Profile, error) {
	return p.store.Find(ctx, id)
}

// Edit changes the details that were sent.
func (p *Service) Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error) {
	return p.store.Edit(ctx, id, change)
}

// Move saves where the user is now.
func (p *Service) Move(ctx context.Context, id models.UserID, lat, lon float64) (models.Profile, error) {
	return p.store.Move(ctx, id, models.Location{Lat: lat, Lon: lon, UpdatedAt: p.now()})
}

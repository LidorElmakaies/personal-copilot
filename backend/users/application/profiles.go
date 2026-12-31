package application

import (
	"context"
	"time"

	"personal-copilot/users/models"
)

// ProfileStore answers ErrAccountNotFound for a user it doesn't have, and then writes nothing.
type ProfileStore interface {
	Find(ctx context.Context, id models.UserID) (models.Profile, error)
	Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error)
	Move(ctx context.Context, id models.UserID, to models.Location) (models.Profile, error)
}

// Profiles reads and changes the caller's own profile.
type Profiles struct {
	store ProfileStore
	now   func() time.Time
}

// NewProfiles takes the clock that dates a location.
func NewProfiles(store ProfileStore, now func() time.Time) *Profiles {
	return &Profiles{store: store, now: now}
}

// Get returns a user's profile.
func (p *Profiles) Get(ctx context.Context, id models.UserID) (models.Profile, error) {
	return p.store.Find(ctx, id)
}

// Edit changes the details that were sent.
func (p *Profiles) Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error) {
	return p.store.Edit(ctx, id, change)
}

// Move saves where the user is now.
func (p *Profiles) Move(ctx context.Context, id models.UserID, lat, lon float64) (models.Profile, error) {
	return p.store.Move(ctx, id, models.Location{Lat: lat, Lon: lon, UpdatedAt: p.now()})
}

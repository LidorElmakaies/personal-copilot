package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/users/models"
)

// ProfileStore is infrastructure's ProfileStore.
type ProfileStore struct{ pool *pgxpool.Pool }

// NewProfileStore reads and writes through pool.
func NewProfileStore(pool *pgxpool.Pool) *ProfileStore { return &ProfileStore{pool} }

const profileColumns = `first_name, last_name, phone, lat, lon, location_updated_at`

// Find returns a user's profile.
func (s *ProfileStore) Find(ctx context.Context, id models.UserID) (models.Profile, error) {
	return s.profile(ctx, `SELECT `+profileColumns+` FROM users.profiles WHERE user_id = $1`, id)
}

// Edit changes the details that are set in change.
func (s *ProfileStore) Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error) {
	return s.profile(ctx, `
		UPDATE users.profiles SET
			first_name = CASE WHEN $2 THEN $3 ELSE first_name END,
			last_name = CASE WHEN $4 THEN $5 ELSE last_name END,
			phone = CASE WHEN $6 THEN $7 ELSE phone END
		WHERE user_id = $1 RETURNING `+profileColumns,
		id, change.FirstName.Set, change.FirstName.Value, change.LastName.Set, change.LastName.Value, change.Phone.Set, change.Phone.Value)
}

// Move saves a user's place.
func (s *ProfileStore) Move(ctx context.Context, id models.UserID, to models.Location) (models.Profile, error) {
	return s.profile(ctx, `
		UPDATE users.profiles SET lat = $2, lon = $3, location_updated_at = $4
		WHERE user_id = $1 RETURNING `+profileColumns, id, to.Lat, to.Lon, to.UpdatedAt)
}

func (s *ProfileStore) profile(ctx context.Context, sql string, args ...any) (models.Profile, error) {
	var p models.Profile
	var lat, lon *float64
	var updatedAt *time.Time
	err := s.pool.QueryRow(ctx, sql, args...).Scan(&p.FirstName, &p.LastName, &p.Phone, &lat, &lon, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.Profile{}, models.ErrAccountNotFound
	}
	if err != nil {
		return models.Profile{}, fmt.Errorf("profile: %w", err)
	}
	if lat != nil && lon != nil && updatedAt != nil {
		p.Location = &models.Location{Lat: *lat, Lon: *lon, UpdatedAt: *updatedAt}
	}
	return p, nil
}

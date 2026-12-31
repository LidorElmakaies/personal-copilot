// Package postgres keeps users and their profiles in the schema users.
package postgres

import (
	"context"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/users/application"
	"personal-copilot/users/models"
)

// Schema is this service's own.
const Schema = "users"

//go:embed migrations/*.sql
var files embed.FS

// Migrations returns the schema's .sql files.
func Migrations() (fs.FS, error) { return fs.Sub(files, "migrations") }

// Store is both of the application's stores: UserStore and ProfileStore.
type Store struct{ pool *pgxpool.Pool }

// NewStore reads and writes through pool.
func NewStore(pool *pgxpool.Pool) *Store { return &Store{pool} }

// Create saves a new user with a profile.
func (s *Store) Create(ctx context.Context, id models.UserID, isTest bool, details models.Details) error {
	const sql = `
		WITH made AS (INSERT INTO users.users (id, is_test) VALUES ($1, $2) RETURNING id)
		INSERT INTO users.profiles (user_id, first_name, last_name, phone) SELECT id, $3, $4, $5 FROM made`
	if _, err := s.pool.Exec(ctx, sql, id, isTest, details.FirstName, details.LastName, details.Phone); err != nil {
		return fmt.Errorf("insert user: %w", err)
	}
	return nil
}

// Ensure makes a missing user with an empty profile, and corrects isTest.
func (s *Store) Ensure(ctx context.Context, id models.UserID, isTest bool) error {
	return s.EnsureWhile(ctx, id, isTest, func(context.Context) error { return nil })
}

// EnsureWhile is Ensure, holding the user's row while do runs. ON CONFLICT DO UPDATE locks the row even when it's right.
func (s *Store) EnsureWhile(ctx context.Context, id models.UserID, isTest bool, do func(context.Context) error) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO users.users (id, is_test) VALUES ($1, $2)
			ON CONFLICT (id) DO UPDATE SET is_test = excluded.is_test WHERE users.is_test <> excluded.is_test`, id, isTest); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO users.profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, id); err != nil {
			return err
		}
		return do(ctx)
	})
	if err != nil {
		return fmt.Errorf("ensure user: %w", err)
	}
	return nil
}

// Delete removes a user and, by cascade, all their data.
func (s *Store) Delete(ctx context.Context, id models.UserID) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM users.users WHERE id = $1`, id); err != nil {
		return fmt.Errorf("delete user: %w", err)
	}
	return nil
}

const profileColumns = `first_name, last_name, phone, lat, lon, location_updated_at`

// Find returns a user's profile.
func (s *Store) Find(ctx context.Context, id models.UserID) (models.Profile, error) {
	return s.profile(ctx, `SELECT `+profileColumns+` FROM users.profiles WHERE user_id = $1`, id)
}

// Edit changes the details that are set in change.
func (s *Store) Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error) {
	return s.profile(ctx, `
		UPDATE users.profiles SET
			first_name = CASE WHEN $2 THEN $3 ELSE first_name END,
			last_name = CASE WHEN $4 THEN $5 ELSE last_name END,
			phone = CASE WHEN $6 THEN $7 ELSE phone END
		WHERE user_id = $1 RETURNING `+profileColumns,
		id, change.FirstName.Set, change.FirstName.Value, change.LastName.Set, change.LastName.Value, change.Phone.Set, change.Phone.Value)
}

// Move saves a user's place.
func (s *Store) Move(ctx context.Context, id models.UserID, to models.Location) (models.Profile, error) {
	return s.profile(ctx, `
		UPDATE users.profiles SET lat = $2, lon = $3, location_updated_at = $4
		WHERE user_id = $1 RETURNING `+profileColumns, id, to.Lat, to.Lon, to.UpdatedAt)
}

func (s *Store) profile(ctx context.Context, sql string, args ...any) (models.Profile, error) {
	var p models.Profile
	var lat, lon *float64
	var updatedAt *time.Time
	err := s.pool.QueryRow(ctx, sql, args...).Scan(&p.FirstName, &p.LastName, &p.Phone, &lat, &lon, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.Profile{}, application.ErrAccountNotFound
	}
	if err != nil {
		return models.Profile{}, fmt.Errorf("profile: %w", err)
	}
	if lat != nil && lon != nil && updatedAt != nil {
		p.Location = &models.Location{Lat: *lat, Lon: *lon, UpdatedAt: *updatedAt}
	}
	return p, nil
}

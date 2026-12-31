// Package postgres keeps users and their profiles in the schema users.
package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/users/models"
)

// UserStore is infrastructure's UserStore.
type UserStore struct{ pool *pgxpool.Pool }

// NewUserStore reads and writes through pool.
func NewUserStore(pool *pgxpool.Pool) *UserStore { return &UserStore{pool} }

// Create saves a new user with a profile.
func (s *UserStore) Create(ctx context.Context, id models.UserID, isTest bool, details models.Details) error {
	const sql = `
		WITH made AS (INSERT INTO users.users (id, is_test) VALUES ($1, $2) RETURNING id)
		INSERT INTO users.profiles (user_id, first_name, last_name, phone) SELECT id, $3, $4, $5 FROM made`
	if _, err := s.pool.Exec(ctx, sql, id, isTest, details.FirstName, details.LastName, details.Phone); err != nil {
		return fmt.Errorf("insert user: %w", err)
	}
	return nil
}

// Ensure makes a missing user with an empty profile, and corrects isTest.
func (s *UserStore) Ensure(ctx context.Context, id models.UserID, isTest bool) error {
	return s.EnsureWhile(ctx, id, isTest, func(context.Context) error { return nil })
}

// EnsureWhile is Ensure, holding the user's row while do runs. ON CONFLICT DO UPDATE locks the row even when it's right.
func (s *UserStore) EnsureWhile(ctx context.Context, id models.UserID, isTest bool, do func(context.Context) error) error {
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
func (s *UserStore) Delete(ctx context.Context, id models.UserID) error {
	if _, err := s.pool.Exec(ctx, `DELETE FROM users.users WHERE id = $1`, id); err != nil {
		return fmt.Errorf("delete user: %w", err)
	}
	return nil
}

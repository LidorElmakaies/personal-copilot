package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/finance/models"
)

// CategoryStore is infrastructure's CategoryStore.
type CategoryStore struct{ pool *pgxpool.Pool }

// NewCategoryStore reads and writes through pool.
func NewCategoryStore(pool *pgxpool.Pool) *CategoryStore { return &CategoryStore{pool} }

const categoryColumns = `id::text, name, icon, kind, sort_order, archived_at`

func toCategory(row pgx.CollectableRow) (c models.Category, err error) {
	err = row.Scan(&c.ID, &c.Name, &c.Icon, &c.Kind, &c.SortOrder, &c.ArchivedAt)
	return c, err
}

// List returns the user's categories in order.
func (s *CategoryStore) List(ctx context.Context, user models.UserID) ([]models.Category, error) {
	rows, _ := s.pool.Query(ctx, `SELECT `+categoryColumns+` FROM finance.categories WHERE user_id = $1 ORDER BY sort_order, id`, user)
	categories, err := pgx.CollectRows(rows, toCategory)
	if err != nil {
		return nil, fmt.Errorf("list categories: %w", err)
	}
	return categories, nil
}

// CreateFirst saves a new user's categories. Two at once take turns, so the second finds them there.
func (s *CategoryStore) CreateFirst(ctx context.Context, user models.UserID, first []models.CategoryLook) error {
	names, icons := make([]string, len(first)), make([]string, len(first))
	for i, look := range first {
		names[i], icons[i] = look.Name, look.Icon
	}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('finance.categories ' || $1, 0))`, user); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO finance.categories (user_id, name, icon, kind, sort_order)
			SELECT $1::uuid, name, icon, 'expense', place
			FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS first (name, icon, place)
			WHERE NOT EXISTS (SELECT 1 FROM finance.categories WHERE user_id = $1)`, user, names, icons)
		return err
	})
	if err != nil {
		return fmt.Errorf("create first categories: %w", known(err, nil, nil))
	}
	return nil
}

// Create saves a new category, last in order.
func (s *CategoryStore) Create(ctx context.Context, user models.UserID, look models.CategoryLook) (models.Category, error) {
	return s.one(ctx, "create category", `
		INSERT INTO finance.categories (user_id, name, icon, kind, sort_order)
		SELECT $1::uuid, $2, $3, 'expense', coalesce(max(sort_order), 0) + 1 FROM finance.categories WHERE user_id = $1
		RETURNING `+categoryColumns, user, look.Name, look.Icon)
}

// Edit changes a category's name, icon, or whether it's archived.
func (s *CategoryStore) Edit(ctx context.Context, user models.UserID, id models.CategoryID, change models.CategoryChange) (models.Category, error) {
	return s.one(ctx, "edit category", `
		UPDATE finance.categories SET
			name = coalesce($3, name),
			icon = coalesce($4, icon),
			archived_at = CASE WHEN $5::boolean THEN coalesce(archived_at, now()) WHEN NOT $5 THEN NULL ELSE archived_at END
		WHERE user_id = $1 AND id = $2 RETURNING `+categoryColumns, user, id, change.Name, change.Icon, change.Archived)
}

func (s *CategoryStore) one(ctx context.Context, doing, sql string, args ...any) (models.Category, error) {
	rows, _ := s.pool.Query(ctx, sql, args...) // CollectExactlyOneRow returns its error
	category, err := pgx.CollectExactlyOneRow(rows, toCategory)
	if err != nil {
		return models.Category{}, fmt.Errorf("%s: %w", doing, known(err, models.ErrCategoryNotFound, models.ErrCategoryNameTaken))
	}
	return category, nil
}

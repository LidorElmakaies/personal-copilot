package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/finance/models"
)

// EntryStore is infrastructure's EntryStore.
type EntryStore struct{ pool *pgxpool.Pool }

// NewEntryStore reads and writes through pool.
func NewEntryStore(pool *pgxpool.Pool) *EntryStore { return &EntryStore{pool} }

const entryColumns = `id::text, client_id, occurred_on::text, amount_agorot, direction, category_id::text, paid_with, card_last4,
	description, merchant, source, created_at, updated_at`

func toEntry(row pgx.CollectableRow) (e models.Entry, err error) {
	err = row.Scan(&e.ID, &e.ClientID, &e.OccurredOn, &e.Amount, &e.Direction, &e.Category, &e.PaidWith, &e.Card,
		&e.Description, &e.Merchant, &e.Source, &e.CreatedAt, &e.UpdatedAt)
	return e, err
}

// Month returns a month's entries, the latest day first.
func (s *EntryStore) Month(ctx context.Context, user models.UserID, month models.Month) ([]models.Entry, error) {
	rows, _ := s.pool.Query(ctx, `
		SELECT `+entryColumns+` FROM finance.entries
		WHERE user_id = $1 AND deleted_at IS NULL
			AND occurred_on >= $2::date AND occurred_on < $2::date + interval '1 month'
		ORDER BY occurred_on DESC, created_at DESC, id`, user, month.First())
	entries, err := pgx.CollectRows(rows, toEntry)
	if err != nil {
		return nil, fmt.Errorf("list entries: %w", err)
	}
	return entries, nil
}

// Sent finds the entry made with a client id, deleted or not.
func (s *EntryStore) Sent(ctx context.Context, user models.UserID, id models.ClientID) (models.Entry, bool, error) {
	entry, err := one(ctx, s.pool, `SELECT `+entryColumns+` FROM finance.entries WHERE user_id = $1 AND client_id = $2`, user, id)
	if errors.Is(err, models.ErrEntryNotFound) {
		return models.Entry{}, false, nil
	}
	if err != nil {
		return models.Entry{}, false, fmt.Errorf("find a sent entry: %w", err)
	}
	return entry, true, nil
}

// Create saves a new entry, or returns the one already made with this client id.
func (s *EntryStore) Create(ctx context.Context, user models.UserID, id models.ClientID, f models.EntryFields) (models.Entry, error) {
	entry, err := one(ctx, s.pool, `
		INSERT INTO finance.entries
			(user_id, client_id, occurred_on, amount_agorot, direction, category_id, paid_with, card_last4, description, source)
		VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10)
		ON CONFLICT ON CONSTRAINT one_entry_per_client_id DO NOTHING
		RETURNING `+entryColumns,
		user, id, f.OccurredOn, f.Amount, f.Direction, f.Category, f.PaidWith, f.Card, f.Description, models.SourceManual)
	if errors.Is(err, models.ErrEntryNotFound) { // the client id is there: nothing was inserted
		if sent, found, err := s.Sent(ctx, user, id); err != nil || found {
			return sent, err
		}
	}
	if err != nil {
		return models.Entry{}, fmt.Errorf("create entry: %w", err)
	}
	return entry, nil
}

// Edit saves what change makes of the entry, with its row locked.
func (s *EntryStore) Edit(ctx context.Context, user models.UserID, id models.EntryID, change func(models.EntryFields) (models.EntryFields, error)) (models.Entry, error) {
	var saved models.Entry
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		was, err := one(ctx, tx, `
			SELECT `+entryColumns+` FROM finance.entries
			WHERE user_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE`, user, id)
		if err != nil {
			return err
		}
		f, err := change(was.EntryFields)
		if err != nil {
			return err
		}
		saved, err = one(ctx, tx, `
			UPDATE finance.entries SET
				occurred_on = $3::date, amount_agorot = $4, direction = $5, category_id = $6, paid_with = $7, card_last4 = $8,
				description = $9, updated_at = now()
			WHERE user_id = $1 AND id = $2 RETURNING `+entryColumns,
			user, id, f.OccurredOn, f.Amount, f.Direction, f.Category, f.PaidWith, f.Card, f.Description)
		return err
	})
	if err != nil {
		return models.Entry{}, fmt.Errorf("edit entry: %w", err)
	}
	return saved, nil
}

// Delete marks the entry deleted.
func (s *EntryStore) Delete(ctx context.Context, user models.UserID, id models.EntryID) error {
	_, err := one(ctx, s.pool, `
		UPDATE finance.entries SET deleted_at = now()
		WHERE user_id = $1 AND id = $2 AND deleted_at IS NULL RETURNING `+entryColumns, user, id)
	if err != nil {
		return fmt.Errorf("delete entry: %w", err)
	}
	return nil
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func one(ctx context.Context, from querier, sql string, args ...any) (models.Entry, error) {
	rows, _ := from.Query(ctx, sql, args...) // CollectExactlyOneRow returns its error
	entry, err := pgx.CollectExactlyOneRow(rows, toEntry)
	return entry, known(err, models.ErrEntryNotFound, nil)
}

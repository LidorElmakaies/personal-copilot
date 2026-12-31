package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/finance/models"
)

// CardStore is infrastructure's CardStore.
type CardStore struct{ pool *pgxpool.Pool }

// NewCardStore reads and writes through pool.
func NewCardStore(pool *pgxpool.Pool) *CardStore { return &CardStore{pool} }

const cardColumns = `id::text, card_last4, issuer, billing_day, created_at`

func toCard(row pgx.CollectableRow) (c models.Card, err error) {
	err = row.Scan(&c.ID, &c.Last4, &c.Issuer, &c.BillingDay, &c.CreatedAt)
	return c, err
}

// List returns the user's cards, the most recently used first.
func (s *CardStore) List(ctx context.Context, user models.UserID) ([]models.Card, error) {
	rows, _ := s.pool.Query(ctx, `
		SELECT `+cardColumns+` FROM finance.cards c WHERE user_id = $1
		ORDER BY (
			SELECT max(e.created_at) FROM finance.entries e
			WHERE e.user_id = c.user_id AND e.card_last4 = c.card_last4 AND e.deleted_at IS NULL
		) DESC NULLS LAST, created_at, id`, user)
	cards, err := pgx.CollectRows(rows, toCard)
	if err != nil {
		return nil, fmt.Errorf("list cards: %w", err)
	}
	return cards, nil
}

// Create saves a new card.
func (s *CardStore) Create(ctx context.Context, user models.UserID, last4 models.Last4, billingDay int) (models.Card, error) {
	return s.one(ctx, "create card", `
		INSERT INTO finance.cards (user_id, card_last4, billing_day) VALUES ($1, $2, $3) RETURNING `+cardColumns,
		user, last4, billingDay)
}

// SetBillingDay changes a card's billing day.
func (s *CardStore) SetBillingDay(ctx context.Context, user models.UserID, id models.CardID, day int) (models.Card, error) {
	return s.one(ctx, "set billing day", `
		UPDATE finance.cards SET billing_day = $3 WHERE user_id = $1 AND id = $2 RETURNING `+cardColumns, user, id, day)
}

// Delete removes a card.
func (s *CardStore) Delete(ctx context.Context, user models.UserID, id models.CardID) error {
	_, err := s.one(ctx, "delete card", `DELETE FROM finance.cards WHERE user_id = $1 AND id = $2 RETURNING `+cardColumns, user, id)
	return err
}

func (s *CardStore) one(ctx context.Context, doing, sql string, args ...any) (models.Card, error) {
	rows, _ := s.pool.Query(ctx, sql, args...) // CollectExactlyOneRow returns its error
	card, err := pgx.CollectExactlyOneRow(rows, toCard)
	if err != nil {
		return models.Card{}, fmt.Errorf("%s: %w", doing, known(err, models.ErrCardNotFound, models.ErrCardExists))
	}
	return card, nil
}

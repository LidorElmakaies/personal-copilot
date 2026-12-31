package application

import (
	"context"

	"personal-copilot/finance/models"
)

// Cards is the caller's own cards.
type Cards interface {
	// List has the most recently used first.
	List(ctx context.Context, user models.UserID) ([]models.Card, error)
	Add(ctx context.Context, user models.UserID, last4 models.Last4) (models.Card, error)
	SetBillingDay(ctx context.Context, user models.UserID, id models.CardID, day int) (models.Card, error)
	// Remove leaves the card's entries with its digits.
	Remove(ctx context.Context, user models.UserID, id models.CardID) error
}

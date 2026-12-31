package infrastructure

import (
	"context"

	"personal-copilot/finance/models"
)

// CardStore keeps the users' cards. Another user's card is ErrCardNotFound.
type CardStore interface {
	// List has the most recently used first: the card of the newest entry added. Never used ones are last, oldest first.
	List(ctx context.Context, user models.UserID) ([]models.Card, error)
	// Create fails with ErrCardExists for one the user has.
	Create(ctx context.Context, user models.UserID, last4 models.Last4, billingDay int) (models.Card, error)
	SetBillingDay(ctx context.Context, user models.UserID, id models.CardID, day int) (models.Card, error)
	// Delete leaves the card's entries as they are.
	Delete(ctx context.Context, user models.UserID, id models.CardID) error
}

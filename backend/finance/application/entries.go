package application

import (
	"context"

	"personal-copilot/finance/models"
)

// Entries is what the caller spent and received.
type Entries interface {
	// Month has the latest day first, and in a day the last added first.
	Month(ctx context.Context, user models.UserID, month models.Month) ([]models.Entry, error)
	// Add called again with the same client id returns the entry made the first time.
	Add(ctx context.Context, user models.UserID, id models.ClientID, fields models.EntryFields) (models.Entry, error)
	Edit(ctx context.Context, user models.UserID, id models.EntryID, change models.EntryChange) (models.Entry, error)
	Delete(ctx context.Context, user models.UserID, id models.EntryID) error
}

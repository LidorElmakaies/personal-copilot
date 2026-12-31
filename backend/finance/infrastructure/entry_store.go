package infrastructure

import (
	"context"

	"personal-copilot/finance/models"
)

// EntryStore keeps the users' entries. Another user's entry, or a deleted one, is ErrEntryNotFound.
type EntryStore interface {
	// Month has the entries of a month, the latest day first, and in a day the last added first.
	Month(ctx context.Context, user models.UserID, month models.Month) ([]models.Entry, error)
	// Sent finds the entry made with a client id, deleted or not; false when there's none.
	Sent(ctx context.Context, user models.UserID, id models.ClientID) (models.Entry, bool, error)
	// Create returns the entry already made with this client id, if there is one, even when both come at once.
	Create(ctx context.Context, user models.UserID, id models.ClientID, fields models.EntryFields) (models.Entry, error)
	// Edit saves what change makes of the entry, and holds the entry meanwhile, so two edits at once can't undo each other.
	// If change fails, the entry is as it was. change must not call a store.
	Edit(ctx context.Context, user models.UserID, id models.EntryID, change func(models.EntryFields) (models.EntryFields, error)) (models.Entry, error)
	// Delete hides the entry; it isn't listed or found again.
	Delete(ctx context.Context, user models.UserID, id models.EntryID) error
}

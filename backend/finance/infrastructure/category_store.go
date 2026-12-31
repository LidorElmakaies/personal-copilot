package infrastructure

import (
	"context"

	"personal-copilot/finance/models"
)

// CategoryStore keeps the users' categories. Another user's category is ErrCategoryNotFound, and a name that an active one
// already has, in any case, is ErrCategoryNameTaken.
type CategoryStore interface {
	// List has archived ones too, in the user's order.
	List(ctx context.Context, user models.UserID) ([]models.Category, error)
	// CreateFirst saves a new user's categories, and does nothing for a user who has any.
	CreateFirst(ctx context.Context, user models.UserID, first []models.CategoryLook) error
	// Create puts it last.
	Create(ctx context.Context, user models.UserID, look models.CategoryLook) (models.Category, error)
	// Edit changes the parts that are set. Archiving one already archived keeps its time.
	Edit(ctx context.Context, user models.UserID, id models.CategoryID, change models.CategoryChange) (models.Category, error)
}

package application

import (
	"context"

	"personal-copilot/finance/models"
)

// Categories is the caller's own categories. A new user gets the first ones, in their language, at the first use.
type Categories interface {
	// List has archived ones too, in the user's order.
	List(ctx context.Context, user models.UserID, language models.Language) ([]models.Category, error)
	Add(ctx context.Context, user models.UserID, language models.Language, look models.CategoryLook) (models.Category, error)
	// Edit renames, changes the icon, archives or restores.
	Edit(ctx context.Context, user models.UserID, id models.CategoryID, change models.CategoryChange) (models.Category, error)
}

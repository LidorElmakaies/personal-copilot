// Package categories is application's Categories, over CategoryStore.
package categories

import (
	"context"

	"personal-copilot/finance/infrastructure"
	"personal-copilot/finance/models"
)

// Service reads and changes the caller's own categories.
type Service struct{ store infrastructure.CategoryStore }

// New returns the use cases over store.
func New(store infrastructure.CategoryStore) *Service { return &Service{store} }

// List returns the user's categories, a new user's first ones included.
func (s *Service) List(ctx context.Context, user models.UserID, language models.Language) ([]models.Category, error) {
	list, err := s.store.List(ctx, user)
	if err != nil || len(list) > 0 {
		return list, err
	}
	if err := s.store.CreateFirst(ctx, user, models.FirstCategories(language)); err != nil {
		return nil, err
	}
	return s.store.List(ctx, user)
}

// Add saves a new category, after the first ones.
func (s *Service) Add(ctx context.Context, user models.UserID, language models.Language, look models.CategoryLook) (models.Category, error) {
	look = look.Cleaned()
	if err := look.Check(); err != nil {
		return models.Category{}, err
	}
	if err := s.store.CreateFirst(ctx, user, models.FirstCategories(language)); err != nil {
		return models.Category{}, err
	}
	return s.store.Create(ctx, user, look)
}

// Edit changes the parts of a category that are set.
func (s *Service) Edit(ctx context.Context, user models.UserID, id models.CategoryID, change models.CategoryChange) (models.Category, error) {
	if !models.ValidID(string(id)) {
		return models.Category{}, models.ErrCategoryNotFound
	}
	change = change.Cleaned()
	if err := change.Check(); err != nil {
		return models.Category{}, err
	}
	return s.store.Edit(ctx, user, id, change)
}

// Package cards is application's Cards, over CardStore.
package cards

import (
	"context"

	"personal-copilot/finance/infrastructure"
	"personal-copilot/finance/models"
)

// Service reads and changes the caller's own cards.
type Service struct{ store infrastructure.CardStore }

// New returns the use cases over store.
func New(store infrastructure.CardStore) *Service { return &Service{store} }

// List returns the user's cards, the most recently used first.
func (s *Service) List(ctx context.Context, user models.UserID) ([]models.Card, error) {
	return s.store.List(ctx, user)
}

// Add saves a card by its last 4 digits.
func (s *Service) Add(ctx context.Context, user models.UserID, last4 models.Last4) (models.Card, error) {
	if !last4.Valid() {
		return models.Card{}, models.ErrLast4
	}
	return s.store.Create(ctx, user, last4, models.FirstBillingDay)
}

// SetBillingDay changes the day of a card's reminder.
func (s *Service) SetBillingDay(ctx context.Context, user models.UserID, id models.CardID, day int) (models.Card, error) {
	if !models.ValidID(string(id)) {
		return models.Card{}, models.ErrCardNotFound
	}
	if !models.ValidBillingDay(day) {
		return models.Card{}, models.ErrBillingDay
	}
	return s.store.SetBillingDay(ctx, user, id, day)
}

// Remove deletes a card.
func (s *Service) Remove(ctx context.Context, user models.UserID, id models.CardID) error {
	if !models.ValidID(string(id)) {
		return models.ErrCardNotFound
	}
	return s.store.Delete(ctx, user, id)
}

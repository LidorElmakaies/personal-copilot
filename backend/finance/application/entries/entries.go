// Package entries is application's Entries, over EntryStore.
package entries

import (
	"context"
	"time"

	"personal-copilot/finance/infrastructure"
	"personal-copilot/finance/models"
)

// Service reads and changes what the caller spent and received.
type Service struct {
	entries    infrastructure.EntryStore
	cards      infrastructure.CardStore
	categories infrastructure.CategoryStore
	now        func() time.Time
}

// New takes the clock that says what day it is.
func New(entries infrastructure.EntryStore, cards infrastructure.CardStore, categories infrastructure.CategoryStore, now func() time.Time) *Service {
	return &Service{entries, cards, categories, now}
}

// Month returns a month's entries, the latest day first.
func (s *Service) Month(ctx context.Context, user models.UserID, month models.Month) ([]models.Entry, error) {
	if !month.Valid() {
		return nil, models.ErrMonth
	}
	return s.entries.Month(ctx, user, month)
}

// Add saves a new entry. One already sent is returned before any check: its card may have been removed since.
func (s *Service) Add(ctx context.Context, user models.UserID, id models.ClientID, fields models.EntryFields) (models.Entry, error) {
	if !id.Valid() {
		return models.Entry{}, models.ErrClientID
	}
	if sent, found, err := s.entries.Sent(ctx, user, id); err != nil || found {
		return sent, err
	}
	fields = fields.Cleaned()
	if err := fields.Check(models.DayOf(s.now())); err != nil {
		return models.Entry{}, err
	}
	cards, categories, err := s.own(ctx, user)
	if err != nil {
		return models.Entry{}, err
	}
	if err := fields.CheckOwn(nil, cards, categories); err != nil {
		return models.Entry{}, err
	}
	return s.entries.Create(ctx, user, id, fields)
}

// Edit changes the parts of an entry that are set; the whole must still keep the rules.
func (s *Service) Edit(ctx context.Context, user models.UserID, id models.EntryID, change models.EntryChange) (models.Entry, error) {
	if !models.ValidID(string(id)) {
		return models.Entry{}, models.ErrEntryNotFound
	}
	cards, categories, err := s.own(ctx, user)
	if err != nil {
		return models.Entry{}, err
	}
	return s.entries.Edit(ctx, user, id, func(was models.EntryFields) (models.EntryFields, error) {
		edited := change.Of(was).Cleaned()
		if err := edited.Check(models.DayOf(s.now())); err != nil {
			return was, err
		}
		return edited, edited.CheckOwn(&was, cards, categories)
	})
}

// Delete hides an entry.
func (s *Service) Delete(ctx context.Context, user models.UserID, id models.EntryID) error {
	if !models.ValidID(string(id)) {
		return models.ErrEntryNotFound
	}
	return s.entries.Delete(ctx, user, id)
}

func (s *Service) own(ctx context.Context, user models.UserID) ([]models.Card, []models.Category, error) {
	cards, err := s.cards.List(ctx, user)
	if err != nil {
		return nil, nil, err
	}
	categories, err := s.categories.List(ctx, user)
	return cards, categories, err
}

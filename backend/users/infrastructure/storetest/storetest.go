// Package storetest is the tests every UserStore and ProfileStore must pass, whatever technology is behind them.
package storetest

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"personal-copilot/users/infrastructure"
	"personal-copilot/users/models"
)

const (
	one = models.UserID("11111111-1111-4111-8111-111111111111")
	two = models.UserID("22222222-2222-4222-8222-222222222222")
)

// Store is both, over the same data.
type Store interface {
	infrastructure.UserStore
	infrastructure.ProfileStore
}

// Run gives each test an empty store.
func Run(t *testing.T, empty func(*testing.T) Store) {
	for name, test := range map[string]func(*testing.T, Store){
		"profile":           profile,
		"no such user":      noSuchUser,
		"ensure and delete": ensureAndDelete,
		"ensure while":      ensureWhile,
	} {
		t.Run(name, func(t *testing.T) { test(t, empty(t)) })
	}
}

func profile(t *testing.T, s Store) {
	ctx := t.Context()
	details := models.Details{FirstName: new("Dana"), Phone: new("+972501234567")}
	if err := errors.Join(s.Create(ctx, one, false, details), s.Create(ctx, two, true, models.Details{})); err != nil {
		t.Fatal(err)
	}
	expect := func(step string, got models.Profile, err error, want models.Profile) {
		t.Helper()
		if err != nil || !reflect.DeepEqual(got, want) {
			t.Errorf("%s = %+v, %v", step, got, err)
		}
	}
	got, err := s.Find(ctx, one)
	expect("find", got, err, models.Profile{Details: details})

	got, err = s.Edit(ctx, one, models.DetailsChange{LastName: models.Edit{Set: true, Value: new("לוי")}, Phone: models.Edit{Set: true}})
	want := models.Profile{FirstName: new("Dana"), LastName: new("לוי")}
	expect("edit", got, err, want)

	at := models.Location{Lat: 31.7, Lon: 35.2, UpdatedAt: time.Date(2027, 1, 1, 8, 0, 0, 0, time.UTC)}
	got, err = s.Move(ctx, one, at)
	if err == nil && got.Location != nil {
		got.Location.UpdatedAt = got.Location.UpdatedAt.UTC()
	}
	want.Location = &at
	expect("move", got, err, want)

	got, err = s.Find(ctx, two)
	expect("someone else's", got, err, models.Profile{})
}

func noSuchUser(t *testing.T, s Store) {
	ctx := t.Context()
	_, find := s.Find(ctx, one)
	_, edit := s.Edit(ctx, one, models.DetailsChange{Phone: models.Edit{Set: true}})
	_, move := s.Move(ctx, one, models.Location{UpdatedAt: time.Now()})
	for name, err := range map[string]error{"find": find, "edit": edit, "move": move} {
		if !errors.Is(err, models.ErrAccountNotFound) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := s.Delete(ctx, one); err != nil {
		t.Errorf("delete: %v", err)
	}
	if _, err := s.Find(ctx, one); !errors.Is(err, models.ErrAccountNotFound) {
		t.Errorf("a write made a user: %v", err)
	}
}

func ensureAndDelete(t *testing.T, s Store) {
	ctx := t.Context()
	if err := s.Ensure(ctx, one, true); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Edit(ctx, one, models.DetailsChange{FirstName: models.Edit{Set: true, Value: new("Dana")}}); err != nil {
		t.Fatal(err)
	}
	if err := s.Ensure(ctx, one, false); err != nil {
		t.Fatal(err)
	}
	if p, err := s.Find(ctx, one); err != nil || p.FirstName == nil {
		t.Errorf("the profile changed: %+v, %v", p, err)
	}
	if err := s.Delete(ctx, one); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Find(ctx, one); !errors.Is(err, models.ErrAccountNotFound) {
		t.Errorf("after delete: %v", err)
	}
}

func ensureWhile(t *testing.T, s Store) {
	ctx := t.Context()
	errStop := errors.New("stop")
	if err := s.EnsureWhile(ctx, one, false, func(context.Context) error { return errStop }); !errors.Is(err, errStop) {
		t.Errorf("err = %v", err)
	}
	if _, err := s.Find(ctx, one); !errors.Is(err, models.ErrAccountNotFound) {
		t.Errorf("a failed one left its row: %v", err)
	}
	if err := s.Ensure(ctx, one, false); err != nil {
		t.Fatal(err)
	}

	// The row is already right, and held all the same.
	second := make(chan error, 1)
	err := s.EnsureWhile(ctx, one, false, func(ctx context.Context) error {
		go func() { second <- s.EnsureWhile(ctx, one, false, func(context.Context) error { return nil }) }()
		if err := s.Ensure(ctx, two, false); err != nil {
			t.Errorf("another user waits too: %v", err)
		}
		select {
		case err := <-second:
			t.Errorf("the second didn't wait: %v", err)
		case <-time.After(300 * time.Millisecond):
		}
		return nil
	})
	if err := errors.Join(err, <-second); err != nil {
		t.Error(err)
	}
}

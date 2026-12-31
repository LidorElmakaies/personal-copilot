//go:build integration

package postgres_test

import (
	"context"
	"errors"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	common "personal-copilot/common/go/postgres"
	"personal-copilot/users/application"
	store "personal-copilot/users/infrastructure/postgres"
	"personal-copilot/users/models"
)

const (
	one = models.UserID("11111111-1111-4111-8111-111111111111")
	two = models.UserID("22222222-2222-4222-8222-222222222222")
)

// The migrations name their schema, so the tests share it and each starts with empty tables.
func open(t *testing.T) (*store.Store, *pgxpool.Pool) {
	t.Helper()
	ctx := t.Context()
	pool, err := common.Open(ctx, os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	files, err := store.Migrations()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "CREATE SCHEMA IF NOT EXISTS users"); err != nil {
		t.Fatal(err)
	}
	if err := common.Migrate(ctx, pool, store.Schema, files); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "TRUNCATE users.users CASCADE"); err != nil {
		t.Fatal(err)
	}
	return store.NewStore(pool), pool
}

func TestProfile(t *testing.T) {
	s, _ := open(t)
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

func TestNoSuchUser(t *testing.T) {
	s, pool := open(t)
	ctx := t.Context()
	_, find := s.Find(ctx, one)
	_, edit := s.Edit(ctx, one, models.DetailsChange{Phone: models.Edit{Set: true}})
	_, move := s.Move(ctx, one, models.Location{UpdatedAt: time.Now()})
	for name, err := range map[string]error{"find": find, "edit": edit, "move": move} {
		if !errors.Is(err, application.ErrAccountNotFound) {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := s.Delete(ctx, one); err != nil {
		t.Errorf("delete: %v", err)
	}
	var rows int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM users.profiles").Scan(&rows); err != nil || rows != 0 {
		t.Errorf("rows = %d, %v", rows, err)
	}
}

func TestEnsureAndDelete(t *testing.T) {
	s, pool := open(t)
	ctx := t.Context()
	isTest := func() (marked bool) {
		t.Helper()
		if err := pool.QueryRow(ctx, "SELECT is_test FROM users.users WHERE id = $1", one).Scan(&marked); err != nil {
			t.Fatal(err)
		}
		return marked
	}
	if err := s.Ensure(ctx, one, true); err != nil || !isTest() {
		t.Fatalf("missing row: %v", err)
	}
	if _, err := s.Edit(ctx, one, models.DetailsChange{FirstName: models.Edit{Set: true, Value: new("Dana")}}); err != nil {
		t.Fatal(err)
	}
	if err := s.Ensure(ctx, one, false); err != nil || isTest() {
		t.Errorf("wrong mark: %v", err)
	}
	if p, err := s.Find(ctx, one); err != nil || p.FirstName == nil {
		t.Errorf("the profile changed: %+v, %v", p, err)
	}
	if err := s.Delete(ctx, one); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Find(ctx, one); !errors.Is(err, application.ErrAccountNotFound) {
		t.Errorf("after delete: %v", err)
	}
}

func TestEnsureWhile(t *testing.T) {
	s, _ := open(t)
	ctx := t.Context()
	errStop := errors.New("stop")
	if err := s.EnsureWhile(ctx, one, false, func(context.Context) error { return errStop }); !errors.Is(err, errStop) {
		t.Errorf("err = %v", err)
	}
	if _, err := s.Find(ctx, one); !errors.Is(err, application.ErrAccountNotFound) {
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

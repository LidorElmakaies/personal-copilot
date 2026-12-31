//go:build integration

package postgres_test

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	common "personal-copilot/common/go/postgres"
	store "personal-copilot/users/infrastructure/postgres"
	"personal-copilot/users/infrastructure/storetest"
	"personal-copilot/users/models"
)

const one = models.UserID("11111111-1111-4111-8111-111111111111")

type stores struct {
	*store.UserStore
	*store.ProfileStore
}

// The migrations name their schema, so the tests share it and each starts with empty tables.
func open(t *testing.T) (stores, *pgxpool.Pool) {
	t.Helper()
	ctx := t.Context()
	pool, err := common.Open(ctx, os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	// As postgres-init does.
	for _, sql := range []string{
		"CREATE SCHEMA IF NOT EXISTS users",
		"DO $$ BEGIN CREATE ROLE finance LOGIN; EXCEPTION WHEN duplicate_object THEN END $$",
	} {
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	migrated, err := store.Open(ctx, os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	migrated.Close()
	if _, err := pool.Exec(ctx, "TRUNCATE users.users CASCADE"); err != nil {
		t.Fatal(err)
	}
	return stores{store.NewUserStore(pool), store.NewProfileStore(pool)}, pool
}

func TestStore(t *testing.T) {
	storetest.Run(t, func(t *testing.T) storetest.Store {
		s, _ := open(t)
		return s
	})
}

func TestEnsureMarksATestAccount(t *testing.T) {
	s, pool := open(t)
	ctx := t.Context()
	for _, want := range []bool{true, false} {
		var isTest bool
		if err := s.Ensure(ctx, one, want); err != nil {
			t.Fatal(err)
		}
		if err := pool.QueryRow(ctx, "SELECT is_test FROM users.users WHERE id = $1", one).Scan(&isTest); err != nil || isTest != want {
			t.Errorf("is_test = %v, %v", isTest, err)
		}
	}
}

func TestFinanceMayOnlyReferenceAUser(t *testing.T) {
	s, pool := open(t)
	ctx := t.Context()
	if err := s.Ensure(ctx, one, false); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = pool.Exec(context.WithoutCancel(ctx), "DROP SCHEMA IF EXISTS finance_try CASCADE") })
	if _, err := pool.Exec(ctx, "CREATE SCHEMA finance_try AUTHORIZATION finance"); err != nil {
		t.Fatal(err)
	}
	as := func(sql string) error {
		return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, "SET LOCAL ROLE finance"); err != nil {
				return err
			}
			_, err := tx.Exec(ctx, sql)
			return err
		})
	}
	if err := as(`CREATE TABLE finance_try.entries (user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE CASCADE);
		INSERT INTO finance_try.entries VALUES ('` + string(one) + `')`); err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{"SELECT id FROM users.users", "SELECT * FROM users.profiles", "DELETE FROM users.users", "CREATE TABLE users.x ()"} {
		var refused *pgconn.PgError
		if err := as(sql); !errors.As(err, &refused) || refused.Code != "42501" {
			t.Errorf("%s: %v", sql, err)
		}
	}
	if err := s.Delete(ctx, one); err != nil {
		t.Fatal(err)
	}
	var rows int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM finance_try.entries").Scan(&rows); err != nil || rows != 0 {
		t.Errorf("rows left = %d, %v", rows, err)
	}
}

//go:build integration

package postgres_test

import (
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	common "personal-copilot/common/go/postgres"
	"personal-copilot/finance/infrastructure/postgres"
	"personal-copilot/finance/infrastructure/storetest"
	"personal-copilot/finance/models"
)

// Its own database, as users' tests share the server and make the schema users too. The tests of one package take turns.
func open(t *testing.T) (storetest.Stores, *pgxpool.Pool) {
	t.Helper()
	ctx := t.Context()
	server, err := common.Open(ctx, os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	for _, sql := range []string{"DROP DATABASE IF EXISTS finance_test WITH (FORCE)", "CREATE DATABASE finance_test"} {
		if _, err := server.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	config := server.Config().ConnConfig.Copy()
	url := "postgres://" + config.User + ":" + config.Password + "@" + config.Host + ":5432/finance_test"
	pool, err := common.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	// What postgres-init and users make.
	if _, err := pool.Exec(ctx, `CREATE SCHEMA finance; CREATE SCHEMA users; CREATE TABLE users.users (id uuid PRIMARY KEY)`); err != nil {
		t.Fatal(err)
	}
	for _, user := range []models.UserID{storetest.One, storetest.Two} {
		if _, err := pool.Exec(ctx, `INSERT INTO users.users VALUES ($1)`, user); err != nil {
			t.Fatal(err)
		}
	}
	migrated, err := postgres.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	migrated.Close()
	return storetest.Stores{
		Cards: postgres.NewCardStore(pool), Categories: postgres.NewCategoryStore(pool), Entries: postgres.NewEntryStore(pool),
	}, pool
}

func TestStores(t *testing.T) {
	storetest.Run(t, func(t *testing.T) storetest.Stores {
		s, _ := open(t)
		return s
	})
}

func TestADeletedAccountTakesItsDataAlong(t *testing.T) {
	s, pool := open(t)
	ctx := t.Context()
	for _, user := range []models.UserID{storetest.One, storetest.Two} {
		if err := s.Categories.CreateFirst(ctx, user, models.FirstCategories(models.English)); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Cards.Create(ctx, user, "4821", 10); err != nil {
			t.Fatal(err)
		}
		list, err := s.Categories.List(ctx, user)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := s.Entries.Create(ctx, user, "a", models.EntryFields{
			OccurredOn: "2027-01-01", Amount: 1, Direction: models.Expense, Category: list[0].ID, PaidWith: models.PaidByCash,
		}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := pool.Exec(ctx, "DELETE FROM users.users WHERE id = $1", storetest.One); err != nil {
		t.Fatal(err)
	}
	var one, two int
	err := pool.QueryRow(ctx, `
		SELECT count(*) FILTER (WHERE user_id = $1), count(*) FILTER (WHERE user_id = $2) FROM (
			SELECT user_id FROM finance.cards UNION ALL SELECT user_id FROM finance.categories UNION ALL SELECT user_id FROM finance.entries
		) AS rows`, storetest.One, storetest.Two).Scan(&one, &two)
	if err != nil || one != 0 || two != 12 {
		t.Errorf("left: %d of the deleted one's, %d of the other's, %v", one, two, err)
	}
}

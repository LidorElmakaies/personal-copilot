//go:build integration

package postgres_test

import (
	"os"
	"strings"
	"sync"
	"testing"
	"testing/fstest"

	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/internal/platform/postgres"
)

const create = "-- +goose Up\nCREATE TABLE %s.items (id int PRIMARY KEY);\n"

func open(t *testing.T, schema string) *pgxpool.Pool {
	t.Helper()
	pool, err := postgres.Open(t.Context(), os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(t.Context(), "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	return pool
}

func files(schema string, extra ...string) fstest.MapFS {
	all := fstest.MapFS{"00001_items.sql": {Data: []byte(strings.ReplaceAll(create, "%s", schema))}}
	for _, sql := range extra {
		all["00002_extra.sql"] = &fstest.MapFile{Data: []byte("-- +goose Up\n" + sql)}
	}
	return all
}

func tables(t *testing.T, pool *pgxpool.Pool, schema string) string {
	t.Helper()
	var names string
	err := pool.QueryRow(t.Context(),
		"SELECT coalesce(string_agg(tablename, ' ' ORDER BY tablename), '') FROM pg_tables WHERE schemaname = $1", schema).Scan(&names)
	if err != nil {
		t.Fatal(err)
	}
	return names
}

func TestMigrate(t *testing.T) {
	pool := open(t, "once")
	for range 2 { // the second start finds nothing to do
		if err := postgres.Migrate(t.Context(), pool, "once", files("once")); err != nil {
			t.Fatal(err)
		}
	}
	if got := tables(t, pool, "once"); got != "goose_db_version items" {
		t.Errorf("tables = %q", got)
	}
	if got := tables(t, pool, "public"); got != "" {
		t.Errorf("tables outside the service's schema: %q", got)
	}
}

func TestMigrateWithNoFiles(t *testing.T) {
	pool := open(t, "none")
	if err := postgres.Migrate(t.Context(), pool, "none", fstest.MapFS{}); err != nil {
		t.Error(err)
	}
}

func TestMigrateTwoCopiesAtOnce(t *testing.T) {
	pool := open(t, "twice")
	var copies sync.WaitGroup
	for range 2 {
		copies.Go(func() {
			if err := postgres.Migrate(t.Context(), pool, "twice", files("twice")); err != nil {
				t.Error(err)
			}
		})
	}
	copies.Wait()
}

func TestMigrateUndoesAFileThatFails(t *testing.T) {
	pool := open(t, "broken")
	err := postgres.Migrate(t.Context(), pool, "broken", files("broken", "CREATE TABLE broken.half (id int);\nSELECT nothing;"))
	if err == nil {
		t.Fatal("no error")
	}
	if got := tables(t, pool, "broken"); got != "goose_db_version items" {
		t.Errorf("tables = %q", got)
	}
}

func TestOpenNeverShowsThePassword(t *testing.T) {
	for _, address := range []string{"postgres://me:hunter2@127.0.0.1:1/db", "postgres://me:hunter2@127.0.0.1:port/db"} {
		_, err := postgres.Open(t.Context(), address)
		if err == nil || strings.Contains(err.Error(), "hunter2") {
			t.Errorf("err = %v", err)
		}
	}
}

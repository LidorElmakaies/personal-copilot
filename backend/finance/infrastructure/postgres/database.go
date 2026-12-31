// Package postgres keeps what finance saves, in the schema finance, as the database user finance.
package postgres

import (
	"context"
	"embed"

	"github.com/jackc/pgx/v5/pgxpool"

	"personal-copilot/common/go/postgres"
)

//go:embed migrations/*.sql
var migrations embed.FS

// Open connects to the database, with the schema finance up to date.
func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	return postgres.OpenSchema(ctx, url, "finance", migrations)
}

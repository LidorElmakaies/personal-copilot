package postgres

import (
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"personal-copilot/finance/models"
)

const (
	uniqueViolation     = "23505"
	foreignKeyViolation = "23503"
)

// known turns Postgres's errors into those of models: no row is notFound, and a broken unique rule is taken (nil when
// there's none). A user without an account can only be one deleted while its token still works.
func known(err, notFound, taken error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return notFound
	}
	if refused, ok := errors.AsType[*pgconn.PgError](err); ok {
		switch {
		case refused.Code == uniqueViolation && taken != nil:
			return taken
		case refused.Code == foreignKeyViolation:
			return models.ErrAccountNotFound
		}
	}
	return err
}

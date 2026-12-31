// Package cli is what can be asked of the users service from inside its container only: /service <command>.
package cli

import (
	"context"
	"errors"

	"personal-copilot/users/application"
	"personal-copilot/users/models"
)

// SetRole is "/service set-role <id> <role>", run by scripts/admin.js. It's not a route, so nobody can reach it from
// outside this PC.
func SetRole(ctx context.Context, app application.Providers, args []string) error {
	if len(args) != 2 {
		return errors.New("usage: set-role <id> <role>")
	}
	return app.Accounts().SetRole(ctx, models.UserID(args[0]), models.Role(args[1]))
}

package cli_test

import (
	"context"
	"errors"
	"testing"

	"personal-copilot/common/go/di"
	"personal-copilot/users/api/cli"
	"personal-copilot/users/application"
	"personal-copilot/users/models"
)

// accounts answers SetRole only; anything else would panic.
type accounts struct {
	application.Accounts
	asked []string
	err   error
}

func (a *accounts) SetRole(_ context.Context, id models.UserID, role models.Role) error {
	a.asked = append(a.asked, string(id)+" "+string(role))
	return a.err
}

func TestSetRole(t *testing.T) {
	fake := &accounts{}
	app := application.Providers{Accounts: di.Singleton(func() application.Accounts { return fake })}
	for _, args := range [][]string{nil, {"id-1"}, {"id-1", "admin", "x"}} {
		if err := cli.SetRole(t.Context(), app, args); err == nil {
			t.Errorf("%q passed", args)
		}
	}
	if err := cli.SetRole(t.Context(), app, []string{"id-1", "admin"}); err != nil {
		t.Error(err)
	}
	fake.err = models.ErrAccountNotFound
	if err := cli.SetRole(t.Context(), app, []string{"id-2", "user"}); !errors.Is(err, fake.err) {
		t.Errorf("err = %v", err)
	}
	if len(fake.asked) != 2 || fake.asked[0] != "id-1 admin" || fake.asked[1] != "id-2 user" {
		t.Errorf("asked = %q", fake.asked)
	}
}

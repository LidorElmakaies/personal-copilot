package application_test

import (
	"cmp"
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"personal-copilot/users/application"
	"personal-copilot/users/models"
)

var (
	errDown = errors.New("down")
	errBlip = errors.New("down once")
)

// world is both stores: it writes down each step, and fails those in failing, by name or with their arguments.
type world struct {
	steps   []string
	failing map[string]error
	// What another device did while this one waited for the row.
	meanwhile func()
}

func (w *world) step(ctx context.Context, name string, args ...string) error {
	step := strings.Join(append([]string{name}, args...), " ")
	w.steps = append(w.steps, step)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	err := cmp.Or(w.failing[step], w.failing[name])
	if errors.Is(err, errBlip) {
		delete(w.failing, name)
	}
	return err
}

type identity struct{ *world }

func (i identity) Create(ctx context.Context, email, _ string) (models.UserID, error) {
	return "id", i.step(ctx, "create", email)
}

func (i identity) SetRole(ctx context.Context, _ models.UserID, role models.Role) error {
	return i.step(ctx, "role", string(role))
}

func (i identity) Change(ctx context.Context, _ models.UserID, _ models.CredentialsChange) error {
	return i.step(ctx, "change")
}
func (i identity) Delete(ctx context.Context, _ models.UserID) error { return i.step(ctx, "delete") }
func (i identity) Login(ctx context.Context, email, password string) (models.UserID, models.Tokens, error) {
	return "id", models.Tokens{Access: "a", Refresh: "r-" + password}, i.step(ctx, "login", email, password)
}

func (i identity) Refresh(ctx context.Context, token string) (models.Tokens, error) {
	return models.Tokens{Access: "a2", Refresh: token + "2"}, i.step(ctx, "refresh", token)
}

func (i identity) EndSession(ctx context.Context, token string) error {
	return i.step(ctx, "end", token)
}

func (i identity) EndAllSessions(ctx context.Context, _ models.UserID) error {
	return i.step(ctx, "end-all")
}

type users struct{ *world }

func mark(isTest bool) string {
	if isTest {
		return "test"
	}
	return "real"
}

func (u users) Create(ctx context.Context, _ models.UserID, isTest bool, _ models.Details) error {
	return u.step(ctx, "row", mark(isTest))
}

func (u users) Ensure(ctx context.Context, _ models.UserID, isTest bool) error {
	return u.step(ctx, "ensure", mark(isTest))
}

func (u users) EnsureWhile(ctx context.Context, _ models.UserID, isTest bool, do func(context.Context) error) error {
	if err := u.step(ctx, "hold", mark(isTest)); err != nil {
		return err
	}
	if u.meanwhile != nil {
		u.meanwhile()
	}
	return do(ctx)
}
func (u users) Delete(ctx context.Context, _ models.UserID) error { return u.step(ctx, "delete-row") }

func TestSteps(t *testing.T) {
	register := func(ctx context.Context, a *application.Accounts) error {
		_, err := a.Register(ctx, "a@x.com", "old", models.Details{})
		return err
	}
	change := func(c models.CredentialsChange) func(context.Context, *application.Accounts) error {
		return func(ctx context.Context, a *application.Accounts) error {
			_, err := a.Change(ctx, "a@x.com", "old", c)
			return err
		}
	}
	remove := func(ctx context.Context, a *application.Accounts) error { return a.Delete(ctx, "a@x.com", "old") }
	cases := []struct {
		name  string
		run   func(context.Context, *application.Accounts) error
		fails string
		with  error
		want  error
		steps []string
	}{
		{"register", register, "", nil, nil, []string{"create a@x.com", "row real", "login a@x.com old"}},
		{"register: email taken", register, "create", application.ErrEmailTaken, application.ErrEmailTaken, []string{"create a@x.com"}},
		{"register: no row, so no account", register, "row", errDown, errDown, []string{"create a@x.com", "row real", "delete-row", "delete"}},
		{"register: no login, so no account", register, "login", errDown, errDown, []string{"create a@x.com", "row real", "login a@x.com old", "delete-row", "delete"}},
		{"login repairs the row", func(ctx context.Context, a *application.Accounts) error {
			_, err := a.Login(ctx, "a@x.TEST", "old")
			return err
		}, "", nil, nil, []string{"login a@x.TEST old", "ensure test"}},
		{"new email keeps the other sessions", change(models.CredentialsChange{Email: new("b@x.com")}), "", nil, nil,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "change", "refresh r-old"}},
		{"new password ends them, before and after", change(models.CredentialsChange{Password: new("new")}), "", nil, nil,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "change", "end-all", "login a@x.com new"}},
		{"both", change(models.CredentialsChange{Email: new("b@x.com"), Password: new("new")}), "", nil, nil,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "change", "end-all", "login b@x.com new"}},
		{"change: wrong password", change(models.CredentialsChange{Password: new("new")}), "login", application.ErrInvalidCredentials, application.ErrInvalidCredentials,
			[]string{"login a@x.com old"}},
		{"change: the check stays open, so no change", change(models.CredentialsChange{Password: new("new")}), "end", errDown, errDown,
			[]string{"login a@x.com old", "end r-old"}},
		{"change: no row, so no change", change(models.CredentialsChange{Password: new("new")}), "hold", errDown, errDown,
			[]string{"login a@x.com old", "end r-old", "hold real"}},
		{"change: email taken, its session ends", change(models.CredentialsChange{Email: new("b@x.com")}), "change", application.ErrEmailTaken, application.ErrEmailTaken,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "change", "end r-old"}},
		{"change: refused with a password", change(models.CredentialsChange{Email: new("b@x.com"), Password: new("new")}), "change", application.ErrEmailTaken, application.ErrEmailTaken,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "change"}},
		{"change: maybe saved, so every session ends", change(models.CredentialsChange{Password: new("new")}), "change", errDown, errDown,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "change", "end-all"}},
		{"change: ending the sessions is tried again", change(models.CredentialsChange{Password: new("new")}), "end-all", errBlip, nil,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "end-all", "change", "end-all", "login a@x.com new"}},
		{"change: the sessions can't be ended, so no change", change(models.CredentialsChange{Password: new("new")}), "end-all", errDown, errDown,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "end-all"}},
		{"change: no new login, but the sessions ended", change(models.CredentialsChange{Password: new("new")}), "login a@x.com new", errDown, errDown,
			[]string{"login a@x.com old", "end r-old", "hold real", "login a@x.com old", "end-all", "change", "end-all", "login a@x.com new"}},
		{"delete", remove, "", nil, nil, []string{"login a@x.com old", "delete-row", "delete"}},
		{"delete: the data stays, so does the account", remove, "delete-row", errDown, errDown, []string{"login a@x.com old", "delete-row"}},
		{"delete: the account stays, to be repeated", remove, "delete", errDown, errDown, []string{"login a@x.com old", "delete-row", "delete"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			w := &world{failing: map[string]error{c.fails: c.with}}
			if err := c.run(t.Context(), application.NewAccounts(identity{w}, users{w})); !errors.Is(err, c.want) {
				t.Errorf("err = %v", err)
			}
			if !slices.Equal(w.steps, c.steps) {
				t.Errorf("steps = %q", w.steps)
			}
		})
	}
}

func TestTheSecondOfTwoChangesIsRefused(t *testing.T) {
	w := &world{failing: map[string]error{}}
	w.meanwhile = func() { w.failing["login a@x.com old"] = application.ErrInvalidCredentials }
	_, err := application.NewAccounts(identity{w}, users{w}).Change(t.Context(), "a@x.com", "old", models.CredentialsChange{Password: new("mine")})
	if !errors.Is(err, application.ErrInvalidCredentials) || slices.Contains(w.steps, "change") || slices.Contains(w.steps, "end-all") {
		t.Errorf("err = %v, steps = %q", err, w.steps)
	}
}

func TestAChangeSurvivesTheCallerLeaving(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	w := &world{}
	if _, err := application.NewAccounts(identity{w}, users{w}).Register(ctx, "a@x.com", "old", models.Details{}); err != nil {
		t.Error(err)
	}
}

func TestSetRole(t *testing.T) {
	w := &world{failing: map[string]error{"role user": application.ErrAccountNotFound}}
	a := application.NewAccounts(identity{w}, users{w})
	if err := a.SetRole(t.Context(), "id", models.RoleAdmin); err != nil {
		t.Error(err)
	}
	if err := a.SetRole(t.Context(), "id", models.RoleUser); !errors.Is(err, application.ErrAccountNotFound) {
		t.Errorf("err = %v", err)
	}
	if err := a.SetRole(t.Context(), "id", "owner"); err == nil || len(w.steps) != 2 {
		t.Errorf("err = %v, steps = %q", err, w.steps)
	}
}

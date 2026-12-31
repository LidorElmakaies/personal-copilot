package httpapi_test

import (
	"context"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/di"
	"personal-copilot/users/api/httpapi"
	"personal-copilot/users/application/factory"
	"personal-copilot/users/infrastructure"
	"personal-copilot/users/models"
)

// stores knows the account a@x.com / password, with the id "me".
type stores struct {
	details models.Details
	at      *models.Location
}

func (*stores) check(email, password string) (models.UserID, models.Tokens, error) {
	if email == "down@x.com" {
		return "", models.Tokens{}, errors.New("secret detail")
	}
	if password != "password" {
		return "", models.Tokens{}, models.ErrInvalidCredentials
	}
	return "me", models.Tokens{Access: "A", Refresh: "R"}, nil
}

type identity struct{ *stores }

func (identity) Create(_ context.Context, email, _ string) (models.UserID, error) {
	switch email {
	case "taken@x.com":
		return "", models.ErrEmailTaken
	case "a..b@x.com":
		return "", models.ErrEmailRefused
	}
	return "me", nil
}

func (identity) Change(_ context.Context, _ models.UserID, change models.CredentialsChange) error {
	if change.Email != nil && *change.Email == "taken@x.com" {
		return models.ErrEmailTaken
	}
	return nil
}
func (identity) SetRole(context.Context, models.UserID, models.Role) error { return nil }
func (identity) Delete(context.Context, models.UserID) error               { return nil }
func (i identity) Login(_ context.Context, email, password string) (models.UserID, models.Tokens, error) {
	return i.check(email, password)
}

func (identity) Refresh(_ context.Context, token string) (models.Tokens, error) {
	if token != "R" {
		return models.Tokens{}, models.ErrInvalidRefreshToken
	}
	return models.Tokens{Access: "A2", Refresh: "R2"}, nil
}
func (identity) EndSession(context.Context, string) error            { return nil }
func (identity) EndAllSessions(context.Context, models.UserID) error { return nil }

type users struct{ *stores }

func (u users) Create(_ context.Context, _ models.UserID, _ bool, details models.Details) error {
	u.details = details
	return nil
}
func (users) Ensure(context.Context, models.UserID, bool) error { return nil }

func (users) EnsureWhile(ctx context.Context, _ models.UserID, _ bool, do func(context.Context) error) error {
	return do(ctx)
}
func (users) Delete(context.Context, models.UserID) error { return nil }

func (u users) Find(_ context.Context, id models.UserID) (models.Profile, error) {
	if id != "me" {
		return models.Profile{}, models.ErrAccountNotFound
	}
	return models.Profile{Details: u.details, Location: u.at}, nil
}

func (u users) Edit(ctx context.Context, id models.UserID, change models.DetailsChange) (models.Profile, error) {
	if change.FirstName.Set {
		u.details.FirstName = change.FirstName.Value
	}
	if change.Phone.Set {
		u.details.Phone = change.Phone.Value
	}
	return u.Find(ctx, id)
}

func (u users) Move(ctx context.Context, id models.UserID, to models.Location) (models.Profile, error) {
	u.at = &to
	return u.Find(ctx, id)
}

func TestRoutes(t *testing.T) {
	const pair = `{"access_token":"A","refresh_token":"R"}`
	const login = `"email":"a@x.com","currentPassword":"password"`
	problem := func(status, message, title string) string {
		return `{"statusCode":` + status + `,"message":` + message + `,"error":"` + title + `"}`
	}
	invalid := func(message string) string { return problem("400", `["`+message+`"]`, "Bad Request") }
	const nameRule = "firstName must be 1 to 100 English or Hebrew letters, with single spaces"
	wrongLogin := problem("401", `"Invalid email or password"`, "Unauthorized")
	taken := problem("409", `"Email is already registered"`, "Conflict")
	notFound := problem("404", `"Account not found"`, "Not Found")
	noUser := problem("401", `"Missing forwarded user id"`, "Unauthorized")
	cases := []struct {
		name, route, user, body string
		status                  int
		want                    string
	}{
		{"register", "POST /auth/register", "", `{"email":"n@x.com","password":"password","firstName":" Dana ","theme":"dark"}`, 201, pair},
		{"register: null detail", "POST /auth/register", "", `{"email":"n@x.com","password":"password","phone":null}`, 201, pair},
		{"register: taken", "POST /auth/register", "", `{"email":"taken@x.com","password":"password"}`, 409, taken},
		{"register: refused email", "POST /auth/register", "", `{"email":"a..b@x.com","password":"12345678"}`, 400, invalid("email must be an email address")},
		{"register: each problem", "POST /auth/register", "", `{"email":"x","password":"short","firstName":"R2D2","phone":5}`, 400,
			problem("400", `["email must be an email address","password must be at least 8 characters","`+nameRule+`","phone must be in international format, like +972501234567"]`, "Bad Request")},
		{"login", "POST /auth/login", "", `{"email":"a@x.com","password":"password"}`, 200, pair},
		{"login: wrong", "POST /auth/login", "", `{"email":"a@x.com","password":"nope"}`, 401, wrongLogin},
		{"login: no password", "POST /auth/login", "", `{"email":"a@x.com"}`, 400, invalid("password is required")},
		{"login: something is down", "POST /auth/login", "", `{"email":"down@x.com","password":"password"}`, 500, problem("500", `"Internal server error"`, "Internal Server Error")},
		{"refresh", "POST /auth/refresh", "", `{"refresh_token":"R"}`, 200, `{"access_token":"A2","refresh_token":"R2"}`},
		{"refresh: used", "POST /auth/refresh", "", `{"refresh_token":"old"}`, 401, problem("401", `"Invalid or expired refresh token"`, "Unauthorized")},
		{"refresh: none", "POST /auth/refresh", "", `{}`, 400, invalid("refresh_token is required")},
		{"logout", "POST /auth/logout", "", `{"refresh_token":"unknown"}`, 204, ""},
		{"change", "POST /auth/account", "", `{` + login + `,"newPassword":"password"}`, 200, pair},
		{"change: nothing", "POST /auth/account", "", `{` + login + `,"newEmail":null}`, 400, problem("400", `"At least one of newEmail or newPassword is required"`, "Bad Request")},
		{"change: bad email", "POST /auth/account", "", `{` + login + `,"newEmail":""}`, 400, invalid("newEmail must be an email address")},
		{"change: taken", "POST /auth/account", "", `{` + login + `,"newEmail":"taken@x.com"}`, 409, taken},
		{"change: wrong password", "POST /auth/account", "", `{"email":"a@x.com","currentPassword":"nope","newEmail":"b@x.com"}`, 401, wrongLogin},
		{"delete", "DELETE /auth/account", "", `{` + login + `}`, 204, ""},
		{"delete: wrong password", "DELETE /auth/account", "", `{"email":"a@x.com","currentPassword":"nope"}`, 401, wrongLogin},
		{"profile", "GET /users/me", "me", "", 200, `{"firstName":null,"lastName":null,"phone":null,"location":null}`},
		{"profile: deleted account", "GET /users/me", "gone", "", 404, notFound},
		{"profile: nobody", "GET /users/me", "", "", 401, noUser},
		{"edit", "PATCH /users/me", "me", `{"firstName":"דנה"}`, 200, `{"firstName":"דנה","lastName":null,"phone":null,"location":null}`},
		{"edit: clear", "PATCH /users/me", "me", `{"phone":null}`, 200, `{"firstName":null,"lastName":null,"phone":null,"location":null}`},
		{"edit: nothing", "PATCH /users/me", "me", `{"email":"b@x.com"}`, 400, problem("400", `"Nothing to update"`, "Bad Request")},
		{"edit: empty name", "PATCH /users/me", "me", `{"firstName":" "}`, 400, invalid(nameRule)},
		{"edit: deleted account", "PATCH /users/me", "gone", `{"phone":null}`, 404, notFound},
		{"edit: nobody", "PATCH /users/me", "", `{"phone":null}`, 401, noUser},
		{"move", "PUT /users/me/location", "me", `{"lat":31.7,"lon":35.2}`, 200,
			`{"firstName":null,"lastName":null,"phone":null,"location":{"lat":31.7,"lon":35.2,"updatedAt":"2027-01-01T08:00:00.123Z"}}`},
		{"move: off the map", "PUT /users/me/location", "me", `{"lat":91,"lon":0}`, 400, invalid("lat must be a number from -90 to 90, and lon from -180 to 180")},
		{"move: half", "PUT /users/me/location", "me", `{"lat":1}`, 400, invalid("lat must be a number from -90 to 90, and lon from -180 to 180")},
		{"move: nobody", "PUT /users/me/location", "", `{"lat":1,"lon":1}`, 401, noUser},
	}
	now := func() time.Time { return time.Date(2027, 1, 1, 10, 0, 0, 123456789, time.FixedZone("", 2*60*60)) }
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := &stores{}
			routes := httpapi.Routes(buildinfo.Info{}, factory.New(infrastructure.Providers{
				Identity: di.Singleton(func() infrastructure.Identity { return identity{s} }),
				Users:    di.Singleton(func() infrastructure.UserStore { return users{s} }),
				Profiles: di.Singleton(func() infrastructure.ProfileStore { return users{s} }),
			}, now))
			method, path, _ := strings.Cut(c.route, " ")
			request := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(c.body))
			if c.user != "" {
				request.Header.Set("X-User-Id", c.user)
			}
			answer := httptest.NewRecorder()
			routes.ServeHTTP(answer, request)
			if answer.Code != c.status || answer.Body.String() != c.want {
				t.Errorf("%d %s", answer.Code, answer.Body)
			}
			if c.name == "register" && (s.details.FirstName == nil || *s.details.FirstName != "Dana") {
				t.Errorf("details = %+v", s.details)
			}
		})
	}
}

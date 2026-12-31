package keycloak_test

import (
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"personal-copilot/users/application"
	"personal-copilot/users/infrastructure/keycloak"
	"personal-copilot/users/models"
)

const secret = "the-secret"

var jwt = "h." + base64.RawURLEncoding.EncodeToString([]byte(`{"sub":"id-1","email":"a@x.com"}`)) + ".s"

// fake answers the token API for the service itself, and hands every other call to answer.
type fake struct {
	calls  []string
	logins int
	answer func(w http.ResponseWriter, form url.Values)
	saved  int // the status of a PUT, if set
}

func start(t *testing.T, answer func(http.ResponseWriter, url.Values)) (*fake, *keycloak.Client) {
	t.Helper()
	f := &fake{answer: answer}
	server := httptest.NewServer(f)
	t.Cleanup(server.Close)
	return f, keycloak.New(server.URL, secret)
}

func (f *fake) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	raw, _ := io.ReadAll(r.Body)
	form := url.Values{}
	if r.Header.Get("Content-Type") == "application/x-www-form-urlencoded" {
		form, _ = url.ParseQuery(string(raw))
		if form.Get("client_id") != "users" || form.Get("client_secret") != secret {
			reply(w, http.StatusUnauthorized, `{"error":"invalid_client"}`)
			return
		}
		if form.Get("grant_type") == "client_credentials" && form.Get("scope") == "kc-admin-api" {
			f.logins++
			reply(w, http.StatusOK, `{"access_token":"admin","expires_in":900}`)
			return
		}
	} else if r.Header.Get("Authorization") != "Bearer admin" {
		reply(w, http.StatusUnauthorized, `{}`)
		return
	}
	f.calls = append(f.calls, r.Method+" "+r.URL.Path+" "+string(raw))
	if r.Method == http.MethodPut && f.saved != 0 {
		w.WriteHeader(f.saved)
		return
	}
	f.answer(w, form)
}

func reply(w http.ResponseWriter, status int, body string) {
	w.WriteHeader(status)
	_, _ = io.WriteString(w, body)
}

func always(status int, body string) func(http.ResponseWriter, url.Values) {
	return func(w http.ResponseWriter, _ url.Values) { reply(w, status, body) }
}

func TestCalls(t *testing.T) {
	const admin = "/admin/realms/personal-copilot/users"
	cases := []struct {
		name string
		run  func(*testing.T, *keycloak.Client) error
		want string
	}{
		{"change both", func(t *testing.T, c *keycloak.Client) error {
			return c.Change(t.Context(), "id-1", models.CredentialsChange{Email: new("b@x.com"), Password: new("new")})
		}, "PUT " + admin + `/id-1 {"credentials":[{"temporary":false,"type":"password","value":"new"}],"email":"b@x.com"}`},
		{"change the email only", func(t *testing.T, c *keycloak.Client) error {
			return c.Change(t.Context(), "id-1", models.CredentialsChange{Email: new("b@x.com")})
		}, "PUT " + admin + `/id-1 {"email":"b@x.com"}`},
		{"delete", func(t *testing.T, c *keycloak.Client) error { return c.Delete(t.Context(), "id-1") }, "DELETE " + admin + "/id-1 "},
		{"end every session", func(t *testing.T, c *keycloak.Client) error { return c.EndAllSessions(t.Context(), "id-1") }, "POST " + admin + "/id-1/logout "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			f, client := start(t, always(http.StatusNoContent, ""))
			if err := c.run(t, client); err != nil {
				t.Fatal(err)
			}
			if len(f.calls) != 1 || f.calls[0] != c.want {
				t.Errorf("calls = %q", f.calls)
			}
		})
	}
}

func TestCreate(t *testing.T) {
	f, client := start(t, func(w http.ResponseWriter, _ url.Values) {
		w.Header().Set("Location", "http://keycloak:8080/admin/realms/personal-copilot/users/id-1")
		w.WriteHeader(http.StatusCreated)
	})
	for range 2 {
		id, err := client.Create(t.Context(), "a@x.com", "password")
		if err != nil || id != "id-1" {
			t.Fatalf("id = %q, err = %v", id, err)
		}
	}
	if want := `"attributes":{"role":["user"]}`; !strings.Contains(f.calls[0], want) {
		t.Errorf("call = %s", f.calls[0])
	}
	if f.logins != 1 {
		t.Errorf("logged in %d times", f.logins)
	}
}

func TestSetRole(t *testing.T) {
	f, client := start(t, func(w http.ResponseWriter, _ url.Values) { reply(w, http.StatusOK, `{"id":"id-1","email":"a@x.com"}`) })
	f.saved = http.StatusNoContent
	if err := client.SetRole(t.Context(), "id-1", models.RoleAdmin); err != nil {
		t.Fatal(err)
	}
	const want = `PUT /admin/realms/personal-copilot/users/id-1 {"attributes":{"role":["admin"]},"email":"a@x.com"}`
	if len(f.calls) != 2 || f.calls[1] != want {
		t.Errorf("calls = %q", f.calls)
	}

	f, client = start(t, always(http.StatusNotFound, "{}"))
	if err := client.SetRole(t.Context(), "id-1", models.RoleAdmin); !errors.Is(err, application.ErrAccountNotFound) || len(f.calls) != 1 {
		t.Errorf("err = %v, calls = %q", err, f.calls)
	}
}

func TestTokens(t *testing.T) {
	_, client := start(t, func(w http.ResponseWriter, form url.Values) {
		reply(w, http.StatusOK, `{"access_token":"`+jwt+`","refresh_token":"next-`+form.Get("refresh_token")+`"}`)
	})
	id, tokens, err := client.Login(t.Context(), "a@x.com", "password")
	if err != nil || id != "id-1" || tokens.Access != jwt || tokens.Refresh != "next-" {
		t.Errorf("login = %q %v %v", id, tokens, err)
	}
	if tokens, err = client.Refresh(t.Context(), "old"); err != nil || tokens.Refresh != "next-old" {
		t.Errorf("refresh = %v %v", tokens, err)
	}
}

// errOther is any error but the application's own: a 500, which the app doesn't take for "log in again".
var errOther = errors.New("other")

func TestRefusals(t *testing.T) {
	create := func(t *testing.T, c *keycloak.Client) error {
		_, err := c.Create(t.Context(), "a@x.com", "password")
		return err
	}
	login := func(t *testing.T, c *keycloak.Client) error {
		_, _, err := c.Login(t.Context(), "a@x.com", "password")
		return err
	}
	refresh := func(t *testing.T, c *keycloak.Client) error { _, err := c.Refresh(t.Context(), "r"); return err }
	end := func(t *testing.T, c *keycloak.Client) error { return c.EndSession(t.Context(), "r") }
	remove := func(t *testing.T, c *keycloak.Client) error { return c.Delete(t.Context(), "id-1") }
	const badGrant, badField = `{"error":"invalid_grant"}`, `{"field":"email","errorMessage":"error-invalid-email","params":["email","a@x.com"]}`
	cases := []struct {
		name   string
		run    func(*testing.T, *keycloak.Client) error
		status int
		body   string
		want   error
	}{
		{"create: taken", create, 409, `{"errorMessage":"User exists with same email"}`, application.ErrEmailTaken},
		{"create: bad email", create, 400, badField, application.ErrEmailRefused},
		{"create: other 400", create, 400, `{"field":"role"}`, errOther},
		{"create: 500", create, 500, `{"error":"unknown_error"}`, errOther},
		{"login: wrong", login, 400, badGrant, application.ErrInvalidCredentials},
		{"login: 500", login, 500, `{}`, errOther},
		{"login: our own fault", login, 400, `{"error":"unauthorized_client"}`, errOther},
		{"login: not a token", login, 200, `<html>`, errOther},
		{"refresh: used", refresh, 400, badGrant, application.ErrInvalidRefreshToken},
		{"refresh: too long to read", refresh, 400, `{"error":"invalid_request"}`, application.ErrInvalidRefreshToken},
		{"refresh: 503", refresh, 503, `busy`, errOther},
		{"end: already ended", end, 400, badGrant, nil},
		{"end: 500", end, 500, ``, errOther},
		{"delete: already gone", remove, 404, `{}`, nil},
		{"delete: 500", remove, 500, ``, errOther},
	}
	known := []error{application.ErrInvalidCredentials, application.ErrInvalidRefreshToken, application.ErrEmailTaken, application.ErrEmailRefused, application.ErrAccountNotFound}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, client := start(t, always(c.status, c.body))
			err := c.run(t, client)
			if c.want != errOther { //nolint:errorlint // the case's marker, never wrapped
				if !errors.Is(err, c.want) {
					t.Errorf("err = %v", err)
				}
				return
			}
			if err == nil || strings.Contains(err.Error(), "a@x.com") {
				t.Errorf("err = %v", err)
			}
			for _, k := range known {
				if errors.Is(err, k) {
					t.Errorf("err = %v", err)
				}
			}
		})
	}
}

func TestARefusedAdminTokenIsRenewedOnce(t *testing.T) {
	refusals := 1
	f, client := start(t, func(w http.ResponseWriter, _ url.Values) {
		if refusals > 0 {
			refusals--
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	if err := client.Delete(t.Context(), "id-1"); err != nil || f.logins != 2 {
		t.Errorf("err = %v, logins = %d", err, f.logins)
	}
	refusals = 5
	if err := client.Delete(t.Context(), "id-1"); err == nil || f.logins != 3 {
		t.Errorf("err = %v, logins = %d", err, f.logins)
	}
}

func TestAWrongSecretIsOurFault(t *testing.T) {
	server := httptest.NewServer(&fake{})
	t.Cleanup(server.Close)
	_, _, err := keycloak.New(server.URL, "wrong").Login(t.Context(), "a@x.com", "password")
	if err == nil || errors.Is(err, application.ErrInvalidCredentials) || strings.Contains(err.Error(), "wrong") {
		t.Errorf("err = %v", err)
	}
}

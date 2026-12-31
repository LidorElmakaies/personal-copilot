// Package keycloak is the application's Identity: accounts, passwords and sessions, over Keycloak's token and admin APIs.
package keycloak

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"

	"go.opentelemetry.io/contrib/instrumentation/net/http/otelhttp"

	"personal-copilot/users/application"
	"personal-copilot/users/models"
)

// The realm and client of devops/keycloak/personal-copilot-realm.json.
const (
	realm    = "personal-copilot"
	clientID = "users"
)

// Client calls Keycloak as the client "users", which may manage users and nothing else.
type Client struct {
	http      *http.Client
	openid    string
	users     string
	secret    string
	mutex     sync.Mutex
	admin     string // our own token for the admin API
	adminEnds time.Time
}

// New returns a client for the Keycloak at address.
func New(address, secret string) *Client {
	return &Client{
		http:   &http.Client{Timeout: 10 * time.Second, Transport: otelhttp.NewTransport(http.DefaultTransport)},
		openid: address + "/realms/" + realm + "/protocol/openid-connect",
		users:  address + "/admin/realms/" + realm + "/users",
		secret: secret,
	}
}

// Create makes an account, with the role user, and returns its id.
func (c *Client) Create(ctx context.Context, email, password string) (models.UserID, error) {
	answer, err := c.manage(ctx, http.MethodPost, "", map[string]any{
		"email":       email,
		"enabled":     true,
		"attributes":  roleAttribute(models.RoleUser),
		"credentials": passwordCredential(password),
	})
	if err != nil {
		return "", err
	}
	if answer.status != http.StatusCreated {
		return "", refused(answer)
	}
	id := path.Base(answer.location)
	if answer.location == "" {
		return "", errors.New("keycloak didn't say the new account's id")
	}
	return models.UserID(id), nil
}

// SetRole changes an account's role and nothing else.
func (c *Client) SetRole(ctx context.Context, id models.UserID, role models.Role) error {
	route := "/" + url.PathEscape(string(id))
	found, err := c.manage(ctx, http.MethodGet, route, nil)
	if err != nil {
		return err
	}
	if found.status != http.StatusOK {
		return refused(found)
	}
	// Keycloak takes sent attributes as all there are, the email among them: without it, it would be cleared.
	var account struct {
		Email string `json:"email"`
	}
	if err := json.Unmarshal(found.body, &account); err != nil || account.Email == "" {
		return errors.New("keycloak's account has no email")
	}
	return c.expectDone(ctx, http.MethodPut, route, map[string]any{"email": account.Email, "attributes": roleAttribute(role)})
}

// Change saves an email and a password in one call: Keycloak keeps both or neither.
func (c *Client) Change(ctx context.Context, id models.UserID, change models.CredentialsChange) error {
	body := map[string]any{}
	if change.Email != nil {
		body["email"] = *change.Email
	}
	if change.Password != nil {
		body["credentials"] = passwordCredential(*change.Password)
	}
	return c.expectDone(ctx, http.MethodPut, "/"+url.PathEscape(string(id)), body)
}

// Delete removes an account and its sessions. One that's already gone is fine.
func (c *Client) Delete(ctx context.Context, id models.UserID) error {
	err := c.expectDone(ctx, http.MethodDelete, "/"+url.PathEscape(string(id)), nil)
	if errors.Is(err, application.ErrAccountNotFound) {
		return nil
	}
	return err
}

// EndAllSessions makes every refresh token of an account useless.
func (c *Client) EndAllSessions(ctx context.Context, id models.UserID) error {
	return c.expectDone(ctx, http.MethodPost, "/"+url.PathEscape(string(id))+"/logout", nil)
}

// Login checks a password and starts a session.
func (c *Client) Login(ctx context.Context, email, password string) (models.UserID, models.Tokens, error) {
	tokens, err := c.token(ctx, url.Values{"grant_type": {"password"}, "username": {email}, "password": {password}})
	if errors.Is(err, errRefusedGrant) {
		return "", models.Tokens{}, application.ErrInvalidCredentials
	}
	if err != nil {
		return "", models.Tokens{}, err
	}
	id, err := subject(tokens.Access)
	if err != nil {
		return "", models.Tokens{}, err
	}
	return id, models.Tokens{Access: tokens.Access, Refresh: tokens.Refresh}, nil
}

// Refresh trades a refresh token for a new pair.
func (c *Client) Refresh(ctx context.Context, refreshToken string) (models.Tokens, error) {
	tokens, err := c.token(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {refreshToken}})
	if errors.Is(err, errRefusedGrant) {
		return models.Tokens{}, application.ErrInvalidRefreshToken
	}
	if err != nil {
		return models.Tokens{}, err
	}
	return models.Tokens{Access: tokens.Access, Refresh: tokens.Refresh}, nil
}

// EndSession ends a refresh token's session. One that's no good is fine.
func (c *Client) EndSession(ctx context.Context, refreshToken string) error {
	answer, err := c.postForm(ctx, "/logout", url.Values{"refresh_token": {refreshToken}})
	if err != nil {
		return err
	}
	if answer.status == http.StatusNoContent || answer.refusedGrant() {
		return nil
	}
	return answer.unexpected()
}

func roleAttribute(role models.Role) map[string][]string {
	return map[string][]string{"role": {string(role)}}
}

func passwordCredential(password string) []map[string]any {
	return []map[string]any{{"type": "password", "value": password, "temporary": false}}
}

// subject reads whose token it is. It came straight from Keycloak, so there's nothing to verify.
func subject(accessToken string) (models.UserID, error) {
	parts := strings.Split(accessToken, ".")
	if len(parts) != 3 {
		return "", errors.New("keycloak's access token isn't a JWT")
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", errors.New("keycloak's access token isn't base64")
	}
	var claims struct {
		Subject string `json:"sub"`
	}
	if err := json.Unmarshal(payload, &claims); err != nil || claims.Subject == "" {
		return "", errors.New("keycloak's access token has no sub")
	}
	return models.UserID(claims.Subject), nil
}

var errRefusedGrant = errors.New("keycloak refused the password or token")

type tokenAnswer struct {
	Access    string `json:"access_token"`
	Refresh   string `json:"refresh_token"`
	ExpiresIn int    `json:"expires_in"`
}

func (c *Client) token(ctx context.Context, form url.Values) (tokenAnswer, error) {
	answer, err := c.postForm(ctx, "/token", form)
	if err != nil {
		return tokenAnswer{}, err
	}
	if answer.refusedGrant() {
		return tokenAnswer{}, errRefusedGrant
	}
	var tokens tokenAnswer
	if answer.status != http.StatusOK || json.Unmarshal(answer.body, &tokens) != nil || tokens.Access == "" {
		return tokenAnswer{}, answer.unexpected()
	}
	return tokens, nil
}

func (c *Client) postForm(ctx context.Context, route string, form url.Values) (answer, error) {
	form.Set("client_id", clientID)
	form.Set("client_secret", c.secret)
	return c.send(ctx, http.MethodPost, c.openid+route, "application/x-www-form-urlencoded", form.Encode(), "")
}

func (c *Client) expectDone(ctx context.Context, method, route string, body any) error {
	answer, err := c.manage(ctx, method, route, body)
	if err != nil {
		return err
	}
	if answer.status != http.StatusNoContent {
		return refused(answer)
	}
	return nil
}

// manage calls the admin API, once more with a new token if ours is refused: Keycloak may have restarted with new keys.
func (c *Client) manage(ctx context.Context, method, route string, body any) (answer, error) {
	content, contentType := "", ""
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return answer{}, fmt.Errorf("encode for keycloak: %w", err)
		}
		content, contentType = string(encoded), "application/json"
	}
	var last answer
	for _, renew := range []bool{false, true} {
		token, err := c.adminToken(ctx, renew)
		if err != nil {
			return answer{}, err
		}
		last, err = c.send(ctx, method, c.users+route, contentType, content, token)
		if err != nil || last.status != http.StatusUnauthorized {
			return last, err
		}
	}
	return last, nil
}

func (c *Client) adminToken(ctx context.Context, renew bool) (string, error) {
	c.mutex.Lock()
	defer c.mutex.Unlock()
	if !renew && time.Now().Before(c.adminEnds) {
		return c.admin, nil
	}
	// Without the scope, the admin API refuses the token.
	tokens, err := c.token(ctx, url.Values{"grant_type": {"client_credentials"}, "scope": {"kc-admin-api"}})
	if err != nil {
		return "", fmt.Errorf("log in to keycloak as %s: %w", clientID, err)
	}
	const margin = 30 * time.Second
	c.admin, c.adminEnds = tokens.Access, time.Now().Add(time.Duration(tokens.ExpiresIn)*time.Second-margin)
	return c.admin, nil
}

type answer struct {
	status   int
	location string
	body     []byte
}

func (c *Client) send(ctx context.Context, method, address, contentType, body, token string) (answer, error) {
	request, err := http.NewRequestWithContext(ctx, method, address, bytes.NewReader([]byte(body)))
	if err != nil {
		return answer{}, fmt.Errorf("keycloak request: %w", err)
	}
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	if token != "" {
		request.Header.Set("Authorization", "Bearer "+token)
	}
	response, err := c.http.Do(request)
	if err != nil {
		return answer{}, fmt.Errorf("call keycloak: %w", err)
	}
	defer func() { _ = response.Body.Close() }()
	content, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return answer{}, fmt.Errorf("read keycloak's answer: %w", err)
	}
	return answer{status: response.StatusCode, location: response.Header.Get("Location"), body: content}, nil
}

// problem has Keycloak's two error shapes: the token API's code, and the admin API's field.
func (a answer) problem() (code, field string) {
	var body struct {
		Error string `json:"error"`
		Field string `json:"field"`
	}
	_ = json.Unmarshal(a.body, &body) // not JSON: nothing to tell
	return body.Error, body.Field
}

// refusedGrant is a password or refresh token that's no good; invalid_request is one too long for Keycloak to read.
func (a answer) refusedGrant() bool {
	code, _ := a.problem()
	return a.status == http.StatusBadRequest && (code == "invalid_grant" || code == "invalid_request")
}

// unexpected never quotes the answer: it may hold an email.
func (a answer) unexpected() error {
	code, _ := a.problem()
	return fmt.Errorf("keycloak answered %d %s", a.status, code)
}

// refused turns the admin API's refusals into the application's errors.
func refused(a answer) error {
	_, field := a.problem()
	switch {
	case a.status == http.StatusConflict:
		return application.ErrEmailTaken
	case a.status == http.StatusNotFound:
		return application.ErrAccountNotFound
	case a.status == http.StatusBadRequest && (field == "email" || field == "username"):
		return application.ErrEmailRefused
	default:
		return a.unexpected()
	}
}

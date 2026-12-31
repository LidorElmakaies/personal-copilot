package keycloak

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"path"

	"personal-copilot/users/models"
)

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
	if errors.Is(err, models.ErrAccountNotFound) {
		return nil
	}
	return err
}

// EndAllSessions makes every refresh token of an account useless.
func (c *Client) EndAllSessions(ctx context.Context, id models.UserID) error {
	return c.expectDone(ctx, http.MethodPost, "/"+url.PathEscape(string(id))+"/logout", nil)
}

func roleAttribute(role models.Role) map[string][]string {
	return map[string][]string{"role": {string(role)}}
}

func passwordCredential(password string) []map[string]any {
	return []map[string]any{{"type": "password", "value": password, "temporary": false}}
}

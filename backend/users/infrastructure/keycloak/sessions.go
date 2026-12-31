package keycloak

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"personal-copilot/users/models"
)

// Login checks a password and starts a session.
func (c *Client) Login(ctx context.Context, email, password string) (models.UserID, models.Tokens, error) {
	tokens, err := c.token(ctx, url.Values{"grant_type": {"password"}, "username": {email}, "password": {password}})
	if errors.Is(err, errRefusedGrant) {
		return "", models.Tokens{}, models.ErrInvalidCredentials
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
		return models.Tokens{}, models.ErrInvalidRefreshToken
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

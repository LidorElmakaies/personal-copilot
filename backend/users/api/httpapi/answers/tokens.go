// Package answers is what the routes send back: the JSON of each, and what each error becomes.
package answers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/models"
)

// Tokens sends a pair, which nothing on the way may keep.
func Tokens(w http.ResponseWriter, status int, tokens models.Tokens) error {
	w.Header().Set("Cache-Control", "no-store")
	return httpx.WriteJSON(w, status, struct {
		Access  string `json:"access_token"`
		Refresh string `json:"refresh_token"`
	}{tokens.Access, tokens.Refresh})
}

// Package handlers has one handler for each route.
package handlers

import (
	"net/http"

	"personal-copilot/common/go/httpx"
)

// Ping answers GET /finance/ping. It proves the way here: Gateway, the login, and whose request it is.
func Ping(w http.ResponseWriter, r *http.Request) error {
	user, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	return httpx.WriteJSON(w, http.StatusOK, struct {
		OK     bool   `json:"ok"`
		UserID string `json:"userId"`
	}{true, user})
}

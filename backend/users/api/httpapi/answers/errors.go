package answers

import (
	"errors"
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/models"
)

// Errors turns the errors of models into what the client sees. The app finds its words by some of these texts.
func Errors(next httpx.Handler) httpx.Handler {
	return func(w http.ResponseWriter, r *http.Request) error {
		err := next(w, r)
		switch {
		case errors.Is(err, models.ErrInvalidCredentials):
			return httpx.NewProblem(http.StatusUnauthorized, "Invalid email or password")
		case errors.Is(err, models.ErrInvalidRefreshToken):
			return httpx.NewProblem(http.StatusUnauthorized, "Invalid or expired refresh token")
		case errors.Is(err, models.ErrEmailTaken):
			return httpx.NewProblem(http.StatusConflict, "Email is already registered")
		case errors.Is(err, models.ErrAccountNotFound):
			return httpx.NewProblem(http.StatusNotFound, "Account not found")
		case errors.Is(err, models.ErrEmailRefused):
			return httpx.Invalid([]string{"email must be an email address"})
		default:
			return err
		}
	}
}

// Package api is the users service's HTTP side: docs/specs/services.md says what each route answers.
package api

import (
	"errors"
	"net/http"
	"time"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/application"
	"personal-copilot/users/models"
)

// AddRoutes answers /auth/* and /users/me*.
func AddRoutes(mux *http.ServeMux, accounts *application.Accounts, profiles *application.Profiles) {
	h := handlers{accounts, profiles}
	routes := map[string]httpx.Handler{
		"POST /auth/register":    h.register,
		"POST /auth/login":       h.login,
		"POST /auth/refresh":     h.refresh,
		"POST /auth/logout":      h.logout,
		"POST /auth/account":     h.changeAccount,
		"DELETE /auth/account":   h.deleteAccount,
		"GET /users/me":          h.profile,
		"PATCH /users/me":        h.editProfile,
		"PUT /users/me/location": h.move,
	}
	for route, handler := range routes {
		mux.Handle(route, answered(handler))
	}
}

// answered turns the application's errors into what the client sees. The app finds its words by some of these texts.
func answered(next httpx.Handler) httpx.Handler {
	return func(w http.ResponseWriter, r *http.Request) error {
		err := next(w, r)
		switch {
		case errors.Is(err, application.ErrInvalidCredentials):
			return httpx.NewProblem(http.StatusUnauthorized, "Invalid email or password")
		case errors.Is(err, application.ErrInvalidRefreshToken):
			return httpx.NewProblem(http.StatusUnauthorized, "Invalid or expired refresh token")
		case errors.Is(err, application.ErrEmailTaken):
			return httpx.NewProblem(http.StatusConflict, "Email is already registered")
		case errors.Is(err, application.ErrAccountNotFound):
			return httpx.NewProblem(http.StatusNotFound, "Account not found")
		case errors.Is(err, application.ErrEmailRefused):
			return httpx.Invalid([]string{"email must be an email address"})
		default:
			return err
		}
	}
}

type handlers struct {
	accounts *application.Accounts
	profiles *application.Profiles
}

// body reads a request's body and checks its rules.
func body[T any, P interface {
	*T
	problems() []string
}](w http.ResponseWriter, r *http.Request) (T, error) {
	value, err := httpx.ReadJSON[T](w, r)
	if err != nil {
		return value, err
	}
	return value, invalidIfAny(P(&value).problems())
}

func sendTokens(w http.ResponseWriter, status int, tokens models.Tokens) error {
	w.Header().Set("Cache-Control", "no-store")
	return httpx.WriteJSON(w, status, struct {
		Access  string `json:"access_token"`
		Refresh string `json:"refresh_token"`
	}{tokens.Access, tokens.Refresh})
}

func (h handlers) register(w http.ResponseWriter, r *http.Request) error {
	in, err := body[registerBody](w, r)
	if err != nil {
		return err
	}
	tokens, err := h.accounts.Register(r.Context(), in.Email, in.Password,
		models.Details{FirstName: in.FirstName.Value, LastName: in.LastName.Value, Phone: in.Phone.Value})
	if err != nil {
		return err
	}
	return sendTokens(w, http.StatusCreated, tokens)
}

func (h handlers) login(w http.ResponseWriter, r *http.Request) error {
	in, err := body[loginBody](w, r)
	if err != nil {
		return err
	}
	tokens, err := h.accounts.Login(r.Context(), in.Email, *in.Password)
	if err != nil {
		return err
	}
	return sendTokens(w, http.StatusOK, tokens)
}

func (h handlers) refresh(w http.ResponseWriter, r *http.Request) error {
	in, err := body[refreshBody](w, r)
	if err != nil {
		return err
	}
	tokens, err := h.accounts.Refresh(r.Context(), *in.RefreshToken)
	if err != nil {
		return err
	}
	return sendTokens(w, http.StatusOK, tokens)
}

func (h handlers) logout(w http.ResponseWriter, r *http.Request) error {
	in, err := body[refreshBody](w, r)
	if err != nil {
		return err
	}
	if err := h.accounts.Logout(r.Context(), *in.RefreshToken); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h handlers) changeAccount(w http.ResponseWriter, r *http.Request) error {
	in, err := body[changeBody](w, r)
	if err != nil {
		return err
	}
	if in.NewEmail == nil && in.NewPassword == nil {
		return httpx.NewProblem(http.StatusBadRequest, "At least one of newEmail or newPassword is required")
	}
	tokens, err := h.accounts.Change(r.Context(), in.Email, *in.CurrentPassword,
		models.CredentialsChange{Email: in.NewEmail, Password: in.NewPassword})
	if err != nil {
		return err
	}
	return sendTokens(w, http.StatusOK, tokens)
}

func (h handlers) deleteAccount(w http.ResponseWriter, r *http.Request) error {
	in, err := body[deleteBody](w, r)
	if err != nil {
		return err
	}
	if err := h.accounts.Delete(r.Context(), in.Email, *in.CurrentPassword); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h handlers) profile(w http.ResponseWriter, r *http.Request) error {
	id, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	profile, err := h.profiles.Get(r.Context(), models.UserID(id))
	return sendProfile(w, profile, err)
}

func (h handlers) editProfile(w http.ResponseWriter, r *http.Request) error {
	id, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	in, err := body[detailsBody](w, r)
	if err != nil {
		return err
	}
	change := models.DetailsChange{FirstName: in.FirstName.Edit, LastName: in.LastName.Edit, Phone: in.Phone.Edit}
	if change.Empty() {
		return httpx.NewProblem(http.StatusBadRequest, "Nothing to update")
	}
	profile, err := h.profiles.Edit(r.Context(), models.UserID(id), change)
	return sendProfile(w, profile, err)
}

func (h handlers) move(w http.ResponseWriter, r *http.Request) error {
	id, err := httpx.UserID(r)
	if err != nil {
		return err
	}
	in, err := body[locationBody](w, r)
	if err != nil {
		return err
	}
	profile, err := h.profiles.Move(r.Context(), models.UserID(id), *in.Lat, *in.Lon)
	return sendProfile(w, profile, err)
}

type locationAnswer struct {
	Lat       float64   `json:"lat"`
	Lon       float64   `json:"lon"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func sendProfile(w http.ResponseWriter, profile models.Profile, err error) error {
	if err != nil {
		return err
	}
	var location *locationAnswer
	if at := profile.Location; at != nil {
		location = &locationAnswer{at.Lat, at.Lon, at.UpdatedAt.UTC().Truncate(time.Millisecond)}
	}
	return httpx.WriteJSON(w, http.StatusOK, struct {
		FirstName *string         `json:"firstName"`
		LastName  *string         `json:"lastName"`
		Phone     *string         `json:"phone"`
		Location  *locationAnswer `json:"location"`
	}{profile.FirstName, profile.LastName, profile.Phone, location})
}

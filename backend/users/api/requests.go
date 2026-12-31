package api

import (
	"encoding/json"
	"strings"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/models"
)

// optional is a detail that may be left out, or null to clear it.
type optional struct {
	models.Edit
	notText bool
}

func (o *optional) UnmarshalJSON(raw []byte) error {
	o.Set = true
	o.notText = json.Unmarshal(raw, &o.Value) != nil
	return nil
}

func (o *optional) trim() {
	if o.Value != nil {
		trimmed := strings.TrimSpace(*o.Value)
		o.Value = &trimmed
	}
}

type detailsBody struct {
	FirstName optional `json:"firstName"`
	LastName  optional `json:"lastName"`
	Phone     optional `json:"phone"`
}

// problems trims the names, then says what's wrong.
func (b *detailsBody) problems() []string {
	b.FirstName.trim()
	b.LastName.trim()
	var found []string
	check := func(field string, o optional, valid func(string) bool, rule string) {
		if o.notText || (o.Value != nil && !valid(*o.Value)) {
			found = append(found, field+rule)
		}
	}
	const nameRule = " must be 1 to 100 English or Hebrew letters, with single spaces"
	check("firstName", b.FirstName, models.ValidName, nameRule)
	check("lastName", b.LastName, models.ValidName, nameRule)
	check("phone", b.Phone, models.ValidPhone, " must be in international format, like +972501234567")
	return found
}

type registerBody struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	detailsBody
}

func (b *registerBody) problems() []string {
	found := append(emailProblem("email", b.Email), passwordProblem("password", b.Password)...)
	return append(found, b.detailsBody.problems()...)
}

type loginBody struct {
	Email    string  `json:"email"`
	Password *string `json:"password"`
}

func (b *loginBody) problems() []string {
	return append(emailProblem("email", b.Email), missing("password", b.Password)...)
}

type refreshBody struct {
	RefreshToken *string `json:"refresh_token"`
}

func (b *refreshBody) problems() []string { return missing("refresh_token", b.RefreshToken) }

type changeBody struct {
	Email           string  `json:"email"`
	CurrentPassword *string `json:"currentPassword"`
	NewEmail        *string `json:"newEmail"`
	NewPassword     *string `json:"newPassword"`
}

func (b *changeBody) problems() []string {
	found := append(emailProblem("email", b.Email), missing("currentPassword", b.CurrentPassword)...)
	if b.NewEmail != nil {
		found = append(found, emailProblem("newEmail", *b.NewEmail)...)
	}
	if b.NewPassword != nil {
		found = append(found, passwordProblem("newPassword", *b.NewPassword)...)
	}
	return found
}

type deleteBody struct {
	Email           string  `json:"email"`
	CurrentPassword *string `json:"currentPassword"`
}

func (b *deleteBody) problems() []string {
	return append(emailProblem("email", b.Email), missing("currentPassword", b.CurrentPassword)...)
}

type locationBody struct {
	Lat *float64 `json:"lat"`
	Lon *float64 `json:"lon"`
}

func (b *locationBody) problems() []string {
	if b.Lat == nil || b.Lon == nil || !models.ValidPlace(*b.Lat, *b.Lon) {
		return []string{"lat must be a number from -90 to 90, and lon from -180 to 180"}
	}
	return nil
}

func emailProblem(field, value string) []string {
	if models.ValidEmail(value) {
		return nil
	}
	return []string{field + " must be an email address"}
}

func passwordProblem(field, value string) []string {
	if models.ValidPassword(value) {
		return nil
	}
	return []string{field + " must be at least 8 characters"}
}

func missing(field string, value *string) []string {
	if value != nil {
		return nil
	}
	return []string{field + " is required"}
}

func invalidIfAny(problems []string) error {
	if len(problems) == 0 {
		return nil
	}
	return httpx.Invalid(problems)
}

package requests

import (
	"encoding/json"
	"strings"

	"personal-copilot/users/models"
)

// Details is a profile's details, as register and edit take them.
type Details struct {
	FirstName Optional `json:"firstName"`
	LastName  Optional `json:"lastName"`
	Phone     Optional `json:"phone"`
}

// Problems trims the names, then says what's wrong.
func (b *Details) Problems() []string {
	b.FirstName.trim()
	b.LastName.trim()
	var found []string
	check := func(field string, o Optional, valid func(string) bool, rule string) {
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

// Optional is a detail that may be left out, or null to clear it.
type Optional struct {
	models.Edit
	notText bool
}

func (o *Optional) UnmarshalJSON(raw []byte) error {
	o.Set = true
	o.notText = json.Unmarshal(raw, &o.Value) != nil
	return nil
}

func (o *Optional) trim() {
	if o.Value != nil {
		trimmed := strings.TrimSpace(*o.Value)
		o.Value = &trimmed
	}
}

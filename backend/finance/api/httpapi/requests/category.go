package requests

import (
	"net/http"
	"strings"

	"personal-copilot/finance/models"
)

// NewCategory is a category to add.
type NewCategory struct {
	Name string `json:"name"`
	Icon string `json:"icon"`
}

// EditCategory has the parts to change.
type EditCategory struct {
	Name     Field[string] `json:"name"`
	Icon     Field[string] `json:"icon"`
	Archived Field[bool]   `json:"archived"`
}

// Change is the edit.
func (b EditCategory) Change() models.CategoryChange {
	return models.CategoryChange{Name: b.Name.orZero(), Icon: b.Icon.orZero(), Archived: b.Archived.Value}
}

// Language is the app's, from Accept-Language: Hebrew when it comes first, else English.
func Language(r *http.Request) models.Language {
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(r.Header.Get("Accept-Language"))), string(models.Hebrew)) {
		return models.Hebrew
	}
	return models.English
}

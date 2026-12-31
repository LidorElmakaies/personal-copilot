package models

import (
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

// CategoryID is a category's id.
type CategoryID string

// CategoryKind says what a category's entries do.
type CategoryKind string

// The kinds. Every category is an expense's today.
const (
	KindExpense CategoryKind = "expense"
	KindIncome  CategoryKind = "income"
)

// Category is one of the user's own.
type Category struct {
	ID         CategoryID
	Name       string
	Icon       string // one of the app's
	Kind       CategoryKind
	SortOrder  int
	ArchivedAt *time.Time // not offered for new entries since then; nil is active
}

// CategoryLook is what the user chooses of a category.
type CategoryLook struct{ Name, Icon string }

// CategoryChange has the parts to change; nil stays as it is.
type CategoryChange struct {
	Name     *string
	Icon     *string
	Archived *bool
}

const maxCategoryName = 30

var (
	// The app's own rule, in frontend/src/shared/utils/validation.js.
	namePattern = regexp.MustCompile(`^[A-Za-zא-ת]+(?: [A-Za-zא-ת]+)*$`)
	iconPattern = regexp.MustCompile(`^[a-z0-9-]{1,50}$`)
)

// Cleaned trims the name.
func (l CategoryLook) Cleaned() CategoryLook {
	l.Name = strings.TrimSpace(l.Name)
	return l
}

// Check wants a name in English or Hebrew letters with single spaces, and an icon.
func (l CategoryLook) Check() error {
	return CategoryChange{Name: &l.Name, Icon: &l.Icon}.Check()
}

// Cleaned trims the name.
func (c CategoryChange) Cleaned() CategoryChange {
	if c.Name != nil {
		trimmed := strings.TrimSpace(*c.Name)
		c.Name = &trimmed
	}
	return c
}

// Check is CategoryLook's, for the parts that change.
func (c CategoryChange) Check() error {
	var broken []error
	if c.Name != nil && (utf8.RuneCountInString(*c.Name) > maxCategoryName || !namePattern.MatchString(*c.Name)) {
		broken = append(broken, ErrCategoryName)
	}
	if c.Icon != nil && !iconPattern.MatchString(*c.Icon) {
		broken = append(broken, ErrIcon)
	}
	return errors.Join(broken...)
}

// Language is the app's, for what the service writes for a new user.
type Language string

// The app's languages.
const (
	English Language = "en"
	Hebrew  Language = "he"
)

// FirstCategories is what a new user starts with, in order. They're the user's from then on: to rename, add to or archive.
func FirstCategories(language Language) []CategoryLook {
	all := []struct{ english, hebrew, icon string }{
		{"Housing", "דיור", "home-outline"},
		{"Groceries", "סופר", "cart-outline"},
		{"Eating out", "אוכל בחוץ", "restaurant-outline"},
		{"Transport", "תחבורה", "car-outline"},
		{"Bills", "חשבונות", "receipt-outline"},
		{"Subscriptions", "מנויים", "repeat-outline"},
		{"Shopping", "קניות", "bag-handle-outline"},
		{"Gifts", "מתנות", "gift-outline"},
		{"Health", "בריאות", "medkit-outline"},
		{"Other", "אחר", "ellipsis-horizontal"},
	}
	first := make([]CategoryLook, len(all))
	for i, category := range all {
		first[i] = CategoryLook{Name: category.english, Icon: category.icon}
		if language == Hebrew {
			first[i].Name = category.hebrew
		}
	}
	return first
}

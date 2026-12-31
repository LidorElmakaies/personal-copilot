package models

import (
	"errors"
	"strings"
	"testing"
	"time"
)

func TestDays(t *testing.T) {
	// Israel is 2 hours ahead in winter, 3 in summer.
	for at, want := range map[string]Day{
		"2026-12-31T21:59:59Z": "2026-12-31", "2026-12-31T22:00:00Z": "2027-01-01",
		"2027-07-01T20:59:59Z": "2027-07-01", "2027-07-01T21:00:00Z": "2027-07-02",
	} {
		moment, err := time.Parse(time.RFC3339, at)
		if got := DayOf(moment); err != nil || got != want {
			t.Errorf("%s is %s, %v", at, got, err)
		}
	}
	for day, want := range map[Day]bool{
		"2028-02-29": true, "2027-02-29": false, "2027-2-1": false, "": false, "0000-01-01": false, "2027-01-01T00:00:00Z": false,
	} {
		if day.Valid() != want {
			t.Errorf("day %q: %v", day, !want)
		}
	}
	for month, want := range map[Month]bool{"2027-01": true, "2027-13": false, "2027-01-01": false, "": false} {
		if month.Valid() != want {
			t.Errorf("month %q: %v", month, !want)
		}
	}
}

const today = Day("2027-01-10")

func groceries() EntryFields {
	return EntryFields{
		OccurredOn: today, Amount: 4590, Direction: Expense, Category: "food",
		PaidWith: PaidByCard, Card: new(Last4("4821")), Description: "חלב ו-2 rolls",
	}
}

func TestEntryRules(t *testing.T) {
	type fields = EntryFields
	cases := map[string]struct {
		change func(*fields)
		want   []error
	}{
		"fine":                       {func(*fields) {}, nil},
		"no description":             {func(f *fields) { f.Description = "" }, nil},
		"the most":                   {func(f *fields) { f.Amount = MaxAgorot }, nil},
		"too much":                   {func(f *fields) { f.Amount = MaxAgorot + 1 }, []error{ErrAmount}},
		"nothing":                    {func(f *fields) { f.Amount = 0 }, []error{ErrAmount}},
		"below zero":                 {func(f *fields) { f.Amount = -1 }, []error{ErrAmount}},
		"tomorrow":                   {func(f *fields) { f.OccurredOn = "2027-01-11" }, []error{ErrDay}},
		"no such day":                {func(f *fields) { f.OccurredOn = "2026-02-30" }, []error{ErrDay}},
		"a card without digits":      {func(f *fields) { f.Card = nil }, []error{ErrEntryCard}},
		"a card with 3":              {func(f *fields) { f.Card = new(Last4("482")) }, []error{ErrEntryCard}},
		"cash with digits":           {func(f *fields) { f.PaidWith = PaidByCash }, []error{ErrEntryCard}},
		"cash":                       {func(f *fields) { f.PaidWith, f.Card = PaidByCash, nil }, nil},
		"by cheque, sideways":        {func(f *fields) { f.PaidWith, f.Card, f.Direction = "cheque", nil, "loan" }, []error{ErrDirection, ErrPaidWith}},
		"a line break":               {func(f *fields) { f.Description = "a\nb" }, []error{ErrDescription}},
		"two spaces":                 {func(f *fields) { f.Description = "a  b" }, []error{ErrDescription}},
		"100 letters":                {func(f *fields) { f.Description = strings.Repeat("א", 100) }, nil},
		"101 letters":                {func(f *fields) { f.Description = strings.Repeat("א", 101) }, []error{ErrDescription}},
		"spaces around are no error": {func(f *fields) { f.Description = " a " }, nil},
	}
	all := []error{ErrAmount, ErrDay, ErrEntryCard, ErrDirection, ErrPaidWith, ErrDescription}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			f := groceries()
			c.change(&f)
			err := f.Cleaned().Check(today)
			for _, rule := range all {
				want := false
				for _, w := range c.want {
					want = want || errors.Is(w, rule)
				}
				if errors.Is(err, rule) != want {
					t.Errorf("%q: %v", rule, err)
				}
			}
		})
	}
}

func TestOwnCardAndCategory(t *testing.T) {
	cards := []Card{{Last4: "4821"}, {Last4: "1177"}}
	categories := []Category{{ID: "food"}, {ID: "old", ArchivedAt: new(time.Now())}}
	with := func(card Last4, category CategoryID) EntryFields {
		f := groceries()
		f.Card, f.Category = &card, category
		return f
	}
	removed := with("9999", "food")
	cases := map[string]struct {
		fields EntryFields
		was    *EntryFields
		want   error
	}{
		"mine":                               {with("1177", "food"), nil, nil},
		"not my card":                        {with("9999", "food"), nil, ErrNotYourCard},
		"not my category":                    {with("4821", "theirs"), nil, ErrNotYourCategory},
		"new in an archived one":             {with("4821", "old"), nil, ErrCategoryArchived},
		"an edit may stay in an archived":    {with("4821", "old"), new(with("4821", "old")), nil},
		"an edit may keep a removed card":    {with("9999", "food"), &removed, nil},
		"an edit can't choose a removed one": {with("9999", "food"), new(with("4821", "food")), ErrNotYourCard},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			if err := c.fields.CheckOwn(c.was, cards, categories); !errors.Is(err, c.want) {
				t.Errorf("%v", err)
			}
		})
	}
}

func TestCategoryRules(t *testing.T) {
	for name, want := range map[string]bool{
		"Eating out": true, "אוכל בחוץ": true, " Pets ": true, strings.Repeat("a", 30): true,
		"": false, " ": false, "R2D2": false, "a  b": false, strings.Repeat("a", 31): false,
	} {
		err := CategoryLook{Name: name, Icon: "paw-outline"}.Cleaned().Check()
		if (err == nil) != want || (err != nil && !errors.Is(err, ErrCategoryName)) {
			t.Errorf("%q: %v", name, err)
		}
	}
	if err := (CategoryLook{Name: "Pets"}).Check(); !errors.Is(err, ErrIcon) {
		t.Errorf("no icon: %v", err)
	}
	if err := (CategoryChange{}).Check(); err != nil {
		t.Errorf("no change: %v", err)
	}
	for _, language := range []Language{English, Hebrew} {
		names := map[string]bool{}
		for _, look := range FirstCategories(language) {
			names[look.Name] = true
			if err := look.Check(); err != nil {
				t.Errorf("%s: %v", look.Name, err)
			}
		}
		if len(names) != 10 {
			t.Errorf("%s: %d names", language, len(names))
		}
	}
}

// Package storetest is the tests every store of finance must pass, whatever technology is behind it.
package storetest

import (
	"errors"
	"reflect"
	"slices"
	"sync"
	"testing"

	"personal-copilot/finance/infrastructure"
	"personal-copilot/finance/models"
)

// The users that a store under test must know, and an id that nothing has.
const (
	One    = models.UserID("11111111-1111-4111-8111-111111111111")
	Two    = models.UserID("22222222-2222-4222-8222-222222222222")
	Nobody = models.UserID("33333333-3333-4333-8333-333333333333")
	noID   = "44444444-4444-4444-8444-444444444444"
)

// Stores are the three, over the same data.
type Stores struct {
	Cards      infrastructure.CardStore
	Categories infrastructure.CategoryStore
	Entries    infrastructure.EntryStore
}

// Run gives each test empty stores.
func Run(t *testing.T, empty func(*testing.T) Stores) {
	for name, test := range map[string]func(*testing.T, Stores){
		"cards":                   cards,
		"cards by last use":       cardsByLastUse,
		"categories":              categories,
		"first categories":        firstCategories,
		"entries":                 entries,
		"an entry sent twice":     sentTwice,
		"two edits at once":       twoEdits,
		"another user's":          anotherUsers,
		"a deleted account's app": deletedAccount,
	} {
		t.Run(name, func(t *testing.T) { test(t, empty(t)) })
	}
}

func must[T any](value T, err error) func(*testing.T) T {
	return func(t *testing.T) T {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return value
	}
}

func wantErr(t *testing.T, step string, err, want error) {
	t.Helper()
	if !errors.Is(err, want) {
		t.Errorf("%s: %v, not %v", step, err, want)
	}
}

func cards(t *testing.T, s Stores) {
	ctx := t.Context()
	if list := must(s.Cards.List(ctx, One))(t); len(list) != 0 {
		t.Errorf("to start = %+v", list)
	}
	card := must(s.Cards.Create(ctx, One, "4821", 10))(t)
	if card.ID == "" || card.Last4 != "4821" || card.BillingDay != 10 || card.Issuer != nil || card.CreatedAt.IsZero() {
		t.Errorf("created = %+v", card)
	}
	_, err := s.Cards.Create(ctx, One, "4821", 10)
	wantErr(t, "again", err, models.ErrCardExists)
	must(s.Cards.Create(ctx, Two, "4821", 10))(t) // someone else's may have the same digits

	card.BillingDay = 31
	if got := must(s.Cards.SetBillingDay(ctx, One, card.ID, 31))(t); !reflect.DeepEqual(got, card) {
		t.Errorf("billing day = %+v", got)
	}
	if list := must(s.Cards.List(ctx, One))(t); !reflect.DeepEqual(list, []models.Card{card}) {
		t.Errorf("list = %+v", list)
	}
	if err := s.Cards.Delete(ctx, One, card.ID); err != nil {
		t.Error(err)
	}
	wantErr(t, "deleted twice", s.Cards.Delete(ctx, One, card.ID), models.ErrCardNotFound)
	must(s.Cards.Create(ctx, One, "4821", 10))(t) // it can come back
}

func cardsByLastUse(t *testing.T, s Stores) {
	ctx := t.Context()
	for _, last4 := range []models.Last4{"1111", "2222", "3333"} {
		must(s.Cards.Create(ctx, One, last4, 10))(t)
	}
	other := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Other", Icon: "x"}))(t)
	add := func(client models.ClientID, day models.Day, card models.Last4) models.Entry {
		return must(s.Entries.Create(ctx, One, client, models.EntryFields{
			OccurredOn: day, Amount: 1, Direction: models.Expense, Category: other.ID, PaidWith: models.PaidByCard, Card: &card,
		}))(t)
	}
	order := func(step string, want ...models.Last4) {
		t.Helper()
		var got []models.Last4
		for _, card := range must(s.Cards.List(ctx, One))(t) {
			got = append(got, card.Last4)
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s: %v", step, got)
		}
	}
	order("never used", "1111", "2222", "3333")
	add("a", "2027-01-05", "2222")
	last := add("b", "2027-01-01", "3333") // an earlier day, but added later
	order("used", "3333", "2222", "1111")
	if err := s.Entries.Delete(ctx, One, last.ID); err != nil {
		t.Fatal(err)
	}
	order("its entry deleted", "2222", "1111", "3333")
}

func categories(t *testing.T, s Stores) {
	ctx := t.Context()
	food := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Food", Icon: "cart-outline"}))(t)
	want := models.Category{ID: food.ID, Name: "Food", Icon: "cart-outline", Kind: models.KindExpense, SortOrder: 1}
	if food.ID == "" || !reflect.DeepEqual(food, want) {
		t.Errorf("created = %+v", food)
	}
	pets := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "חיות", Icon: "paw-outline"}))(t)
	_, err := s.Categories.Create(ctx, One, models.CategoryLook{Name: "fOOD", Icon: "x"})
	wantErr(t, "a taken name", err, models.ErrCategoryNameTaken)
	_, err = s.Categories.Edit(ctx, One, pets.ID, models.CategoryChange{Name: new("FOOD")})
	wantErr(t, "renamed to a taken name", err, models.ErrCategoryNameTaken)

	// Archived, its name is free, until it's back.
	archived := must(s.Categories.Edit(ctx, One, food.ID, models.CategoryChange{Archived: new(true)}))(t)
	if archived.ArchivedAt == nil {
		t.Error("not archived")
	}
	if again := must(s.Categories.Edit(ctx, One, food.ID, models.CategoryChange{Archived: new(true)}))(t); !reflect.DeepEqual(again, archived) {
		t.Errorf("archived twice = %+v", again)
	}
	second := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Food", Icon: "x"}))(t)
	_, err = s.Categories.Edit(ctx, One, food.ID, models.CategoryChange{Archived: new(false)})
	wantErr(t, "restored to a taken name", err, models.ErrCategoryNameTaken)
	must(s.Categories.Edit(ctx, One, second.ID, models.CategoryChange{Name: new("Snacks")}))(t)
	want.Icon = "cafe-outline"
	if got := must(s.Categories.Edit(ctx, One, food.ID, models.CategoryChange{Icon: new("cafe-outline"), Archived: new(false)}))(t); !reflect.DeepEqual(got, want) {
		t.Errorf("restored = %+v", got)
	}

	var names []string
	for _, category := range must(s.Categories.List(ctx, One))(t) {
		names = append(names, category.Name)
	}
	if !slices.Equal(names, []string{"Food", "חיות", "Snacks"}) {
		t.Errorf("list = %v", names)
	}
}

func firstCategories(t *testing.T, s Stores) {
	ctx := t.Context()
	// The app asks for its categories more than once as it starts, and two phones may not have the same language.
	english, hebrew := models.FirstCategories(models.English), models.FirstCategories(models.Hebrew)
	var asks sync.WaitGroup
	for i := range 6 {
		first := english
		if i%2 == 1 {
			first = hebrew
		}
		asks.Go(func() {
			if err := s.Categories.CreateFirst(ctx, One, first); err != nil {
				t.Error(err)
			}
		})
	}
	asks.Wait()
	list := must(s.Categories.List(ctx, One))(t)
	var got []models.CategoryLook
	for i, category := range list {
		got = append(got, models.CategoryLook{Name: category.Name, Icon: category.Icon})
		if category.SortOrder != i+1 {
			t.Errorf("%s is number %d", category.Name, category.SortOrder)
		}
	}
	if !slices.Equal(got, english) && !slices.Equal(got, hebrew) {
		t.Errorf("first = %+v", got)
	}
}

func cash(category models.CategoryID, day models.Day, amount models.Agorot) models.EntryFields {
	return models.EntryFields{
		OccurredOn: day, Amount: amount, Direction: models.Expense, Category: category, PaidWith: models.PaidByCash, Description: "לחם 2",
	}
}

func entries(t *testing.T, s Stores) {
	ctx := t.Context()
	category := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Other", Icon: "x"}))(t).ID
	add := func(client models.ClientID, day models.Day) models.Entry {
		return must(s.Entries.Create(ctx, One, client, cash(category, day, models.MaxAgorot)))(t)
	}
	month := func(m models.Month) (ids []models.ClientID) {
		t.Helper()
		for _, entry := range must(s.Entries.Month(ctx, One, m))(t) {
			ids = append(ids, entry.ClientID)
		}
		return ids
	}
	add("before", "2027-01-31")
	first := add("first", "2027-02-01")
	add("last", "2027-02-28")
	add("last too", "2027-02-28")
	add("after", "2027-03-01")

	want := models.Entry{
		ID: first.ID, ClientID: "first", EntryFields: cash(category, "2027-02-01", models.MaxAgorot),
		Source: models.SourceManual, CreatedAt: first.CreatedAt, UpdatedAt: first.CreatedAt,
	}
	if first.ID == "" || first.CreatedAt.IsZero() || !reflect.DeepEqual(first, want) {
		t.Errorf("created = %+v", first)
	}
	if got := month("2027-02"); !slices.Equal(got, []models.ClientID{"last too", "last", "first"}) {
		t.Errorf("February = %v", got)
	}

	want.EntryFields = models.EntryFields{
		OccurredOn: "2027-03-02", Amount: 1, Direction: models.Refund, Category: category, PaidWith: models.PaidByCard, Card: new(models.Last4("4821")),
	}
	got := must(s.Entries.Edit(ctx, One, first.ID, func(was models.EntryFields) (models.EntryFields, error) {
		if !reflect.DeepEqual(was, first.EntryFields) {
			t.Errorf("was = %+v", was)
		}
		return want.EntryFields, nil
	}))(t)
	if !got.UpdatedAt.After(first.UpdatedAt) {
		t.Error("not dated")
	}
	want.UpdatedAt = got.UpdatedAt
	if !reflect.DeepEqual(got, want) {
		t.Errorf("edited = %+v", got)
	}
	if got := month("2027-03"); !slices.Equal(got, []models.ClientID{"first", "after"}) {
		t.Errorf("March = %v", got)
	}

	errStop := errors.New("stop")
	_, err := s.Entries.Edit(ctx, One, first.ID, func(f models.EntryFields) (models.EntryFields, error) { return f, errStop })
	wantErr(t, "refused edit", err, errStop)

	if err := s.Entries.Delete(ctx, One, first.ID); err != nil {
		t.Fatal(err)
	}
	if got := month("2027-03"); !slices.Equal(got, []models.ClientID{"after"}) {
		t.Errorf("after a delete = %v", got)
	}
	wantErr(t, "deleted twice", s.Entries.Delete(ctx, One, first.ID), models.ErrEntryNotFound)
	_, err = s.Entries.Edit(ctx, One, first.ID, func(f models.EntryFields) (models.EntryFields, error) { return f, nil })
	wantErr(t, "edit a deleted one", err, models.ErrEntryNotFound)
}

func sentTwice(t *testing.T, s Stores) {
	ctx := t.Context()
	category := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Other", Icon: "x"}))(t).ID
	if _, found, err := s.Entries.Sent(ctx, One, "a"); found || err != nil {
		t.Errorf("before: %v, %v", found, err)
	}
	made := make([]models.Entry, 5)
	var sends sync.WaitGroup
	for i := range made {
		sends.Go(func() {
			var err error
			if made[i], err = s.Entries.Create(ctx, One, "a", cash(category, "2027-01-01", 100)); err != nil {
				t.Error(err)
			}
		})
	}
	sends.Wait()
	for _, entry := range made {
		if entry.ID != made[0].ID {
			t.Errorf("two entries: %s, %s", entry.ID, made[0].ID)
		}
	}
	if list := must(s.Entries.Month(ctx, One, "2027-01"))(t); len(list) != 1 {
		t.Errorf("%d entries", len(list))
	}
	// Deleted, then sent again by a phone that missed the first answer: it stays deleted.
	if err := s.Entries.Delete(ctx, One, made[0].ID); err != nil {
		t.Fatal(err)
	}
	if again := must(s.Entries.Create(ctx, One, "a", cash(category, "2027-01-01", 100)))(t); again.ID != made[0].ID {
		t.Error("a deleted one was made again")
	}
	if list := must(s.Entries.Month(ctx, One, "2027-01"))(t); len(list) != 0 {
		t.Error("a deleted one came back")
	}
}

func twoEdits(t *testing.T, s Stores) {
	ctx := t.Context()
	category := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Other", Icon: "x"}))(t).ID
	entry := must(s.Entries.Create(ctx, One, "a", cash(category, "2027-01-01", 100)))(t)
	const edits = 10
	var all sync.WaitGroup
	for range edits {
		all.Go(func() {
			_, err := s.Entries.Edit(ctx, One, entry.ID, func(f models.EntryFields) (models.EntryFields, error) {
				f.Amount++
				return f, nil
			})
			if err != nil {
				t.Error(err)
			}
		})
	}
	all.Wait()
	if got := must(s.Entries.Month(ctx, One, "2027-01"))(t)[0].Amount; got != 100+edits {
		t.Errorf("an edit was lost: %d", got)
	}
}

func anotherUsers(t *testing.T, s Stores) {
	ctx := t.Context()
	card := must(s.Cards.Create(ctx, One, "4821", 10))(t)
	category := must(s.Categories.Create(ctx, One, models.CategoryLook{Name: "Other", Icon: "x"}))(t)
	entry := must(s.Entries.Create(ctx, One, "a", cash(category.ID, "2027-01-01", 100)))(t)

	keep := func(f models.EntryFields) (models.EntryFields, error) { return f, nil }
	for _, user := range []models.UserID{Two, Nobody} {
		if len(must(s.Cards.List(ctx, user))(t))+len(must(s.Categories.List(ctx, user))(t))+len(must(s.Entries.Month(ctx, user, "2027-01"))(t)) != 0 {
			t.Error("sees another's")
		}
		if _, found, err := s.Entries.Sent(ctx, user, "a"); found || err != nil {
			t.Errorf("sent: %v, %v", found, err)
		}
		_, err := s.Cards.SetBillingDay(ctx, user, card.ID, 1)
		wantErr(t, "card", err, models.ErrCardNotFound)
		wantErr(t, "delete card", s.Cards.Delete(ctx, user, card.ID), models.ErrCardNotFound)
		_, err = s.Categories.Edit(ctx, user, category.ID, models.CategoryChange{Icon: new("y")})
		wantErr(t, "category", err, models.ErrCategoryNotFound)
		_, err = s.Entries.Edit(ctx, user, entry.ID, keep)
		wantErr(t, "entry", err, models.ErrEntryNotFound)
		wantErr(t, "delete entry", s.Entries.Delete(ctx, user, entry.ID), models.ErrEntryNotFound)
	}
	if _, err := s.Entries.Create(ctx, Two, "b", cash(category.ID, "2027-01-01", 100)); err == nil {
		t.Error("an entry in another's category")
	}
	// Two people's phones may make the same client id.
	mine := must(s.Categories.Create(ctx, Two, models.CategoryLook{Name: "Other", Icon: "x"}))(t)
	if other := must(s.Entries.Create(ctx, Two, "a", cash(mine.ID, "2027-01-01", 5)))(t); other.ID == entry.ID {
		t.Error("another's entry was returned")
	}
	_, err := s.Entries.Edit(ctx, One, noID, keep)
	wantErr(t, "no such entry", err, models.ErrEntryNotFound)
}

func deletedAccount(t *testing.T, s Stores) {
	ctx := t.Context()
	_, err := s.Cards.Create(ctx, Nobody, "4821", 10)
	wantErr(t, "card", err, models.ErrAccountNotFound)
	_, err = s.Categories.Create(ctx, Nobody, models.CategoryLook{Name: "Other", Icon: "x"})
	wantErr(t, "category", err, models.ErrAccountNotFound)
	wantErr(t, "first categories", s.Categories.CreateFirst(ctx, Nobody, models.FirstCategories(models.English)), models.ErrAccountNotFound)
}

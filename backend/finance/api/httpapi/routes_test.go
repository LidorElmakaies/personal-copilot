package httpapi_test

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/common/go/di"
	"personal-copilot/finance/api/httpapi"
	"personal-copilot/finance/application/factory"
	"personal-copilot/finance/infrastructure"
	"personal-copilot/finance/models"
)

const (
	cardID     = "11111111-1111-4111-8111-111111111111"
	oldID      = "22222222-2222-4222-8222-222222222222"
	categoryID = "33333333-3333-4333-8333-333333333333"
	entryID    = "44444444-4444-4444-8444-444444444444"
	otherID    = "55555555-5555-4555-8555-555555555555"
)

var (
	then  = time.Date(2027, 1, 1, 10, 0, 0, 123456789, time.FixedZone("", 2*60*60))
	card  = models.Card{ID: cardID, Last4: "4821", Issuer: new("MAX"), BillingDay: 10, CreatedAt: then}
	food  = models.Category{ID: categoryID, Name: "Food", Icon: "cart-outline", Kind: models.KindExpense, SortOrder: 1}
	old   = models.Category{ID: oldID, Name: "Old", Icon: "x", Kind: models.KindExpense, SortOrder: 2, ArchivedAt: &then}
	bread = models.Entry{
		ID: entryID, ClientID: "sent", Source: models.SourceManual, CreatedAt: then, UpdatedAt: then,
		OccurredOn: "2027-01-01", Amount: 1250, Direction: models.Expense, Category: categoryID,
		PaidWith: models.PaidByCard, Card: new(models.Last4("4821")), Description: "Bread",
	}
)

// The user "me" has a card, two categories and an entry; "new" has nothing.
type cards struct{ infrastructure.CardStore }

func (cards) List(_ context.Context, user models.UserID) ([]models.Card, error) {
	if user != "me" {
		return nil, nil
	}
	return []models.Card{card}, nil
}

func (cards) Create(_ context.Context, _ models.UserID, last4 models.Last4, day int) (models.Card, error) {
	if last4 == "4821" {
		return models.Card{}, models.ErrCardExists
	}
	return models.Card{ID: otherID, Last4: last4, BillingDay: day, CreatedAt: then}, nil
}

func (cards) SetBillingDay(_ context.Context, user models.UserID, id models.CardID, day int) (models.Card, error) {
	if user != "me" || id != cardID {
		return models.Card{}, models.ErrCardNotFound
	}
	changed := card
	changed.BillingDay = day
	return changed, nil
}

func (cards) Delete(_ context.Context, user models.UserID, id models.CardID) error {
	if user != "me" || id != cardID {
		return models.ErrCardNotFound
	}
	return nil
}

type categories struct{ first []models.CategoryLook }

func (c *categories) List(_ context.Context, user models.UserID) ([]models.Category, error) {
	if user == "me" {
		return []models.Category{food, old}, nil
	}
	var made []models.Category
	for i, look := range c.first {
		made = append(made, models.Category{ID: otherID, Name: look.Name, Icon: look.Icon, Kind: models.KindExpense, SortOrder: i + 1})
	}
	return made[:min(len(made), 1)], nil
}

func (c *categories) CreateFirst(_ context.Context, user models.UserID, first []models.CategoryLook) error {
	if user != "me" {
		c.first = first
	}
	return nil
}

func (*categories) Create(_ context.Context, _ models.UserID, look models.CategoryLook) (models.Category, error) {
	if look.Name == "Food" {
		return models.Category{}, models.ErrCategoryNameTaken
	}
	return models.Category{ID: otherID, Name: look.Name, Icon: look.Icon, Kind: models.KindExpense, SortOrder: 3}, nil
}

func (*categories) Edit(_ context.Context, user models.UserID, id models.CategoryID, change models.CategoryChange) (models.Category, error) {
	if user != "me" || id != categoryID {
		return models.Category{}, models.ErrCategoryNotFound
	}
	changed := food
	if change.Name != nil {
		changed.Name = *change.Name
	}
	if change.Archived != nil && *change.Archived {
		changed.ArchivedAt = &then
	}
	return changed, nil
}

type entries struct{}

func (entries) Month(_ context.Context, user models.UserID, month models.Month) ([]models.Entry, error) {
	if user != "me" || month != "2027-01" {
		return nil, nil
	}
	return []models.Entry{bread}, nil
}

func (entries) Sent(_ context.Context, user models.UserID, id models.ClientID) (models.Entry, bool, error) {
	return bread, user == "me" && id == bread.ClientID, nil
}

func (entries) Create(_ context.Context, _ models.UserID, id models.ClientID, fields models.EntryFields) (models.Entry, error) {
	return models.Entry{ID: otherID, ClientID: id, EntryFields: fields, Source: models.SourceManual, CreatedAt: then, UpdatedAt: then}, nil
}

func (entries) Edit(_ context.Context, user models.UserID, id models.EntryID, change func(models.EntryFields) (models.EntryFields, error)) (models.Entry, error) {
	if user != "me" || id != entryID {
		return models.Entry{}, models.ErrEntryNotFound
	}
	changed := bread
	var err error
	changed.EntryFields, err = change(bread.EntryFields)
	return changed, err
}

func (entries) Delete(_ context.Context, user models.UserID, id models.EntryID) error {
	if user != "me" || id != entryID {
		return models.ErrEntryNotFound
	}
	return nil
}

func problem(status, message, title string) string {
	return `{"statusCode":` + status + `,"message":` + message + `,"error":"` + title + `"}`
}
func invalid(messages ...string) string {
	return problem("400", `["`+strings.Join(messages, `","`)+`"]`, "Bad Request")
}
func notFound(what string) string { return problem("404", `"`+what+` not found"`, "Not Found") }

func TestRoutes(t *testing.T) {
	const at = `"2027-01-01T08:00:00.123Z"`
	cardJSON := func(id, last4, issuer, day string) string {
		return `{"id":"` + id + `","cardLast4":"` + last4 + `","issuer":` + issuer + `,"billingDay":` + day + `,"createdAt":` + at + `}`
	}
	categoryJSON := func(id, name, icon, order, archived string) string {
		return `{"id":"` + id + `","name":"` + name + `","icon":"` + icon + `","kind":"expense","sortOrder":` + order + `,"archivedAt":` + archived + `}`
	}
	entryJSON := func(id, client, amount, paid, last4, description string) string {
		return `{"id":"` + id + `","clientId":"` + client + `","occurredOn":"2027-01-01","amountAgorot":` + amount +
			`,"direction":"expense","categoryId":"` + categoryID + `","paidWith":"` + paid + `","cardLast4":` + last4 +
			`,"description":"` + description + `","merchant":null,"source":"manual","attachmentIds":[],"statementLine":null,"createdAt":` + at + `,"updatedAt":` + at + `}`
	}
	breadJSON := entryJSON(entryID, "sent", "1250", "card", `"4821"`, "Bread")
	entry := func(changes string) string {
		return `{"clientId":"n-1","occurredOn":"2027-01-01","amountAgorot":300,"direction":"expense","categoryId":"` + categoryID +
			`","paidWith":"cash","cardLast4":null,"description":" Gum "` + changes + `}`
	}
	const nameRule = "name must be 1 to 30 English or Hebrew letters, with single spaces"
	const cardRule = "cardLast4 must be 4 digits when paid with a card, and null otherwise"
	const amountRule = "amountAgorot must be a whole number above 0"
	const dayRule = "occurredOn must be a day like 2027-01-31, not in the future"
	nobody := problem("401", `"Missing forwarded user id"`, "Unauthorized")

	cases := []struct {
		name, route, user, body string
		status                  int
		want                    string
	}{
		{"ping", "GET /finance/ping", "me", "", 200, `{"ok":true,"userId":"me"}`},
		{"ping: nobody", "GET /finance/ping", "", "", 401, nobody},

		{"cards", "GET /finance/cards", "me", "", 200, `[` + cardJSON(cardID, "4821", `"MAX"`, "10") + `]`},
		{"cards: none", "GET /finance/cards", "new", "", 200, `[]`},
		{"cards: nobody", "GET /finance/cards", "", "", 401, nobody},
		{"add card", "POST /finance/cards", "me", `{"cardLast4":"1177"}`, 201, cardJSON(otherID, "1177", "null", "10")},
		{"add card: have it", "POST /finance/cards", "me", `{"cardLast4":"4821"}`, 409, problem("409", `"You already have this card"`, "Conflict")},
		{"add card: 3 digits", "POST /finance/cards", "me", `{"cardLast4":"482"}`, 400, invalid("cardLast4 must be 4 digits")},
		{"add card: a number", "POST /finance/cards", "me", `{"cardLast4":4821}`, 400, invalid("cardLast4 has the wrong type")},
		{"add card: nobody", "POST /finance/cards", "", `{"cardLast4":"1177"}`, 401, nobody},
		{"billing day", "PATCH /finance/cards/" + cardID, "me", `{"billingDay":31}`, 200, cardJSON(cardID, "4821", `"MAX"`, "31")},
		{"billing day: 32", "PATCH /finance/cards/" + cardID, "me", `{"billingDay":32}`, 400, invalid("billingDay must be a day of the month, 1 to 31")},
		{"billing day: none", "PATCH /finance/cards/" + cardID, "me", `{}`, 400, invalid("billingDay must be a day of the month, 1 to 31")},
		{"billing day: another's", "PATCH /finance/cards/" + cardID, "new", `{"billingDay":3}`, 404, notFound("Card")},
		{"billing day: not an id", "PATCH /finance/cards/x", "me", `{"billingDay":3}`, 404, notFound("Card")},
		{"remove card", "DELETE /finance/cards/" + cardID, "me", "", 204, ""},
		{"remove card: another's", "DELETE /finance/cards/" + cardID, "new", "", 404, notFound("Card")},

		{"categories", "GET /finance/categories", "me", "", 200,
			`[` + categoryJSON(categoryID, "Food", "cart-outline", "1", "null") + `,` + categoryJSON(oldID, "Old", "x", "2", at) + `]`},
		{"categories: a new user's", "GET /finance/categories", "new", "", 200, `[` + categoryJSON(otherID, "Housing", "home-outline", "1", "null") + `]`},
		{"categories: in Hebrew", "GET /finance/categories he", "new", "", 200, `[` + categoryJSON(otherID, "דיור", "home-outline", "1", "null") + `]`},
		{"add category", "POST /finance/categories", "me", `{"name":" Pets ","icon":"paw-outline"}`, 201, categoryJSON(otherID, "Pets", "paw-outline", "3", "null")},
		{"add category: taken", "POST /finance/categories", "me", `{"name":"Food","icon":"x"}`, 409, problem("409", `"You already have a category by that name"`, "Conflict")},
		{"add category: empty", "POST /finance/categories", "me", `{}`, 400, invalid(nameRule, "icon must be the name of an icon")},
		{"rename", "PATCH /finance/categories/" + categoryID, "me", `{"name":"Snacks"}`, 200, categoryJSON(categoryID, "Snacks", "cart-outline", "1", "null")},
		{"archive", "PATCH /finance/categories/" + categoryID, "me", `{"archived":true}`, 200, categoryJSON(categoryID, "Food", "cart-outline", "1", at)},
		{"rename: null", "PATCH /finance/categories/" + categoryID, "me", `{"name":null}`, 400, invalid(nameRule)},
		{"rename: another's", "PATCH /finance/categories/" + categoryID, "new", `{"name":"Snacks"}`, 404, notFound("Category")},

		{"entries", "GET /finance/entries?month=2027-01", "me", "", 200, `[` + breadJSON + `]`},
		{"entries: none", "GET /finance/entries?month=2027-02", "me", "", 200, `[]`},
		{"entries: no month", "GET /finance/entries", "me", "", 400, invalid("month must be like 2027-01")},
		{"entries: nobody", "GET /finance/entries?month=2027-01", "", "", 401, nobody},
		{"add entry", "POST /finance/entries", "me", entry(""), 201, entryJSON(otherID, "n-1", "300", "cash", "null", "Gum")},
		{"add entry: by card", "POST /finance/entries", "me", entry(`,"paidWith":"card","cardLast4":"4821"`), 201, entryJSON(otherID, "n-1", "300", "card", `"4821"`, "Gum")},
		{"add entry: sent before", "POST /finance/entries", "me", `{"clientId":"sent"}`, 201, breadJSON},
		{"add entry: empty", "POST /finance/entries", "me", `{"clientId":"n-1"}`, 400, invalid(dayRule, amountRule,
			"direction must be expense, income or refund", "paidWith must be card, bit, paybox, cash or transfer")},
		{"add entry: no client id", "POST /finance/entries", "me", `{}`, 400, invalid("clientId must be 1 to 64 letters, digits, - or _")},
		{"add entry: tomorrow", "POST /finance/entries", "me", entry(`,"occurredOn":"2027-01-02"`), 400, invalid(dayRule)},
		{"add entry: half an agora", "POST /finance/entries", "me", entry(`,"amountAgorot":1.5`), 400, invalid("amountAgorot has the wrong type")},
		{"add entry: not my card", "POST /finance/entries", "me", entry(`,"paidWith":"card","cardLast4":"0000"`), 400, invalid("cardLast4 is not one of your cards")},
		{"add entry: not my category", "POST /finance/entries", "me", entry(`,"categoryId":"x"`), 400, invalid("categoryId is not one of your categories")},
		{"add entry: archived", "POST /finance/entries", "me", entry(`,"categoryId":"` + oldID + `"`), 400, invalid("categoryId is archived")},
		{"edit entry", "PATCH /finance/entries/" + entryID, "me", `{"amountAgorot":5,"paidWith":"cash","cardLast4":null}`, 200, entryJSON(entryID, "sent", "5", "cash", "null", "Bread")},
		{"edit entry: nothing", "PATCH /finance/entries/" + entryID, "me", `{}`, 200, breadJSON},
		{"edit entry: cash keeps digits", "PATCH /finance/entries/" + entryID, "me", `{"paidWith":"cash"}`, 400, invalid(cardRule)},
		{"edit entry: null amount", "PATCH /finance/entries/" + entryID, "me", `{"amountAgorot":null}`, 400, invalid(amountRule)},
		{"edit entry: text amount", "PATCH /finance/entries/" + entryID, "me", `{"amountAgorot":"5"}`, 400, problem("400", `"The body has a value of the wrong type"`, "Bad Request")},
		{"edit entry: another's", "PATCH /finance/entries/" + entryID, "new", `{"amountAgorot":5}`, 404, notFound("Entry")},
		{"delete entry", "DELETE /finance/entries/" + entryID, "me", "", 204, ""},
		{"delete entry: another's", "DELETE /finance/entries/" + entryID, "new", "", 404, notFound("Entry")},
		{"delete entry: not an id", "DELETE /finance/entries/x", "me", "", 404, notFound("Entry")},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			routes := httpapi.Routes(buildinfo.Info{}, factory.New(infrastructure.Providers{
				Cards:      di.Singleton(func() infrastructure.CardStore { return cards{} }),
				Categories: di.Singleton(func() infrastructure.CategoryStore { return &categories{} }),
				Entries:    di.Singleton(func() infrastructure.EntryStore { return entries{} }),
			}, func() time.Time { return then }))
			parts := strings.Split(c.route, " ")
			request := httptest.NewRequestWithContext(t.Context(), parts[0], parts[1], strings.NewReader(c.body))
			if len(parts) == 3 {
				request.Header.Set("Accept-Language", parts[2])
			}
			if c.user != "" {
				request.Header.Set("X-User-Id", c.user)
			}
			answer := httptest.NewRecorder()
			routes.ServeHTTP(answer, request)
			if answer.Code != c.status || answer.Body.String() != c.want {
				t.Errorf("%d %s\nnot %d %s", answer.Code, answer.Body, c.status, c.want)
			}
		})
	}
}

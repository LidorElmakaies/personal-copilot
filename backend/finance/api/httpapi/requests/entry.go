package requests

import "personal-copilot/finance/models"

// NewEntry is a new entry. What's missing is a zero value, which the rules of models refuse.
type NewEntry struct {
	ClientID     models.ClientID   `json:"clientId"`
	OccurredOn   models.Day        `json:"occurredOn"`
	AmountAgorot models.Agorot     `json:"amountAgorot"`
	Direction    models.Direction  `json:"direction"`
	CategoryID   models.CategoryID `json:"categoryId"`
	PaidWith     models.PaidWith   `json:"paidWith"`
	CardLast4    *models.Last4     `json:"cardLast4"`
	Description  string            `json:"description"`
}

// Fields is what the user says of the entry.
func (b NewEntry) Fields() models.EntryFields {
	return models.EntryFields{
		OccurredOn: b.OccurredOn, Amount: b.AmountAgorot, Direction: b.Direction, Category: b.CategoryID,
		PaidWith: b.PaidWith, Card: b.CardLast4, Description: b.Description,
	}
}

// EditEntry has the parts to change.
type EditEntry struct {
	OccurredOn   Field[models.Day]        `json:"occurredOn"`
	AmountAgorot Field[models.Agorot]     `json:"amountAgorot"`
	Direction    Field[models.Direction]  `json:"direction"`
	CategoryID   Field[models.CategoryID] `json:"categoryId"`
	PaidWith     Field[models.PaidWith]   `json:"paidWith"`
	CardLast4    Field[models.Last4]      `json:"cardLast4"`
	Description  Field[string]            `json:"description"`
}

// Change is the edit. Only the card may be null.
func (b EditEntry) Change() models.EntryChange {
	return models.EntryChange{
		OccurredOn: b.OccurredOn.orZero(), Amount: b.AmountAgorot.orZero(), Direction: b.Direction.orZero(),
		Category: b.CategoryID.orZero(), PaidWith: b.PaidWith.orZero(),
		Card: models.CardChange{Set: b.CardLast4.Set, Card: b.CardLast4.Value}, Description: b.Description.orZero(),
	}
}

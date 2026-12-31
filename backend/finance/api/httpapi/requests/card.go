package requests

import "personal-copilot/finance/models"

// NewCard is a card to add.
type NewCard struct {
	CardLast4 models.Last4 `json:"cardLast4"`
}

// EditCard is a card's new billing day.
type EditCard struct {
	BillingDay int `json:"billingDay"`
}

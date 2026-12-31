package answers

import (
	"time"

	"personal-copilot/finance/models"
)

type card struct {
	ID         models.CardID `json:"id"`
	CardLast4  models.Last4  `json:"cardLast4"`
	Issuer     *string       `json:"issuer"`
	BillingDay int           `json:"billingDay"`
	CreatedAt  time.Time     `json:"createdAt"`
}

// Card is a card as the app reads it.
func Card(c models.Card) any {
	return card{c.ID, c.Last4, c.Issuer, c.BillingDay, moment(c.CreatedAt)}
}

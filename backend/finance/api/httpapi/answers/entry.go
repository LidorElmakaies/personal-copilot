package answers

import (
	"time"

	"personal-copilot/finance/models"
)

type entry struct {
	ID           models.EntryID    `json:"id"`
	ClientID     models.ClientID   `json:"clientId"`
	OccurredOn   models.Day        `json:"occurredOn"`
	AmountAgorot models.Agorot     `json:"amountAgorot"`
	Direction    models.Direction  `json:"direction"`
	CategoryID   models.CategoryID `json:"categoryId"`
	PaidWith     models.PaidWith   `json:"paidWith"`
	CardLast4    *models.Last4     `json:"cardLast4"`
	Description  string            `json:"description"`
	Merchant     *string           `json:"merchant"`
	Source       models.Source     `json:"source"`
	// Always empty until photos (Finance B4) and the monthly check (B7).
	AttachmentIDs []string  `json:"attachmentIds"`
	StatementLine *struct{} `json:"statementLine"`
	CreatedAt     time.Time `json:"createdAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
}

// Entry is an entry as the app reads it.
func Entry(e models.Entry) any {
	return entry{
		ID: e.ID, ClientID: e.ClientID, OccurredOn: e.OccurredOn, AmountAgorot: e.Amount, Direction: e.Direction,
		CategoryID: e.Category, PaidWith: e.PaidWith, CardLast4: e.Card, Description: e.Description,
		Merchant: e.Merchant, Source: e.Source, AttachmentIDs: []string{},
		CreatedAt: moment(e.CreatedAt), UpdatedAt: moment(e.UpdatedAt),
	}
}

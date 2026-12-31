package answers

import (
	"errors"
	"net/http"

	"personal-copilot/common/go/httpx"
	"personal-copilot/finance/models"
)

// Each is said alone.
var problems = []struct {
	err     error
	status  int
	message string
}{
	{models.ErrAccountNotFound, http.StatusNotFound, "Account not found"},
	{models.ErrCardNotFound, http.StatusNotFound, "Card not found"},
	{models.ErrCategoryNotFound, http.StatusNotFound, "Category not found"},
	{models.ErrEntryNotFound, http.StatusNotFound, "Entry not found"},
	{models.ErrCardExists, http.StatusConflict, "You already have this card"},
	{models.ErrCategoryNameTaken, http.StatusConflict, "You already have a category by that name"},
}

// All the broken ones are said together, in one 400.
var brokenRules = []struct {
	err     error
	message string
}{
	{models.ErrLast4, "cardLast4 must be 4 digits"},
	{models.ErrBillingDay, "billingDay must be a day of the month, 1 to 31"},
	{models.ErrCategoryName, "name must be 1 to 30 English or Hebrew letters, with single spaces"},
	{models.ErrIcon, "icon must be the name of an icon"},
	{models.ErrMonth, "month must be like 2027-01"},
	{models.ErrClientID, "clientId must be 1 to 64 letters, digits, - or _"},
	{models.ErrDay, "occurredOn must be a day like 2027-01-31, not in the future"},
	{models.ErrAmount, "amountAgorot must be a whole number above 0"},
	{models.ErrDirection, "direction must be expense, income or refund"},
	{models.ErrPaidWith, "paidWith must be card, bit, paybox, cash or transfer"},
	{models.ErrEntryCard, "cardLast4 must be 4 digits when paid with a card, and null otherwise"},
	{models.ErrDescription, "description must be up to 100 English or Hebrew letters, digits and -, with single spaces"},
	{models.ErrNotYourCard, "cardLast4 is not one of your cards"},
	{models.ErrNotYourCategory, "categoryId is not one of your categories"},
	{models.ErrCategoryArchived, "categoryId is archived"},
}

// Errors turns the errors of models into what the client sees.
func Errors(next httpx.Handler) httpx.Handler {
	return func(w http.ResponseWriter, r *http.Request) error {
		err := next(w, r)
		if err == nil {
			return nil
		}
		for _, p := range problems {
			if errors.Is(err, p.err) {
				return httpx.NewProblem(p.status, p.message)
			}
		}
		var broken []string
		for _, rule := range brokenRules {
			if errors.Is(err, rule.err) {
				broken = append(broken, rule.message)
			}
		}
		if len(broken) > 0 {
			return httpx.Invalid(broken)
		}
		return err
	}
}

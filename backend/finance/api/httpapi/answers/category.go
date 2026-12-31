package answers

import (
	"time"

	"personal-copilot/finance/models"
)

type category struct {
	ID         models.CategoryID   `json:"id"`
	Name       string              `json:"name"`
	Icon       string              `json:"icon"`
	Kind       models.CategoryKind `json:"kind"`
	SortOrder  int                 `json:"sortOrder"`
	ArchivedAt *time.Time          `json:"archivedAt"`
}

// Category is a category as the app reads it.
func Category(c models.Category) any {
	answer := category{ID: c.ID, Name: c.Name, Icon: c.Icon, Kind: c.Kind, SortOrder: c.SortOrder}
	if c.ArchivedAt != nil {
		archived := moment(*c.ArchivedAt)
		answer.ArchivedAt = &archived
	}
	return answer
}

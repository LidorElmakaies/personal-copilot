package requests

import (
	"personal-copilot/users/models"
)

type Move struct {
	Lat *float64 `json:"lat"`
	Lon *float64 `json:"lon"`
}

func (b *Move) Problems() []string {
	if b.Lat == nil || b.Lon == nil || !models.ValidPlace(*b.Lat, *b.Lon) {
		return []string{"lat must be a number from -90 to 90, and lon from -180 to 180"}
	}
	return nil
}

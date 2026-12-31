package answers

import (
	"net/http"
	"time"

	"personal-copilot/common/go/httpx"
	"personal-copilot/users/models"
)

type location struct {
	Lat       float64   `json:"lat"`
	Lon       float64   `json:"lon"`
	UpdatedAt time.Time `json:"updatedAt"`
}

// Profile sends a profile.
func Profile(w http.ResponseWriter, profile models.Profile) error {
	var at *location
	if place := profile.Location; place != nil {
		at = &location{place.Lat, place.Lon, place.UpdatedAt.UTC().Truncate(time.Millisecond)}
	}
	return httpx.WriteJSON(w, http.StatusOK, struct {
		FirstName *string   `json:"firstName"`
		LastName  *string   `json:"lastName"`
		Phone     *string   `json:"phone"`
		Location  *location `json:"location"`
	}{profile.FirstName, profile.LastName, profile.Phone, at})
}

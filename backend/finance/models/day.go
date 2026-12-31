package models

import (
	"time"
	_ "time/tzdata" // the service's image has no time zones of its own
)

// Day is a day in Israel, YYYY-MM-DD, so days compare as text.
type Day string

// Month is a month in Israel, YYYY-MM.
type Month string

var israel = must(time.LoadLocation("Asia/Jerusalem"))

func must(zone *time.Location, err error) *time.Location {
	if err != nil {
		panic(err)
	}
	return zone
}

// DayOf is the day it is in Israel at a moment.
func DayOf(moment time.Time) Day { return Day(moment.In(israel).Format(time.DateOnly)) }

// Valid tells a real day from 2026-02-30.
func (d Day) Valid() bool { return isReal(time.DateOnly, string(d)) }

// Valid tells a real month from 2026-13.
func (m Month) Valid() bool { return isReal("2006-01", string(m)) }

// First is the month's first day.
func (m Month) First() Day { return Day(m + "-01") }

func isReal(layout, text string) bool {
	at, err := time.Parse(layout, text)
	return err == nil && at.Year() > 0 // Postgres has no year 0
}

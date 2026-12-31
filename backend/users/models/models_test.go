package models

import (
	"strings"
	"testing"
)

func TestRules(t *testing.T) {
	email := ValidEmail
	password := ValidPassword
	name := ValidName
	phone := ValidPhone
	test := IsTestEmail
	cases := []struct {
		rule  string
		check func(string) bool
		value string
		want  bool
	}{
		{"email", email, "a@example.com", true},
		{"email", email, "no-at.example.com", false},
		{"email", email, "a@nodot", false},
		{"email", email, " a@example.com", false},
		{"email", email, "a\x00@example.com", false},
		{"email", email, strings.Repeat("a", 242) + "@example.com", true},
		{"email", email, strings.Repeat("a", 243) + "@example.com", false},
		{"password", password, "12345678", true},
		{"password", password, "1234567", false},
		{"password", password, "שלוםשלום", true},
		{"password", password, "שלוםשל", false},
		{"password", password, "😀😀😀😀", true},
		{"name", name, "Dana", true},
		{"name", name, "דנה Levi", true},
		{"name", name, "Dana  Levi", false},
		{"name", name, " Dana", false},
		{"name", name, "O'Neil", false},
		{"name", name, "", false},
		{"name", name, strings.Repeat("א", 100), true},
		{"name", name, strings.Repeat("a", 101), false},
		{"phone", phone, "+972501234567", true},
		{"phone", phone, "0501234567", false},
		{"phone", phone, "+0501234567", false},
		{"phone", phone, "+12345678\n", false},
		{"test email", test, "Tester-1@X.TEST", true},
		{"test email", test, "test@test.com", false},
	}
	for _, c := range cases {
		if got := c.check(c.value); got != c.want {
			t.Errorf("%s %q = %v", c.rule, c.value, got)
		}
	}
}

func TestValidPlace(t *testing.T) {
	for _, c := range []struct {
		lat, lon float64
		want     bool
	}{{31.7, 35.2, true}, {-90, 180, true}, {90.1, 0, false}, {0, -180.1, false}} {
		if got := ValidPlace(c.lat, c.lon); got != c.want {
			t.Errorf("%v, %v = %v", c.lat, c.lon, got)
		}
	}
}

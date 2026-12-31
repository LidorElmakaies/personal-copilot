package buildinfo

import (
	"encoding/json"
	"testing"
	"time"
)

func TestInfoJSON(t *testing.T) {
	started := time.Date(2027, 1, 2, 5, 4, 5, 678_900_000, time.FixedZone("Israel", 2*60*60))
	tests := map[string]struct {
		version, builtAt, want string
	}{
		"outside an image": {
			want: `{"service":"users","version":null,"builtAt":null,"startedAt":"2027-01-02T03:04:05.678Z"}`,
		},
		"in an image": {
			version: "1.2.3", builtAt: "2027-01-01T00:00:00Z",
			want: `{"service":"users","version":"1.2.3","builtAt":"2027-01-01T00:00:00Z","startedAt":"2027-01-02T03:04:05.678Z"}`,
		},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			version, builtAt = tt.version, tt.builtAt
			t.Cleanup(func() { version, builtAt = "", "" })
			got, err := json.Marshal(New("users", started))
			if err != nil {
				t.Fatal(err)
			}
			if string(got) != tt.want {
				t.Errorf("got  %s\nwant %s", got, tt.want)
			}
		})
	}
}

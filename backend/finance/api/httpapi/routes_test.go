package httpapi_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"personal-copilot/common/go/buildinfo"
	"personal-copilot/finance/api/httpapi"
)

func TestPing(t *testing.T) {
	cases := []struct {
		name, user string
		status     int
		want       string
	}{
		{"logged in", "me", 200, `{"ok":true,"userId":"me"}`},
		{"nobody", "", 401, `{"statusCode":401,"message":"Missing forwarded user id","error":"Unauthorized"}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			request := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/finance/ping", nil)
			if c.user != "" {
				request.Header.Set("X-User-Id", c.user)
			}
			answer := httptest.NewRecorder()
			httpapi.Routes(buildinfo.Info{}).ServeHTTP(answer, request)
			if answer.Code != c.status || answer.Body.String() != c.want {
				t.Errorf("%d %s", answer.Code, answer.Body)
			}
		})
	}
}

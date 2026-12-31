# KrakenD — the Gateway

Gateway is [KrakenD CE](https://github.com/krakend/krakend-ce) (`krakend:3.0.7`, Apache 2.0), configured by
`krakend.json`. Its compose service is `krakend`; its job (and name in Admin's status, Grafana and
`versions.json`) is `gateway`. It is the only backend service published
to the host, on `127.0.0.1:8000` (container port 8080), and `tailscale serve` exposes it at `https://<pc>.ts.net:8443`.
Its health check is KrakenD's `/__health`. It sends traces and
metrics to the Collector as `gateway`; its logs go to stdout only (`docker compose logs krakend`), not to Loki.

To add a route: copy an endpoint in `krakend.json` with the same auth and rate tier, then run `node --test scripts/krakend.test.js`. Routes under
`/auth/` are open and every other route must check the token; the test enforces both.

- `krakend.json` holds the routes, in config format 4 (KrakenD 3.x). A route reaches a service only if it's listed
  here. `no-op` encoding passes each service's status and body through unchanged.
- **Token check:** routes behind login check the access token (KrakenD's JWT validator): RS256, with the public keys it
  fetches from Keycloak and keeps for 15 minutes, and our realm as the issuer. They set `X-User-Id` from its `sub` (`propagate_claims`). That value replaces any `X-User-Id` the client sends.
- **Rate limits** (KrakenD's router rate limit, per client IP): 5 a minute on the credential routes, and 100 a minute on
  each other route separately. KrakenD CE has no limit across all routes. `client_capacity` has to equal the rate,
  or a client gets only one request at a time.
- **No test accounts:** register (`email`) and email change (`newEmail`) refuse an email ending in `.test`, by KrakenD's
  JSON Schema validator: `400`, empty body, and the request goes no further. `node scripts/test-accounts.js`
  makes test accounts straight on `users` instead.
- **The client IP:** read from `X-Forwarded-For` only when the request comes through loopback or a private network
  (`trusted_proxies`). That covers `tailscale serve` and Docker's bridge.
- **Its own errors:**
  - `401`, `429` and `404` have no JSON body. The app has its own words for a `429`; any other shows as "Something went
    wrong — try again in a moment." (`frontend/src/features/account/utils/errorKey.js`).
  - A known path called with the wrong method gets `405`.
  - A service that's down, missing or too slow gives `500` with no body, which the app reads as out of reach, so Finance's
    outbox holds the change.
- **Admin's status** (`GET /admin/status`): admin tokens only, so a normal user gets `403`. KrakenD asks `users` and
  `finance` for `/health` and merges their answers. A service that doesn't answer within 3 s is left out, and the app
  shows it as down. A static block adds Gateway's own entry and the `expected` list. Gateway's version comes from
  `version/versions.json`, which is mounted as a flexible-config settings file (`FC_ENABLE`), so `krakend.json` is
  read as a template. To add a service, add a backend with its `group` and put the same name in `expected`.
- **No usage stats:** KrakenD reports anonymous usage to its makers unless `USAGE_DISABLE=1`, which the compose
  file sets.
- **Clock:** KrakenD rejects a token issued "in the future". One signed in a container of this stack is fine: same
  clock. A test token signed on Windows needs its `iat` set back, because Docker's clock ran 20 s behind.
- **Timeout:** the `/auth/` routes wait 20 s for `users`, which gives up on a change after 15 s; KrakenD's own default, for
  the other routes, is 2 s.
- **Check the config** (Docker):
  `docker run --rm -v "$PWD/devops/krakend/krakend.json:/etc/krakend/krakend.json:ro" krakend:3.0.7 check -tlc /etc/krakend/krakend.json`
  (add `-e FC_ENABLE=1 -e FC_SETTINGS=/etc/krakend/settings -v "$PWD/version/versions.json:/etc/krakend/settings/versions.json:ro"`)
- **Test:** `node --test scripts/krakend.test.js` runs on the host, without Docker, in about a second. It
  applies safety rules to every endpoint in `krakend.json`, so adding a route needs no change to the test:
  - every route outside `/auth/` checks the token and sets `X-User-Id` from it;
  - open routes never pass `X-User-Id` on, and no route passes the token on;
  - every route has its rate limit, with `client_capacity`;
  - register and email change refuse a `.test` email;
  - the trusted proxies, Admin's status, and usage stats off.

  It doesn't replace an over-the-wire check: when `krakend.json` changes, try the route through `127.0.0.1:8000`.

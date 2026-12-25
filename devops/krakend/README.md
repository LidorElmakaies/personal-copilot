# KrakenD — the Gateway

Gateway is [KrakenD CE](https://github.com/krakend/krakend-ce) (`krakend:3.0.7`, Apache 2.0), configured by
`krakend.json`; it replaced the NestJS Gateway in the Finance plan's Stage BK. Its compose service is `krakend`; its job (and name in Admin's status, Grafana and
`versions.json`) is `gateway`. It is the only backend service published
to the host, on `127.0.0.1:8000` (container port 8080), and `tailscale serve` exposes it at `https://<pc>.ts.net:8443`.
It waits for Users and Finance to be healthy, and its own health check is KrakenD's `/__health`. It sends traces and
metrics to the Collector as `gateway`; its logs go to stdout only (`docker compose logs krakend`), not to Loki.

To add a route: copy an endpoint in `krakend.json` with the same auth and rate tier, then run `node --test scripts/krakend.test.js`. Routes under
`/auth/` are open and every other route must check the token; the test enforces both.

- `krakend.json` holds the routes, in config format 4 (KrakenD 3.x). A route reaches a service only if it's listed
  here. `no-op` encoding passes each service's status and body through unchanged.
- **Token check:** routes behind login check the HS256 access token from Users (KrakenD's JWT validator) and set
  `X-User-Id` from its `sub` (`propagate_claims`). That value replaces any `X-User-Id` the client sends.
- **Rate limits** (KrakenD's router rate limit, per client IP): 5 a minute on the credential routes, and 100 a minute on
  each other route separately. KrakenD CE has no limit across all routes. `client_capacity` has to equal the rate,
  or a client gets only one request at a time.
- **No test accounts:** register (`email`) and email change (`newEmail`) refuse an email ending in `.test`, by KrakenD's
  JSON Schema validator: `400`, empty body, Users never sees it. `node scripts/test-accounts.js`
  makes test accounts straight on Users instead; logging in with one works here as usual.
- **The client IP:** read from `X-Forwarded-For` only when the request comes through loopback or a private network
  (`trusted_proxies`). That covers `tailscale serve` and Docker's bridge.
- **How it differs from Gateway:**
  - KrakenD's own `401`, `429` and `404` answers have no JSON body, so the app shows `HTTP 429`.
  - A known path called with the wrong method gets `405`, where Gateway gave `404`.
  - A service that's down gives `500`, where Gateway gave `502`.
- **Admin's status** (`GET /admin/status`): admin tokens only, so a normal user gets `403`. KrakenD asks Users' and
  Finance's `/health` and merges their answers. A service that doesn't answer within 3 s is left out, and the app
  shows it as down. A static block adds Gateway's own entry and the `expected` list. Gateway's version comes from
  `version/versions.json`, which is mounted as a flexible-config settings file (`FC_ENABLE`), so `krakend.json` is
  read as a template. To add a service, add a backend with its `group` and put the same name in `expected`.
- **No usage stats:** KrakenD reports anonymous usage to its makers unless `USAGE_DISABLE=1`, which the compose
  file sets.
- **Clock:** KrakenD rejects a token issued "in the future". Users signs tokens on the same Docker clock, so that's
  fine. A test token signed on Windows needs its `iat` set back, because Docker's clock ran 20 s behind.
- **The key:** `entrypoint.sh` writes `JWT_SECRET` into a JWK file (`/tmp/jwk.json`) when the container
  starts, because KrakenD reads the key only from a file. The key never goes in git or the image.
- **Check the config** (Docker):
  `docker run --rm -v "$PWD/devops/krakend/krakend.json:/etc/krakend/krakend.json:ro" krakend:3.0.7 check -tlc /etc/krakend/krakend.json`
  (add `-e FC_ENABLE=1 -e FC_SETTINGS=/etc/krakend/settings -v "$PWD/version/versions.json:/etc/krakend/settings/versions.json:ro"`)
- **Test:** `node --test scripts/krakend.test.js` runs on the host, without Docker, in about a second. It
  applies safety rules to every endpoint in `krakend.json`, so adding a route needs no change to the test:
  - every route outside `/auth/` checks the token and sets `X-User-Id` from it;
  - open routes never pass `X-User-Id` on, and no route passes the token on;
  - every route has its rate limit, with `client_capacity`;
  - register and email change refuse a `.test` email;
  - the trusted proxies, Admin's status, usage stats off, and the restart-safe key file.

  It doesn't replace an over-the-wire check: when `krakend.json` changes, try the route through `127.0.0.1:8000`.
- **`JWT_SECRET` must be at least 32 bytes:** KrakenD's JWT library refuses a shorter HS256 key, which would make
  every token a `401`. `entrypoint.sh` won't start with one.

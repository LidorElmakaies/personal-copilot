# KrakenD (replacing Gateway)

[KrakenD CE](https://github.com/krakend/krakend-ce) (`krakend:3.0.7`, Apache 2.0) is taking over from the NestJS
Gateway in `backend/apps/gateway`. The work is Stage BK of [the Finance plan](../../docs/plans/finance/plan.md).
For now it runs **next to** Gateway on `127.0.0.1:8010` with every Gateway route. BK.5 moves it to `8000`.

- `krakend.json` holds the routes, in config format 4 (KrakenD 3.x). A route reaches a service only if it's listed
  here. `no-op` encoding passes each service's status and body through unchanged.
- **Token check:** routes behind login check the HS256 access token from Users (KrakenD's JWT validator) and set
  `X-User-Id` from its `sub` (`propagate_claims`). That value replaces any `X-User-Id` the client sends.
- **Rate limits** (KrakenD's router rate limit, per client IP): 5 a minute on the credential routes, and 100 a minute on
  each other route separately. KrakenD CE has no limit across all routes. `client_capacity` has to equal the rate,
  or a client gets only one request at a time.
- **The client IP:** read from `X-Forwarded-For` only when the request comes through loopback or a private network
  (`trusted_proxies`). That covers `tailscale serve` and Docker's bridge, the same as Gateway's `TRUST_PROXY`.
- **How it differs from Gateway:**
  - KrakenD's own `401`, `429` and `404` answers have no JSON body, so the app shows `HTTP 429`.
  - A known path called with the wrong method gets `405`, where Gateway gave `404`.
  - A service that's down gives `500`, where Gateway gave `502`.
- **The key:** `entrypoint.sh` writes `JWT_SECRET` into a JWK file (`/tmp/jwk.json`) when the container
  starts, because KrakenD reads the key only from a file. The key never goes in git or the image.
- **Check the config** (Docker):
  `docker run --rm -v "$PWD/devops/krakend/krakend.json:/etc/krakend/krakend.json:ro" krakend:3.0.7 check -tlc /etc/krakend/krakend.json`
- **Tests** (host, no Docker): `node --test devops/krakend/krakend.test.js` checks the safety rules: every
  `/finance/*` route checks the token, no route without the check passes on a client's `X-User-Id`, every route has
  its rate tier, and the trusted proxies are only loopback and private networks.

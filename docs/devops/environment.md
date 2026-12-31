# Docker Compose environment layering

Two files feed the app stack (`devops/docker-compose.yml`), each with a different
scope — see `docs/specs/architecture.md#compose--build-layout` for the include/extends mechanics
behind this.

- **`devops/docker.env`** (checked into git — no secrets) — `DATABASE_URL` and `OTEL_EXPORTER_OTLP_ENDPOINT` the
  addresses on the Docker network, for each backend service's own `env_file:`. `finance` sets its own `DATABASE_URL` over it. What each service reads is on its own
  page ([users](../users/environment.md), [finance](../finance/environment.md)).
- **`devops/.env`** (gitignored, copy of `devops/.env.example`) — read directly by `docker compose`
  when invoked from `devops/`: `KEYCLOAK_USERS_SECRET`, passed to Keycloak and to `users`:
  what the `users` service logs in to it with, at least 32 characters, or Keycloak won't start. Keycloak reads it
  only when it first makes the realm, so changing it later means changing it in both places
  ([devops/keycloak/README.md](../../devops/keycloak/README.md)). `node devops/android/apk.js
  build` also reads it (an env var of the same name wins): `APK_REGISTRY_URL` — where the APK
  checks for updates, default `https://<GATEWAY_PUBLIC_URL's host>/apk/`; the build refuses when
  neither is set — and `GATEWAY_PUBLIC_URL`, baked in as `EXPO_PUBLIC_GATEWAY_ORIGIN`: optional
  (only logging in, Account and the hidden Admin tab call Gateway), HTTPS when set — the `:8443` URL
  `devops/tailscale/serve.js` prints. `scripts/secrets.js` keeps both URLs per PC.
  `node scripts/test-accounts.js` reads `TEST_ACCOUNTS_SECRET` from it (an env var of the same name
  wins): at least 32 characters, each test account's password is worked out from it and the email
  (HMAC-SHA256), so none is stored; changing it locks out the testers made with the old one. Not shared with
  `devops/observability`'s compose project (a separate directory/compose project that doesn't need
  any of this).

Startup order: `devops/observability` first, then `docker compose up -d` here (Gateway,
`users`, `finance` and Keycloak join its network, declared `external: true`). See root `CLAUDE.md`'s "First run".

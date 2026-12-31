# Users environment

What the `users` service reads (`backend/users/main.go`). It listens on 8001, which isn't a variable. In Docker, a value
in `devops/docker.env` or in its compose file's `environment:` wins over `backend/.env`'s; see
[docs/devops/environment.md](../devops/environment.md).

- **`DATABASE_URL`** — Postgres; required. In Docker, from `devops/docker.env`.
- **`KEYCLOAK_USERS_SECRET`** — what it logs in to Keycloak with; required. From `devops/.env`, the same variable
  Keycloak gets, so the two always agree on a new stack. Keycloak keeps the one it was first started with
  ([devops/keycloak/README.md](../../devops/keycloak/README.md)); with another one, every login is a `500`.
- **`KEYCLOAK_URL`** — where Keycloak is; `http://keycloak:8080` unless set.
- **`ADMIN_EMAIL`**, **`ADMIN_PASSWORD`** — the one admin account, made at start if no account has that email. From
  `backend/.env`. Without both, none is made. An account that exists is never changed, so changing the password here does
  nothing once it's made. A password under 8 characters stops the service from starting.
- **`OTEL_EXPORTER_OTLP_ENDPOINT`** — the Collector. In Docker, from `devops/docker.env`; without it, logs go to stdout
  only.

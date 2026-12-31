# Users environment

What the `users` service reads (`backend/users/config.go`). It listens on 8001 and finds Keycloak at
`http://keycloak:8080`; neither is a variable. In Docker, the values
come from `devops/docker.env` and its compose file's `environment:`; see
[docs/devops/environment.md](../devops/environment.md).

- **`DATABASE_URL`** — Postgres; required. In Docker, from `devops/docker.env`.
- **`KEYCLOAK_USERS_SECRET`** — what it logs in to Keycloak with; required. From `devops/.env`, the same variable
  Keycloak gets, so the two always agree on a new stack. Keycloak keeps the one it was first started with
  ([devops/keycloak/README.md](../../devops/keycloak/README.md)); with another one, every login is a `500`.
- **`OTEL_EXPORTER_OTLP_ENDPOINT`** — the Collector. In Docker, from `devops/docker.env`; without it, logs go to stdout
  only.

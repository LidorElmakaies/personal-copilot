# Finance Service environment

Read from `backend/.env` locally (`npx nest start finance`); in Docker, from `backend/.env` then
`devops/docker.env` + `devops/finance/docker-compose.yml`. See `backend/.env.example` for the full variable list
with defaults.

Shared by every backend app (OpenTelemetry): [docs/backend/environment.md](../backend/environment.md).

- **`PORT`** — deliberately not set in the shared `backend/.env`. Finance defaults to `8002` in its
  own `main.ts` when unset — see [docs/gateway/environment.md](../gateway/environment.md) for why
  this file never sets `PORT` directly.
- **`DATABASE_URL`** — Postgres connection string (database `personal_copilot`, schema `finance`,
  created by `postgres-init`). Its tables change only through its migrations, in every `NODE_ENV`
  (`backend/apps/finance/README.md`).

# Users Service environment

Read from `backend/.env` locally (`npx nest start users`); in Docker, from `backend/.env` then
`devops/docker.env` + `devops/users/docker-compose.yml`. See `backend/.env.example` for the full variable list
with defaults.

Shared by every backend app (OpenTelemetry): [docs/backend/environment.md](../backend/environment.md).

- **`PORT`** — deliberately not set in the shared `backend/.env`. Users defaults to `8001` in its
  own `main.ts` when unset — see [docs/backend/environment.md](../backend/environment.md) for why
  this file never sets `PORT` directly.
- **`JWT_SECRET`** — must match Gateway's copy exactly (Users signs, Gateway checks), and be at least 32 bytes
  (KrakenD refuses a shorter HS256 key; `devops/krakend/entrypoint.sh` won't start with one).
- **`PASSWORD_PEPPER`** — mixed into every password hash (`infrastructure/hashing/salt-pepper-
  sha256.hasher.ts`: `sha256(pepper + salt + plaintext)`). Must stay identical across restarts, or
  every existing password hash stops verifying.
- **`DATABASE_URL`** — Postgres connection string (database `personal_copilot`, schema `users`).
- **`NODE_ENV`** — anything but `production` lets TypeORM sync the `users` tables at boot (see
  `backend/apps/users/README.md`).

## Admin seed (`ADMIN_EMAIL` / `ADMIN_PASSWORD`)

`AdminSeedService` (`application/admin-seed.service.ts`) creates one admin account **once**, on
whichever boot first finds no user with that email. It hashes `ADMIN_PASSWORD` through the same
`IPasswordHasher` (fresh random salt + `PASSWORD_PEPPER` + SHA-256) as `register()` uses for every
other user — the plaintext env value is never itself written to the database.

This is intentionally a one-time seed, not a sync:
- Leave `ADMIN_EMAIL`/`ADMIN_PASSWORD` unset to skip seeding entirely.
- Once the account exists, changing these vars and restarting does **nothing** — the service only
  ever calls `create()`, never touches an existing row. This is deliberate: a password changed
  since must survive a restart instead of reverting to whatever's still in `.env`.
- To change the seed password *before* the account exists, edit `.env` and restart. *After*,
  change it like any user, on the Account screen (`POST /auth/account`) — not `.env`.

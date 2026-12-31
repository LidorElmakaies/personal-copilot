# Plan: the backend in Go, login in Keycloak

Asked 2026-12-31; order changed the same day: TypeScript leaves first, then `users`, then `finance`. It comes **before
Finance B2** ([`../finance/plan.md`](../finance/plan.md)). What the services must answer:
[`contract.md`](contract.md).

## Questions to ask the user at the start of a session

Ask these before starting work on the backend, and delete each once it's answered and written where it belongs.

None open.

## Decisions (2026-12-31)

- **Go** for backend services: `users`, in front of Keycloak, and `finance`.
- **Python** for one service, `llm`, which manages the model. Added at Finance B9, with its own agent.
- **Keycloak** keeps the accounts, passwords and sessions, and signs the tokens.
- **TypeScript leaves the backend, and it leaves first.** One language less to maintain. The phone app stays JavaScript.
- **The app keeps its own login screens.** The Go `users` service is a facade over Keycloak: the user never sees
  Keycloak, and the phone never reaches it.
- **No account is kept.** Keycloak starts empty and everyone registers again.
- **This PC has the RAM for Keycloak**, about 1.25 GB.

**What this order costs:** from G1 until G4 there is no login, so the Finance tab stays on "Log in to use them". Home,
Calendar, reminders and the app's updates keep working: none of them uses the backend.

## The folders

```
backend/
  users/                      Go
    main.go  config.go
    api/                      one package per way in: httpapi/, cli/
    application/  models/  infrastructure/
  finance/                    Go, the same
  llm/                        Python, from Finance B9
    pyproject.toml
    src/llm/
    tests/
  common/
    go/                       shared: otel, buildinfo, httpx, config, postgres
    python/                   when a second Python service needs it
  contracts/                  from Finance B9: the llm API, OpenAPI, read by both languages
  go.mod, .golangci.yml       one Go module for every Go service
  Dockerfile                  one for every Go service; the service is a build argument
.claude/agents/backend/       backend-go; backend-python joins it at B9
devops/<service>/             one compose file per service, plus keycloak/
```

One folder per service, named for what it does (changed 2026-12-31; it was by language first): a service is easy to find,
and its language is a detail. Only shared code is by language. What isn't a service (`devops/`, `docs/`, `version/`)
doesn't move.

## How login works

```mermaid
flowchart LR
  APP["Android app<br/>its own login screens"] -->|"/auth/*, /users/me"| GW["Gateway<br/>KrakenD"]
  GW --> US["users<br/>Go"]
  GW --> FIN["finance<br/>Go"]
  US -->|"accounts and tokens"| KC["Keycloak<br/>no port"]
  GW -->|"public keys"| KC
  KC --> PG[("Postgres<br/>schema keycloak")]
  US -->|"profiles"| PG
  FIN --> PG
```

- `users` answers the same routes as before and calls Keycloak behind them, so the app doesn't change.
- Gateway checks each token with Keycloak's public keys and sets `X-User-Id`, as it does now.
- `users.users` holds the Keycloak id and `is_test`. Finance's tables reference it with `ON DELETE CASCADE`, so deleting
  an account deletes its data.
- **The trade-off:** the app's own screens need Keycloak's password grant ("direct access grants"). OAuth's current
  guidance advises against it, and it can't do Google login or two-factor. Accepted because the app is ours and the
  network is private. Moving to Keycloak's own page later keeps the accounts.

## How we work through this plan

- One task at a time; stop for review after each.
- `docs-check` and every test pass before a box is ticked, with a dated *Done* note.
- Docs change in the same stage as the code.
- Only the user says when to commit.
- After each stage, ask which versions to bump.

## Stage G0: agents and this plan

- [x] **G0.1** The backend agent split by language, in `.claude/agents/backend/`; the rules they share are in
  `docs/backend/conventions.md`.
- [x] **G0.2** The user reviewed the plan and answered its questions (2026-12-31).
- [x] **G0.3** The contract of the TypeScript services written down (`contract.md`).

## Stage G1: TypeScript leaves

- [x] **G1.1 The code** — delete `backend/apps`, `backend/libs`, and every npm, Nest, Jest, ESLint and Prettier file in
  `backend/`, with `node_modules` and `dist`. `backend/.env` and `.env.example` stay. The root `package.json` loses its
  backend formatting rule.
  *Done 2026-12-31:* `contract.md` was checked against the code first, and gained what it lacked (input limits, exact
  messages, the refresh and admin rules). The commit hook has nothing to run until G2.1's `gofmt`.
- [x] **G1.2 The stack** — `users` and `finance` leave `devops/` with their containers and images. Gateway stays, with
  `krakend.json` unchanged: its routes answer an error until their Go service exists. Nothing in compose may depend on
  a service that's gone. The old `users` and `finance` schemas are dropped.
  *Done 2026-12-31:* they held 3 accounts with their profiles and sessions, and migrations. A request that passes
  Gateway's checks gets a `500` with an empty body. Two older tables in `public`, `users` and `refresh_tokens`, were
  dropped too, so the database is empty. Gateway is `1.0.0-test.3`.
- [x] **G1.3 Scripts** — `docs-check.js` and its tests work with no service in the repo; `backend-js.md` goes.
  *Done 2026-12-31:* its check that every variable is documented went too, as no code reads any; G2.3 brings it back for Go.
- [x] **G1.4 Every doc, read from start to end** — not only searched. Each says what exists after the removal, never what
  was removed (`.claude/agents/docs.md`):
  - `docs/specs/services.md`: `users`, `finance` and the three `libs/` sections go; the intro, Gateway, Versions and the
    app's login text follow.
  - `docs/specs/architecture.md`: the topology diagram, the login flows, "Compose & build layout" (the per-service
    Dockerfile, the schemas, the version stage).
  - `docs/users/`, `docs/finance/`: deleted. `docs/backend/environment.md`, `docs/devops/environment.md`,
    `docs/gateway/environment.md`: only variables something still reads.
  - `docs/backend/conventions.md`: stays; its link to the JS agent goes.
  - CLAUDE.md (summary, agents, layout, "What's implemented", First run, Commands, Architecture, constraints), `README.md`,
    `backend/README.md`, `devops/krakend/README.md`, `devops/observability/README.md`, `frontend/README.md`.
  - The agents `backend-go.md`, `testing.md`, `devops.md`, `docs.md`, `frontend.md`, and `.claude/memory/`.
  - Comments in compose files, `.env.example` files and scripts, and `scripts/project-map/notes.json`.
  - Plans: finished stages stay as history. Fix only open tasks and links that point at deleted files.
  - *Done 2026-12-31:* `docs/backend/environment.md` was deleted as well: nothing reads its variables.

**Try it:** `docker compose up -d` starts the APK registry, Gateway and Postgres, all healthy. Home, Calendar and
reminders work on the phone. No TypeScript is left in `backend/`.

## Stage G2: the Go module

- [x] **G2.1 The module and its checks** — `backend/` with `go.mod`, the linter's settings, and one command that runs
  format, vet, lint, tests with `-race`, and the vulnerability check in Docker. `gofmt` runs before a commit.
  *Done 2026-12-31:* `node devops/go/go.js check` (Go 1.27.5) runs them at the same time, and `go mod tidy` too. Tried in
  a throwaway clone: each one catches a planted fault, and the linter also refuses an import that breaks the layers or
  crosses services. The hook formats staged Go through lint-staged; it works once `npm install` was run at the repo root.
- [x] **G2.2 The shared code** (`common/go`) — config from the environment, telemetry (traces, metrics, logs with the trace id), build info,
  the HTTP server (timeouts, body limit, errors in the contract's shape, clean shutdown), the Postgres pool, migrations
  and transactions. Tests for each.
  *Done 2026-12-31:* transactions are pgx's own `BeginFunc`, which needs nothing from us. Unknown JSON fields are ignored,
  as the contract says, and named on the trace, with the reason a request was refused. `go.js check`
  gives the database tests a Postgres of their own. Grafana's links between a trace and its logs now go by the log line's `trace_id` field.
- [x] **G2.3 The image** — one Dockerfile for every service: non-root, minimal, the service's version baked in, its own
  health check. `docs-check.js` finds Go services and the variables they read.
  *Done 2026-12-31:* `backend/Dockerfile`, 32 MB with a service that uses all of `common/go`. Tried with a throwaway one,
  deleted since: one request was one trace with its query and its log lines, linked both ways in Grafana; a stop took
  under a second; another service's bump rebuilt nothing.

**Try it** (on the PC, with Claude): the check command passes. A throwaway service on `common/go` shows one trace, with its
log lines, in Grafana; then it's deleted.

## Stage G3: Keycloak

- [x] **G3.1 Keycloak in the stack** — `devops/keycloak/`: a pinned image, a memory limit, its own Postgres schema, no
  published port, the realm as a file in git with no secrets in it.
  *Done 2026-12-31:* 26.8.4, using 600 to 800 MB of its 1.25 GB. No admin account and no web pages: `users` will log in as itself,
  allowed to manage users only. `scripts/keycloak.test.js` checks the realm file.
- [x] **G3.2 Prove the token** — before any code depends on it:
  - it carries `sub`, `email` and `role` as one string;
  - it lasts 15 minutes, with a 30-day refresh token that works once;
  - KrakenD accepts it by public key, checks its issuer, and sets `X-User-Id`;
  - a user can't change their own `role`.
  - *Done 2026-12-31:* all proven on a throwaway stack with the real compose and realm files, and a KrakenD of its own.
    Refused with `401`: no token, an expired, an edited, an unsigned and an HS256 one, a refresh token, another issuer. A
    login survives a Keycloak restart. What `users` must know about Keycloak's answers is in `contract.md`.

**Try it** (on the PC, with Claude): on a test route, a real token passes; an expired one, an edited one and one of the
old kind get `401`.

## Stage G4: `users` in Go

- [x] **G4.1 The service** — `backend/users`, the `users` and `profiles` tables as migrations, `/health`, its compose file.
  *Done 2026-12-31:* 33 MB image, about 15 MB of memory.
- [x] **G4.2 The Keycloak client** — make, find, change and delete a user; log in, refresh and end sessions. Its Keycloak
  account may manage users only. Tested against a fake, and once against the real one.
  *Done 2026-12-31:* one call changes email and password together. The real one was tried through the whole service.
- [x] **G4.3 Login** — register, login, refresh, logout. If the second half of a register fails, the first is undone.
  *Done 2026-12-31:* login also makes a user's row if it's missing, which repairs what a crash left.
- [x] **G4.4 Account and profile** — change email or password, delete, `/users/me`, by the contract's rules. A delete that
  stops halfway can be repeated.
  *Done 2026-12-31:* our data goes first, then the account.
- [x] **G4.5 Admin and test accounts** — the one admin made at first start; `scripts/test-accounts.js` works again.
  *Done 2026-12-31:* its `list` reads the emails from Keycloak's table, as they're nowhere else. *Changed the same day:* no
  admin is made at start; `scripts/admin.js add <email>` makes an existing account one.
- [x] **G4.6 Gateway** — every checked route uses Keycloak's keys; `scripts/krakend.test.js` follows; `JWT_SECRET` and
  `PASSWORD_PEPPER` leave the env files, `secrets.js` and the docs.
  *Done 2026-12-31:* 36 checks passed through a real KrakenD, Keycloak and Postgres on a throwaway stack: every route, both
  systems failing in turn, an edited token and one of the old kind. `/auth/*` got a 20 s timeout. `secrets.js pull` now
  guards `KEYCLOAK_USERS_SECRET` instead. "Try it" passed on the phone, over Tailscale; the app renewed
  its login by itself after 14 minutes. The admin's own view of the Admin tab was not opened there.

**Try it** (on the phone): register, log in, still logged in after 20 minutes, change the password, edit the profile,
delete the account. The Admin tab opens for the admin only.

## Review of G1 to G4 (2026-12-31)

An agent that hadn't written the code reviewed it. The structure and the big choices stay. Fixed:

- A password change ends every session before and after it's saved, so nothing that fails halfway leaves old ones open. Two
  devices changing it at once take turns, and the second is refused.
- A JSON field in another case (`Email`) is refused, for every service: it got past Gateway's `.test` rule.
- A refresh token works once more when its answer was lost, so bad reception doesn't log anyone out. Set in the realm file
  and in the running Keycloak, by the steps now in `devops/keycloak/README.md`.
- An email over 254 characters is a `400`, not a `500`.
- Nothing but `users` got `backend/.env` any more; the settings for running outside Docker are gone; the linter keeps `api` and
  `infrastructure` apart; stale docs corrected.

Admins are now made by hand, with `scripts/admin.js`, so a restart can't make a second one, and nothing is left in
`backend/.env`: the stack no longer reads it. **Keycloak stays**; look at it again if a release drops the password
grant, which the app's own login screens need.

## Stage G5: `finance` in Go

- [x] **G5.1 The service** — `backend/finance`: `/health`, `GET /finance/ping`, an empty `finance` schema with migrations on
  start, its compose file. It doesn't connect as `postgres` but as its own database user, `finance` (decided 2026-12-31),
  which reaches only its own tables.
  *Done 2026-12-31:* `postgres-init` makes the user and its schema; a `users` migration lets it reference `users.users(id)` and
  nothing more, with a test that the cascade works and that reading, deleting or adding anything there is refused.
- [x] **G5.2 Docs sweep** — `docs/specs/`, CLAUDE.md, the READMEs and the agents describe the Go backend.
  *Done 2026-12-31:* "Try it" below passed on the running stack, with a forged `X-User-Id` replaced by the token's. On the phone,
  over Tailscale, the Admin tab showed all three services up.

- [x] **G5.3 The ways in, apart** (asked 2026-12-31) — settings in `config.go`, HTTP in `api/httpapi`, with a folder each for
  handlers, requests and answers, so
  gRPC or a queue can join over the same application layer. The rule is in `backend-go.md`.
  *Done 2026-12-31:* both services; `common/go/service` holds the start both had copied. No answer changed.
- [x] **G5.4 Interfaces between the layers, and factories** (asked 2026-12-31) — `application` and `infrastructure` are
  interfaces, with each implementation in a package below them, and a layer sees only the interfaces of the next. A factory for `infrastructure` and one for `application` decide what's built and whether it's shared.
  The rules are in `backend-go.md`.
  *Done 2026-12-31:* `users`, with `common/go/di`. `finance` has no store or use case yet, so its factories come with its first,
  in Finance B2.

**Try it:** `/finance/ping` through Gateway gives `401` without a token and `200` with one. The Admin tab shows Users and
Finance with their versions. One request is one trace, from Gateway to Finance.

Then Finance B2.

## Risks

- **No login from G1 to G4**, on the phone too.
- **Two systems hold a user** (Keycloak and `users.users`). A failure in between must be undone or safely repeated.
- **Keycloak's token may not fit** the contract as it is, `role` as one string above all. G3.2 finds out before any code
  depends on it.

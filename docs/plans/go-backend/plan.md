# Plan: the backend in Go, login in Keycloak

Asked 2026-12-31. The backend moves from TypeScript to Go, and Python joins later for the LLM. It comes **before Finance
B2** ([`../finance/plan.md`](../finance/plan.md)): Finance has no tables yet, so nothing has to be moved.

## Decisions (2026-12-31)

- **Go** for backend services: `finance`, and `users` in front of Keycloak.
- **Python** for one service, `llm`, which manages the model. Added at Finance B9, with its own agent.
- **Keycloak** keeps the accounts, passwords and sessions, and signs the tokens.
- **TypeScript leaves the backend.** One language less to maintain. The phone app stays as it is (JavaScript).
- **Keycloak comes before Finance's entries.** Every entry is stored under a user id, and Keycloak gives out new ids.
  Changing over while there are no entries saves a migration.
- **The app keeps its own login screens** (answered 2026-12-31). The Go `users` service is a facade over Keycloak: the
  user never sees Keycloak, and the phone never reaches it.
- **No account is kept** (answered 2026-12-31): Keycloak starts empty and everyone registers again.
- **This PC has the RAM for Keycloak** (answered 2026-12-31).

## The folders

```
backend/
  go/                         one Go module, one binary per service
    go.mod
    cmd/
      finance/main.go
      users/main.go
    internal/
      finance/
        api/  application/  models/  infrastructure/
      users/
        api/  application/  models/  infrastructure/
      platform/               shared: otel, buildinfo, httpx, config, postgres
    Dockerfile                one for all; the service is a build argument
  python/                     from Finance B9
    llm/
      pyproject.toml
      src/llm/
      tests/
  contracts/                  from Finance B9: the llm API, OpenAPI, read by both languages
  .env, .env.example          stay here, shared by every service
devops/<service>/             as today: one compose file per service, plus keycloak/
docs/<service>/               as today
```

**Why by language, then by service:**
- Go's shared code needs one module. Python's tools need their own project. Each stays inside its folder.
- One agent per folder: `backend-go` owns `backend/go`, a future `backend-python` owns `backend/python`.
- What isn't tied to a language (`devops/`, `docs/`, `version/`) doesn't move.

**The TypeScript code stays where it is** (`backend/apps`, `backend/libs`) until its stage deletes it. Moving it to
`backend/js` first would mean editing the Dockerfiles, compose files, scripts and docs for code that's about to go.
At the end nothing but `go/`, `python/`, `contracts/` and the env files is left in `backend/`.

## What assumes TypeScript today

| Where | What it assumes | Fixed in |
|---|---|---|
| `scripts/docs-check.js` | Services are the folders of `backend/apps`; env variables are read with `process.env` or `ConfigService` | G1 |
| `backend/apps/*/Dockerfile`, `devops/*/docker-compose.yml` | An npm build of the whole monorepo | G1–G3 |
| `package.json` (lint-staged) | Only `.ts` files are formatted before a commit | G1 |
| `scripts/project-map/notes.json` | Notes on `backend/apps` and `backend/libs` | G1, G4 |
| `devops/krakend/krakend.json`, `entrypoint.sh`, `scripts/krakend.test.js` | HS256 tokens and the shared `JWT_SECRET` | G2–G3 |
| `scripts/test-accounts.js` | Users' `/auth/*` routes, `users.is_test` and emails in Postgres | G3 |
| `testing.md`, `devops.md`, `docs.md`, CLAUDE.md, READMEs | NestJS, Jest, TypeORM | each stage |

## How login works with Keycloak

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

- **The app doesn't change.** The Go `users` service answers the same `/auth/*` and `/users/me` routes and calls
  Keycloak behind them.
- **Keycloak stays internal**, with no published port, so Gateway is still the only way in.
- **Gateway checks tokens with Keycloak's public keys.** The shared `JWT_SECRET` goes away.
- **`users.users` stays, thinner:** the Keycloak id and `is_test`, no password. Finance's tables still reference it, so
  deleting an account still deletes its data.
- **Cost:** about 1.25 GB of RAM by Keycloak's own sizing guide. The container needs a memory limit.

**The trade-off:** the app's own login screens need Keycloak's password grant ("direct access grants"). OAuth's current
security guidance advises against it, and it can't do Google login or two-factor. The alternative is Keycloak's login
page in a browser: it does all of those, but Keycloak must then be reachable from the phone, which breaks the "only
Gateway" rule, and the login, register and account screens are rebuilt. **Decided 2026-12-31: the password grant.** The app is
ours, the network is private, and it can change later without moving accounts.

## How we work through this plan

One task at a time; stop for review after each. Docs change in the same stage as the code. `docs-check` and every test
pass before a box is ticked. Nothing is staged or committed by Claude.

## Stage G0: agents and this plan

- [x] **G0.1** `backend.md` split into `backend-js.md` (keep it running) and `backend-go.md`. The rules both follow are in
  `docs/backend/conventions.md`, so a Python agent can use them too.
- [x] **G0.2** The user reviews this plan and answers the open questions. *Done 2026-12-31:* the answers are under
  "Decisions".

## Stage G1: Finance in Go

- [ ] **G1.1 The Go module** — `backend/go`: `platform` (OTel, build info, config, HTTP server, Postgres pool), the
  Dockerfile, linter settings, and one documented way to run its checks in Docker. `lint-staged` runs `gofmt`.
- [ ] **G1.2 `finance`** — `/health` and `GET /finance/ping` with the same answers as today, `goose` migrations on
  start, tests. It replaces the TypeScript container on the same port.
- [ ] **G1.3 Clean-up** — `backend/apps/finance` deleted; `docs-check.js` finds Go services and the variables they read;
  docs.

**Try it:** `/finance/ping` through Gateway gives `401` without a token and `200` with one. The Admin tab shows Finance
and its version. One request is one trace in Grafana, from Gateway to Finance.

## Stage G2: Keycloak

- [ ] **G2.1 Keycloak in the stack** — `devops/keycloak/`: a pinned image, a memory limit, its own Postgres schema, no
  port, the realm as a file in git (no secrets in it).
- [ ] **G2.2 Prove the token** — before any code depends on it:
  - it carries `sub`, `email` and a single-value `role`, which the app and Gateway read today;
  - 15 minutes, with a 30-day refresh token that works once;
  - KrakenD accepts it by public key, checks its issuer, and still sets `X-User-Id`;
  - the user can't edit their own `role`.

**Try it** (on the PC, with Claude): a token made by hand in Keycloak passes a test route on Gateway; an expired or
edited one gets `401`.

## Stage G3: `users` in Go

- [ ] **G3.1 Login** — register, login, refresh and logout over Keycloak, same routes and answers. The service's Keycloak
  account may manage users only. If the second half of a register fails, the first is undone.
- [ ] **G3.2 Account and profile** — change email or password, delete, `/users/me`. Today's rules stay: the current
  password proves who you are, a new password ends the other sessions, an email is unique.
- [ ] **G3.3 Admin and test accounts** — the one admin made at first start; `scripts/test-accounts.js` works as before.
- [ ] **G3.4 The switch** — Gateway checks Keycloak's tokens and sends `/auth/*` and `/users/me*` to the Go service;
  `scripts/krakend.test.js` follows; `JWT_SECRET` and `PASSWORD_PEPPER` are removed.

**Try it:** on the phone: register, log in, stay logged in after 20 minutes, change the password, edit the profile,
delete the account.

## Stage G4: TypeScript leaves

- [ ] **G4.1** Delete `backend/apps`, `backend/libs` and the npm files in `backend/`; their containers and images;
  `backend-js.md`.
- [ ] **G4.2** `testing.md`, `devops.md`, `docs.md`, CLAUDE.md, the READMEs and `docs/specs/` describe the Go backend.

Then Finance B2, in Go.

## Risks

- **Existing accounts don't move.** Their password hashes use our own pepper, which Keycloak can't check. Everyone
  registers again. Finance has no data to lose; the saved profile (name, phone) is typed again.
- **Finance waits.** Entries reach the server only after G4.
- **Two systems hold a user** (Keycloak and `users.users`). A failure in between must be undone or safely repeated.

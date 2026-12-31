# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## What this project is

**personal-copilot**: an Android app (Expo/React Native, built as an APK) that computes Shabbat
times and the Jewish calendar on the phone and keeps its reminders there as local notifications —
no login, no server — plus a backend: Gateway (KrakenD), two Go services, `users` (login and profiles) and `finance` (the Finance tab's cards, categories and entries), Keycloak and Postgres, with
OTel observability, started with the stack. **Finance moves to the server one area at a time:** its photos and the monthly check are
still a fake API in the app. Login is optional: only Finance, the Account screen and the hidden Admin tab need it.
**The backend is in Go, with Keycloak for login** —
[`docs/plans/go-backend/plan.md`](docs/plans/go-backend/plan.md), done. **At the start of a session on the backend, ask the user the questions at the top of that plan.** What the services must answer: [`contract.md`](docs/plans/go-backend/contract.md).
**Current work: the Finance plan, from Stage B3** — staged in [`docs/plans/finance/plan.md`](docs/plans/finance/plan.md), its
design in [`docs/plans/finance/README.md`](docs/plans/finance/README.md), its screens in the Claude
design canvas linked at the top of the plan; read them before working on the feature. The Hebrew plan
([`docs/plans/hebrew/plan.md`](docs/plans/hebrew/plan.md)) is done (signed off 2026-11-14), so every
new screen is built in English and Hebrew; [`docs/plans/alarms/plan.md`](docs/plans/alarms/plan.md)
(a reminder that rings like an alarm clock until dismissed) comes after Finance. The current architecture is `docs/specs/`.
Progress lives in the plan's checkboxes; "What's implemented" below is what exists now. Work a
plan one task at a time and stop for review after each. **Docs are updated in the same stage as
the code they describe** (each stage's "Docs" line; the `docs` agent sweeps at the end of each
phase) — never saved up for the end.

Runs on the user's personal PC, reached from their phone via **Tailscale**. The PC runs `apk`
(`devops/apk/`): a Caddy serving the APK registry the app installs and updates from, published on
`127.0.0.1:8081` — and `krakend` (Gateway), `users`, `finance`, `keycloak` and `postgres`. `tailscale serve`
(`devops/tailscale/serve.js`) puts the registry behind HTTPS at `https://<pc>.ts.net/apk/`, and
`gateway` (the only backend service published to the host, on `127.0.0.1:8000`) at `:8443` —
Android blocks plain HTTP. See
`docs/specs/architecture.md`'s "System topology".

**Deliberately bootstrapped to match a sibling project's conventions** — `ask-my-crawl`, a separate
repo not checked out on this machine — same clean/hexagonal layering for services
(`docs/backend/conventions.md`), same `devops/<service>/docker-compose.yml` structure, same
`.claude/agents`/`.claude/memory` setup, and the same frontend theme/component conventions (see the Architecture
section's Frontend paragraph). Deliberately different: Gateway is KrakenD CE, a config file with no code of ours; and
no Gluestack dependency on the frontend (see `frontend/README.md`).
The current look (space/glow/gradient) is a known stepping-stone, not a final design — expect it to
be replaced by a different, more animated style later.

Five agent personas exist for working this repo:
`.claude/agents/{backend/backend-go,devops,frontend,testing,docs}.md` — `backend-go` writes the backend's services, by
[`docs/backend/conventions.md`](docs/backend/conventions.md). `docs` is the one to hand off to when a
change is otherwise done — it keeps `docs/specs/`, `CLAUDE.md`, the READMEs, and this file's own
siblings in sync with current reality, and trims comments that have grown past a line. See its own
file for what it does and doesn't own.

## Project map (keep the user's page current)

The user reviews the repo and every uncommitted change from their phone on one private page,
https://claude.ai/artifact/Km4QX1guTwNLq8JsewyhiF. After any change to the repo's files (a commit included), run
`node scripts/project-map/project-map.js "<what changed>"`, update that same artifact with the page it prints, and give
the user the link. The steps, the page's design rules and what never goes on it are in
[`.claude/memory/feedback_project_map_updates.md`](.claude/memory/feedback_project_map_updates.md). Applies to every agent
in `.claude/agents/` too.

## Git rule (non-negotiable)

**Never run `git add` or `git commit` (or anything else that stages or commits) unless the user
explicitly says so** — e.g. "stage this", "commit this". Finishing a task, ticking a plan box, or
"ok, go ahead" is not permission. Leave changes unstaged so the user reviews the diff. Applies to
every agent in `.claude/agents/` too. Also in [README.md](README.md).

## Versions (ask before bumping)

Every version lives in [`version/versions.json`](version/versions.json), one per deployable
component (`frontend`, `gateway`, `users`, `finance`) — each component's own;
there's no project-wide version. Semver `MAJOR.MINOR.PATCH`: major = breaks or changes how the app
works, minor = a feature or an important API/route change, patch = a small fix; bumping one part
resets the parts to its right. Test builds while fixing are `-test.N` (`1.3.0-test.1`, `-test.2`, …);
the release drops it (`1.3.0`). Bump only with `node scripts/version.js` — it applies those rules; it
never touches git (it prints the tag to add after the commit, per component: `gateway-v0.3.0`).

**After every change, ask the user which components to bump and how, with a suggestion** (e.g.
"Gateway: minor (new route), frontend: patch?"). Never bump without the answer.
A change to code shared by several services bumps each one that uses it. Changes to docs,
plans, tests or agent files only don't bump anything; a `devops/` change that alters how a service
runs is a patch for that service. Where each version is baked in and shown:
`docs/specs/services.md#versions`. Applies to every agent in `.claude/agents/` too.

## Clean up after yourself (every agent)

Leave the PC and the phone as you found them, apart from what the task was meant to change — every
time, before reporting a task done, without being asked:

- **Stop what you started**: dev servers (`npx expo start`, Storybook's included), containers brought up for a check, background commands. Keep one running only if the
  user asked for it, and say so.
- **Delete what you made for yourself**: scratch and temp files, exports, unpacked packages, test
  containers, images, networks and volumes, test rows and accounts.
- **Put back what you changed to look at something**: the phone's app state (its theme, a test
  reminder), a container stopped to free a port.
- **This project's dead leftovers you come across** (containers of deleted services, their images,
  orphans after a compose change) — remove them and say what went. Never anything of another
  project (other compose projects' containers, images or volumes): report it instead.

Applies to every agent in `.claude/agents/` too.

## Repo layout

```
backend/                  one folder per service: users/ and finance/ (Go); common/go/, the code Go services share; go.mod and
                          Dockerfile, for every Go service
frontend/                 Expo/React Native app, built as an Android APK;
                          src/lib/jewish-calendar/ holds the calendar maths;
                          maestro/ the phone smoke-test flows
devops/                   docker-compose.yml (app stack: apk, krakend, users, finance, keycloak, postgres)
                          + krakend/ (Gateway: KrakenD's krakend.json, its compose file)
                          + users/, finance/ (the Go services' compose files)
                          + keycloak/ (Keycloak: its realm file, its compose file)
                          + test-accounts/ (the tool scripts/test-accounts.js runs, profile "tools")
                          + apk/ (Caddy serving the APK registry at /apk/)
                          + android/ (the APK builder image + apk.js: build/publish)
                          + maestro/ (Maestro + adb image, smoke.js: phone smoke tests)
                          + tailscale/serve.js (HTTPS on the tailnet)
                          + go/ (the Go tools image + go.js: checks, gofmt)
                          + icons/render.js (the app's PNG icons, in a pinned Playwright image)
                          + observability/ (Grafana/Loki/Prometheus/Tempo/OTel, joined to
                          Gateway via a shared Docker network)
docs/specs/               services.md, architecture.md (Mermaid diagrams) —
                          source of truth for how it's wired
docs/<name>/              environment.md — every variable it reads (devops, finance, frontend, gateway, users)
docs/backend/             conventions.md — the rules of every backend service, in any language
docs/plans/               staged feature plans; each links its screens, a Claude design
                          canvas (see .claude/agents/frontend.md) — no HTML mockups in the repo
version/versions.json     every version (one per component) — see "Versions" above
scripts/version.js        the only way to bump them (Node, + version.test.js)
scripts/secrets.js        secrets between PCs (+ secrets.test.js) — see Commands
scripts/docs-check.js     docs drift check (+ docs-check.test.js) — see Commands
scripts/krakend.test.js   Gateway's safety rules, checked on every endpoint of devops/krakend/krakend.json
scripts/keycloak.test.js  the realm's safety rules, checked on devops/keycloak/personal-copilot-realm.json
scripts/test-accounts.js  test accounts (*.test emails), made straight on `users` — see Commands
scripts/admin.js          makes an account an admin, or a user again (+ admin.test.js) — see Commands
scripts/finance-dev.js    example months for a test account (+ finance-dev.test.js) — see Commands
scripts/project-map/      the user's project-map page: project-map.js fills template.html — see "Project map"
```

## What's implemented

Each service's contract is in [`docs/specs/services.md`](docs/specs/services.md), diagrams in
[`docs/specs/architecture.md`](docs/specs/architecture.md).

- **frontend** (`frontend/`) — Expo Router app, built as an Android APK; login optional. Swipeable
  tabs, each topped by `TabTitleBar` (its name, and a gear opening Settings — `docs/plans/app-frame/`): Home (clock, Hebrew date, Shabbat times for the GPS location, the candle-lighting reminder
  bell), Calendar (Jewish-calendar month; the user's own reminders, added and edited in a bottom
  sheet), Finance (`docs/plans/finance/`; every screen's data from `financeSlice` over `finance/services/api.js`:
  entries, categories and cards from the `finance` service; photos and the monthly check from a fake API in the app,
  `EXPO_PUBLIC_FAKE_API`, seeded from `finance/mocks/` and kept in memory until the app reloads. Entry changes the server didn't get wait in
  a persisted outbox, each account's its own, sent by `OutboxSender` on start, in the foreground and every minute: the month's entries with search, filters and sort, "Spent this
  month", the add/edit sheet with photos (the real camera and gallery, `shared/device/photoPickerService.js`; sent after their entry from a persisted photo queue, with their progress), an entry's details, the monthly check of a card statement (the file from Android's file picker, `shared/device/documentPickerService.js`) —
  upload or paste, reading (followed on the fake by its status), the review, answering its charges, the month closed, all on the fake — and its settings
  (each card's billing day; the statement-day reminders' switch and time, kept on the phone) and categories); Settings, a screen over the tabs opened by the gear
  (language English/Hebrew — Hebrew mirrors the app right to left after a restart — the theme, the notifications switch and the app's version,
  kept on the phone; every screen is in both — `src/shared/i18n/`'s `en.js`/`he.js`, `useTranslate()` and `format.js`, `docs/plans/hebrew/`). Shabbat times and months are computed on the phone (`src/lib/jewish-calendar/`, over
  `@hebcal/core`). Every kind of reminder — candle lighting, the user's own, and Finance's statement day per card
  (from its persisted switch, time and copy of your cards) — needs no login, is kept on the phone (persisted) and fired
  as local notifications (`ReminderScheduleManager` → `reconcileReminderNotifications`, a 30-day
  window, at most 100 scheduled; also a daily background task, `reminder-notifications`, so the
  window keeps moving with the app unopened). Account (who you are, email/password,
  profile, log out, delete account) is a screen behind the corner button beside the gear
  (`AccountButton`: your initial; a guest's person icon opens login instead). Admin (service status)
  is `hidden: true` in `TABS`: out of the bar and the swipe, a direct link still opens it. App-wide (`app/_layout.js`): Android's
  notification permission (`notificationsSlice`; `NotificationsPrompt`, a one-time "Turn on
  notifications?" over any tab once a reminder exists and Android can still ask; Log Out leaves
  notifications alone — they're the phone's) and the in-app update from the APK registry (checked
  on start and back in the foreground). `index.js` loads the foreground notification handler
  (`src/shared/device/notificationDisplay.js`) and the background tasks before the app.
  Login is asked by the Finance tab only (Finance plan B1): logged out, the tab shows "Log in to use
  them" with Log In and Register (`FinanceTab` → `RequireAuthNotice`); logged in, its month. Home,
  Calendar and Settings never ask. `AuthGate` (`app/_layout.js`) renews the session a minute before
  it expires and, after login or register, goes one step back to the screen that asked; a session
  the server ended shows its notice on the tab, never opens login. Only login, register, the Finance tab, Account and the
  hidden Admin call Gateway. See
  `docs/specs/services.md#frontend`, `frontend/README.md` and `.claude/agents/frontend.md`.
- **apk** (`devops/apk/`) — `caddy:2-alpine` serving `devops/data/apk` (written by
  `node devops/android/apk.js publish`) read-only at `/apk/`: the download page, `latest.json` and
  every published APK.
- **gateway** (`devops/krakend/`, compose service `krakend`) — [KrakenD CE](https://github.com/krakend/krakend-ce)
  (`krakend:3.0.7`), configured by `krakend.json` with no code of ours. It runs with the stack; the app calls it to
  log in (the Finance tab), from Account and from the hidden Admin tab. HTTP; the only backend service reachable from outside the Docker
  network (`127.0.0.1:8000`).
  - **Routes:** each route is one endpoint in `krakend.json`, and anything unlisted is a `404`. To `users`:
    `/auth/*` and `/users/me*`. To `finance`: `/finance/cards`, `/categories`, `/entries` and `/ping`.
  - **The token check:** every route outside `/auth/` checks the access token with Keycloak's public keys
    (RS256, and its issuer) and sets `X-User-Id` from its `sub`, replacing any `X-User-Id` the client sent.
  - **Rate limits:** per client IP, 5 a minute on `/auth/register`, `/login`, `/refresh` and `/account`, and 100 a
    minute on each other route.
  - **No `.test` emails:** register and email change refuse an email ending in `.test` (`400`): test accounts are
    made only by `scripts/test-accounts.js`.
  - **`GET /admin/status`:** `role: admin` only. It merges each service's `/health` with Gateway's own
    version; a service that doesn't answer is left out.
  - **Test:** `scripts/krakend.test.js` checks those rules on every endpoint. See `docs/specs/services.md#gateway`.
- **users** (`backend/users/`, `devops/users/`) — Go, port 8001, Docker network only. Register, login, refresh, logout, change
  or delete the account (`/auth/*`), and the profile (`/users/me*`). It's a facade over Keycloak, which the phone never
  sees: the app has its own login screens. It keeps only the account's id, `is_test` and the profile, in the schema
  `users`. A change over both systems is undone or can be repeated when half of it fails. Nobody is made an admin
  automatically: `scripts/admin.js` does it. See `docs/specs/services.md#users`, `docs/users/environment.md`.
- **finance** (`backend/finance/`, `devops/finance/`) — Go, port 8002, Docker network only. Cards, categories (a new user's first ten
  made at the first use, in the app's language) and entries (`/finance/*`); a create sent twice with one `clientId` makes one entry. Its rules are
  shared with the app's fake API by `financeApi.contract.spec.js`. It connects to Postgres as its own user, `finance`, which reaches only the
  schema `finance` and may reference `users.users(id)`. See `docs/specs/services.md#finance`, `docs/finance/environment.md`.
- **keycloak** (`devops/keycloak/`) — [Keycloak](https://www.keycloak.org) 26.8.4: accounts, passwords, sessions and token
  keys, for the `users` service. No published port, no admin account, no web pages. The
  realm is a file, `personal-copilot-realm.json`, read only when the realm doesn't exist yet (see its README). Its data is
  the schema `keycloak`. Test: `scripts/keycloak.test.js`. See `docs/specs/services.md#keycloak`.
- **postgres** (`devops/postgres/`) — `postgres:16-alpine`, database `personal_copilot`. `postgres-init` is
  where each service's schema gets created: `keycloak`, `users` and `finance`, with `finance`'s database user.

## First run

1. `cp devops/.env.example devops/.env` and set a random `KEYCLOAK_USERS_SECRET` in it (at least 32 characters): Keycloak won't
   start without one, and nobody can log in without Keycloak.
2. Phone access: run `node devops/tailscale/serve.js` once (see README's "Phone access (Tailscale
   HTTPS)" for the one-time Tailscale setup) and put the registry URL it prints into
   `APK_REGISTRY_URL` (or the Gateway URL into `GATEWAY_PUBLIC_URL`, whose host it defaults to).
3. `cd devops/observability && docker compose up -d` first (Gateway joins its network,
   declared `external: true`), then `cd devops && docker compose up -d` — starts `apk` (the
   registry at `https://<pc>.ts.net/apk/`), `krakend` (Gateway), `users`, `finance`, `keycloak` and `postgres`.
4. Build and publish the APK (see Commands), then install it from that page on the phone.

## Commands

Android app (from the repo root, Linux or Windows; `build` runs in Docker — see README's "Android app (APK)"):
```bash
node devops/android/apk.js build              # → devops/data/android/apk/personal-copilot-<frontend version>.apk
node devops/android/apk.js build --dev        # → personal-copilot-dev.apk: the dev build, live code from expo start
node devops/android/apk.js publish "note" ... # → devops/data/apk/, served at https://<pc>.ts.net/apk/
node --test devops/android/apk.test.js        # publisher tests, on the host
```

Phone smoke tests (opt-in release check, never part of `npm test`; the installed APK on a USB phone,
Maestro in Docker — see `.claude/agents/testing.md`'s "On the phone"):
```bash
node devops/maestro/smoke.js                  # Home's Shabbat times, a reminder added, its notification (≤ ~9 min)
node devops/maestro/smoke.js --quick          # the same, checking the alarm is set without waiting (~2.5 min)
node devops/maestro/smoke.js --device <ip:port> # over wireless debugging (Windows: Docker has no USB)
node --test devops/maestro/smoke.test.js      # its tests, on the host
```

Secrets between PCs (never git — one encrypted file kept in Google Drive by hand; see README's "Secrets between PCs"):
```bash
node scripts/secrets.js pull | push | status | init  # secrets/secrets.enc + secrets/secrets-key.json (gitignored, kept in Google Drive)
```

Test accounts (`tester-<n>@personal-copilot.test`; the stack must be up; each call to `users` runs in the stack's `test-accounts` compose service, `devops/test-accounts/`, on its own network; passwords are worked out from `TEST_ACCOUNTS_SECRET` in `devops/.env`, never stored):
```bash
node scripts/test-accounts.js create [N]        # tester-1..N (default 1); existing ones are kept
node scripts/test-accounts.js list              # every test account, from the database
node scripts/test-accounts.js password <n|email> # its password, for logging in on the phone
node scripts/test-accounts.js token <n|email>   # an access token: curl -H "Authorization: Bearer …" 127.0.0.1:8000/…
node scripts/test-accounts.js delete <n|email|all>
```

Example months for Finance (test accounts only; the stack must be up):
```bash
node scripts/finance-dev.js seed <n|email> [YYYY-MM]  # empties it, then fills a month (default: this one, up to today)
node scripts/finance-dev.js reset <n|email>           # deletes its cards, categories and entries
```

Admins (on the PC only; the stack must be up). Register in the app first, then:
```bash
node scripts/admin.js add <email>      # makes that account an admin
node scripts/admin.js remove <email>   # makes it a user again
node scripts/admin.js list
```

Go (from the repo root; Go and its checkers run in Docker):
```bash
node devops/go/go.js check             # format, go.mod, vet, lint, tests with -race (and a throwaway Postgres), known
                                       # vulnerabilities; exit 1 if any fails
node devops/go/go.js fmt               # gofmt the module; the commit hook does it for staged files
node devops/go/go.js run <command ...> # any command in the module, e.g. run go mod tidy
node --test devops/go/go.test.js       # its tests, on the host
```

App icons (from the repo root, after editing `frontend/assets/icon/icon.svg`; runs in Docker):
```bash
node devops/icons/render.js
```

Frontend (run from `frontend/`):
```bash
npm install
npx expo start          # for the dev build — see docs/frontend/environment.md
# EXPO_PUBLIC_STORYBOOK=true … npx expo start … --clear  # Storybook (every component, every state) instead
npm test                # jest.config.js (jest-expo) — the *.spec.{ts,js} under src/
```

Docs drift check (from the repo root, plain Node — a task isn't done while it fails):
```bash
node scripts/docs-check.js            # every doc ↔ code check; file:line for each problem, exit 1 if any
node scripts/docs-check.js --changed  # first lists the docs your uncommitted changes touch (DOCS_MAP)
node --test "scripts/*.test.js"       # tests of version.js, docs-check.js, secrets.js, test-accounts.js, finance-dev.js, admin.js, krakend.json and the Keycloak realm
```

Stack: see "First run" above — `devops/observability` up first, then `docker compose up -d` in
`devops/`, every time.

## Architecture

**Backend** — Gateway, `users`, `finance`, Keycloak and Postgres run. Before writing a service, read
`docs/backend/conventions.md` (clean/hexagonal layering: API → Application → Infrastructure, plus a `models/` domain
layer) and `.claude/agents/backend/backend-go.md`. Postgres is one instance: one database, `personal_copilot`, a
schema per table-owning service, each writing only its own; today `users`, `finance`, and `keycloak`, which is Keycloak's.

**Frontend** — Expo Router, file-based routing, `(auth)`/`(tabs)` groups; the route files only
render a screen from a feature folder, `src/features/<name>/` (`shabbat`, `calendar`, `reminders`,
`finance`, `settings`, `app-update`, and `account` — login, profile, admin), each with its components, slice, services, utils and an
`index.js` — the only way another feature may import it. Cross-feature code is `src/shared/`
(never imports a feature), the calendar maths `src/lib/jewish-calendar/`, the root store
`src/store/index.js`. Redux Toolkit with a strict services-layer convention: all I/O lives in a
feature's `services/` or `src/shared/` (`device/`, `http/`), called only from thunks,
never inline in a thunk or a component.

Theming is a two-layer pipeline ported from `ask-my-crawl`, minus its Gluestack layer: **1)**
`themeSlice` (`mode: null | 'light' | 'dark'`, persisted) **2)** `useAppTheme()` (derives
`isDark`/`colors`/`colorMode` — the only way a screen should read colors). `src/shared/theme/colors.js`
holds the two static palettes. See `frontend/README.md` and `.claude/agents/frontend.md`.

**Observability** — `devops/observability/`: Gateway (traces and metrics), `users` and `finance` (traces, metrics and logs) and Keycloak (traces) → OTLP/gRPC → Collector → fans out to Loki
(logs), Prometheus (metrics), Tempo (traces), viewable in Grafana (`127.0.0.1:3001`, on this PC only, no JWT gate like `ask-my-crawl`'s admin-only proxy;
every observability port is on `127.0.0.1` — the services reach them over the `observability` network). No
dashboards are provisioned yet; see `.claude/agents/devops.md`'s "Grafana dashboards" section for
the rules to follow when adding one per service.

## Key constraints to preserve

- **Gateway is the only *backend* service reachable from outside the Docker network** — an
  internal service must never get a published port (stricter than `ask-my-crawl`,
  whose Auth Service still publishes its port). `apk` is the one intentional exception (a static
  file server on `127.0.0.1:8081`, not a backend service) — see
  `.claude/memory/feedback_gateway_only_service_access.md`.
- Backend: Application-layer code depends only on the interfaces in `infrastructure`, never on a technology below them
  (`docs/backend/conventions.md`).
- **The frontend only ever talks to Gateway, never a service behind it
  directly** — same hard rule as `ask-my-crawl`, carried over deliberately. The one exception is
  read-only static files: the app's update check fetches `latest.json` and the APK from `apk`'s
  Caddy (`/apk/`) — no API call ever bypasses Gateway.
- **The app is Israel-only.** Every calendar calculation uses Israel's rules and time zone
  (`ISRAEL_TIME_ZONE`) wherever the GPS point is; no time zone is sent or stored anywhere. See
  `docs/specs/services.md#calendar-maths`.
- Gateway's port is published on `127.0.0.1` only (`devops/krakend/docker-compose.yml`): every
  connection comes through a local proxy (`tailscale serve`) arriving through Docker's
  bridge. That is what makes `krakend.json`'s `trusted_proxies` (loopback + private networks)
  safe, so the rate limiter keys on the real client IP. Never publish the port on all interfaces or
  add a public range to `trusted_proxies`: a directly-reached caller could then pick its own IP. See
  `docs/specs/architecture.md`'s "System topology".

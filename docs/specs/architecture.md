# Architecture

How the pieces in `docs/specs/services.md` fit together — diagrams plus the compose/build wiring
that doesn't fit one. See `services.md` for the per-service contract.

## System topology

```mermaid
flowchart LR
    Phone(["Android app (APK, over Tailscale)"])

    subgraph Home["Home PC"]
        TsServe["tailscale serve\nHTTPS :443 / :8443"]
        Apk["apk\n127.0.0.1:8081 (Caddy, /apk/)"]
        ApkRegistry[("devops/data/apk\nAPK registry: latest.json, APKs")]
        subgraph Backend["backend"]
            Gateway["gateway (KrakenD)\n127.0.0.1:8000"]
            subgraph Docker["Docker network: personal-copilot"]
                Users["users (Go)\n:8001, login and profiles"]
                Keycloak["keycloak\n:8080, accounts and tokens"]
                Postgres[("postgres\nDB personal_copilot, a schema per service")]
            end
        end
    end

    Phone -->|"HTTPS: update check, APK download"| TsServe
    Phone -.->|"HTTPS: login (Finance tab), Account/Admin"| TsServe
    TsServe -->|":443 → :8081"| Apk
    TsServe -.->|":8443 → :8000"| Gateway
    Apk -->|"serves /apk/ (read-only)"| ApkRegistry
    Gateway -->|"/auth/*, /users/me*"| Users
    Gateway -->|"public keys"| Keycloak
    Users -->|"accounts, sessions, tokens"| Keycloak
    Users -->|"schema users"| Postgres
    Keycloak -->|"schema keycloak"| Postgres
```

`users` answers login and profiles, with the accounts in Keycloak; the phone never reaches either directly. Gateway checks
each access token by itself, with Keycloak's public keys. One route of Gateway names `finance`, which the stack doesn't have
yet ([`docs/plans/go-backend/plan.md`](../plans/go-backend/plan.md)): the Finance tab's data is a fake API in the app.

Without login, the app needs no backend: it computes the calendar on the phone
(`frontend/src/lib/jewish-calendar/`), keeps its reminders there and fires them as local
notifications. What the PC serves it is `apk`, a Caddy container published on
`127.0.0.1:8081` serving the APK registry (`devops/data/apk`, written by `apk.js publish`) at
`/apk/` — the app checks it for updates and downloads new APKs from it. `tailscale serve`
(`devops/tailscale/serve.js`) puts it behind HTTPS with the machine's `*.ts.net` certificate,
`https://<pc>.ts.net/apk/` — Android blocks plain HTTP.

Gateway (compose service `krakend`), `users`, `keycloak`, `postgres` and the one-shot `postgres-init` start with
`apk` in the same `docker compose up -d`. Gateway is KrakenD CE, configured by `devops/krakend/krakend.json`,
with no code of ours. Dashed is the path only logging in (the Finance tab), Account and the hidden Admin tab use:
`tailscale serve` forwards `:8443` to Gateway, the address the APK bakes in when
`GATEWAY_PUBLIC_URL` is set. Gateway's `:8000` is
bound to `127.0.0.1`, so nothing reaches it without going through `tailscale serve`.

Gateway rate-limits per client IP: 5 a minute on `/auth/register`, `/auth/login`, `/auth/refresh` and
`/auth/account` (both methods), and 100 a minute on each other route; see `docs/specs/services.md#gateway`.

Gateway's port is published on `127.0.0.1` only, so the only way in is a local proxy, `tailscale serve`. It
reaches the container through Docker's bridge and sets `X-Forwarded-For`. `krakend.json`'s `trusted_proxies`
(loopback and private networks) trusts exactly those hops, so the limiter sees the client's own IP. Nothing outside
the machine can reach the port to send a forged header. That's what makes the trust safe, so the port must stay
bound to `127.0.0.1`.

## Flow: register / login

Register makes the account in Keycloak and its row in `users.users`, then logs in the same way; if a later step fails, both
are deleted again.

```mermaid
sequenceDiagram
    actor User
    participant Frontend
    participant Gateway
    participant Users
    participant Keycloak

    User->>Frontend: submit email + password
    Frontend->>Gateway: POST /auth/login
    Gateway->>Users: the same (5 a minute per IP)
    Users->>Keycloak: password grant, as the client "users"
    alt right password
        Keycloak-->>Users: access + refresh token
        Users->>Users: make the user's row if it's missing
        Users-->>Frontend: 200 { access_token, refresh_token }
    else wrong password or unknown email
        Keycloak-->>Users: 400 invalid_grant
        Users-->>Frontend: 401 "Invalid email or password"
    end
```

## Flow: access token rejected (signed in)

What the app does on any signed-in call (only Account and the hidden Admin tab make them); see `services.md#frontend`'s
"Staying signed in" and "Session ended". A call whose token has already expired renews before
sending, the same way.

```mermaid
sequenceDiagram
    actor User
    participant Frontend
    participant Gateway

    Frontend->>Gateway: e.g. GET /users/me (Bearer token)
    Gateway-->>Frontend: 401 (KrakenD rejects the token)
    alt token is still the current one
        Frontend->>Gateway: POST /auth/refresh { refresh_token } (one at a time, shared)
        alt new pair
            Gateway-->>Frontend: { access_token, refresh_token } (old one revoked)
            Frontend->>Gateway: GET /users/me again (new token) — once only
        else refused (400/401: revoked, 30 days unused)
            Frontend->>Frontend: clearAuth({ notice }) — signed out
            Note over Frontend: the Finance tab and the login screen show "Your session ended — please log in again."
        else no answer (offline, 5xx)
            Frontend->>Frontend: keep the session, the call fails
        end
    else older token, same user (already renewed)
        Frontend->>Gateway: GET /users/me again (current token) — once only
    else signed out, or another user
        Frontend->>Frontend: the call fails
    end
```

## Flow: Shabbat times on Home

```mermaid
sequenceDiagram
    actor User
    participant App as Frontend (Home)
    participant GPS as Device location
    participant Lib as src/lib/jewish-calendar (on the phone)

    User->>App: open app
    App->>GPS: request permission + position (locate)
    App->>Lib: calendarService.getShabbat(last known location, if cached)
    GPS-->>App: { latitude, longitude }
    App->>Lib: calendarService.getShabbat(location)
    Lib->>Lib: today in Israel → Friday → city custom → @hebcal/core (Israel rules)
    Lib-->>App: { candleLighting, havdalah, parasha, holidays, isNow } (times as ISO strings)
    App->>App: countdown + "in progress" from the device clock
    Note over App: after Havdalah passes → compute again for next Shabbat. No network.
```

## Flow: month on the Calendar tab

```mermaid
sequenceDiagram
    actor User
    participant App as Frontend (Calendar)
    participant Lib as src/lib/jewish-calendar (on the phone)

    User->>App: open Calendar tab
    opt no location asked for yet (opened straight to this tab)
        App->>App: locate
    end
    App->>Lib: calendarService.getMonth(location, year, month) (device's current month)
    Lib->>Lib: each day's Hebrew date, events, times
    Lib-->>App: { year, month, days } (times as ISO strings)
    App->>App: MonthGrid
    App->>Lib: getMonth for the month either side (preload)
    User->>App: swipe, or ‹ ›
    App->>Lib: getMonth for any month either side of it not loaded yet
    Note over App: months kept per place (~1 km), pruned to those near the month shown
```

## Flow: setting the candle-lighting reminder

Kept on the phone (`remindersSlice`, `candles` persisted) and fired as a local notification;
no network, no login. Planner and triggers: `services.md#frontend`'s "Reminder notifications".

```mermaid
sequenceDiagram
    actor User
    participant App as Frontend (Home, CandleReminder)
    participant Store as Redux (reminders, persisted)

    Store-->>App: candles { enabled, offsetMinutes } (offset 90 until saved)
    User->>App: bell → sheet → pick offset
    App->>App: "fires at" = Home's candle lighting − offset
    User->>App: Save
    App->>Store: saveCandleReminder(offset)
    Store-->>App: { enabled: true, offsetMinutes }
    App->>App: bell turns amber, sheet closes
    opt Turn off
        App->>Store: turnOffCandleReminder → enabled false (offset kept)
    end
    Store->>Store: reconcileReminderNotifications (see "reminder notifications" below)
```

## Flow: your own reminders on the Calendar tab

Kept on the phone (`customRemindersSlice`, `items` persisted); no network, no login. The sheet's choices:
`services.md#frontend`. Fired as local notifications, as in the candle-lighting flow.

```mermaid
sequenceDiagram
    actor User
    participant App as Frontend (Calendar, CustomReminderSheet)
    participant Store as Redux (customReminders, items persisted)
    participant Lib as src/lib/jewish-calendar (on the phone)

    App->>Store: setRemindersRange(month shown ± 1), on every month change
    Store->>Lib: selectDayReminders: each definition's days in range (cached per definition)
    Lib-->>App: { date: [rows] } → per-day counts on the grid, rows on DayCard
    User->>App: + (or tap a row) → sheet
    App->>Lib: nextDates(timing) as the timing changes → "Next" (up to 3 dates)
    User->>App: Save
    alt new, or "Every time"
        App->>Store: createCustomReminder / updateCustomReminder (checked, then one action)
    else "Only <day>" on a repeating one
        App->>Store: editCustomReminderDay: changed[day] = { title, hour, minute }, in place
    end
    alt a problem (title, limits, day it doesn't fall on, …)
        Store-->>App: rejected with the message, sheet stays open
    else saved
        App->>App: days recomputed for the changed definition, sheet closes
        Store->>Store: reconcileReminderNotifications (see "reminder notifications" below)
    end
```

## Flow: reminder notifications on the phone (Android)

```mermaid
sequenceDiagram
    actor User
    participant Mgr as ReminderScheduleManager / a reminder thunk
    participant Rec as reconcileReminderNotifications
    participant Plan as schedulePlan (+ src/lib/jewish-calendar)
    participant LN as localNotificationsService (expo-notifications)
    participant Android

    Mgr->>Android: registerBackgroundReconcile (task reminder-notifications, ~daily)
    Mgr->>LN: initNotifications: ensureChannel + getPermission (start, foreground)
    opt permission default — NotificationsPrompt (once a reminder exists) or the reminder sheet's Turn on
        User->>Android: allow notifications (requestPermission)
    end
    Mgr->>Rec: on start, foreground, a move of ~1 km (placeOf), a new language, Finance's reminder switch, time or cards, or after a change
    Android->>Rec: ~every 24 h while online, app closed or swiped away (WorkManager)
    Rec->>LN: ensureChannel ("Reminders")
    Rec->>Plan: planFor(state, now): candle lighting, your own, each card's statement day — 30 days + each one's next, at most 100
    Plan-->>Rec: [{ id, at, title, body, url }]
    Rec->>LN: listScheduled (ours: rem: ids)
    Rec->>LN: cancel ours not planned or changed, schedule the missing
    LN->>Android: exact alarms (re-armed after reboot or update)
    Android-->>User: notification at its time (app closed or not)
    User->>Android: tap
    Android-->>Mgr: watchTaps → data.url
    Mgr->>Mgr: router.navigate("/", "/calendar" or "/finance-check?card=")
```

## Flow: changing the language

On the phone only. Android applies right to left only when the app starts, so a change of
direction restarts the app. Details: `services.md#frontend`'s Settings screen.

```mermaid
sequenceDiagram
    actor User
    participant App as Frontend (SettingsScreen, LanguageCard)
    participant Store as Redux (language, persisted)
    participant Dir as layoutDirectionService
    participant Mgr as ReminderScheduleManager

    User->>App: English / עברית
    App->>Store: changeLanguage(code) → setLanguage
    Store-->>App: every screen re-renders in the new words (useTranslate)
    Store-->>Mgr: language changed → reconcileReminderNotifications (texts re-written)
    alt the direction changes (Hebrew ↔ English)
        App->>Store: setReopenSettings(true), then flushState (written before the restart)
        App->>Dir: setRTL (I18nManager.forceRTL)
        App->>Dir: restart (reloadAppAsync)
        Dir-->>App: app starts mirrored (or not)
        App->>Store: tabs layout finds reopenSettings → opens Settings, clears it
    end
```

## Flow: Android app update

No login, no Gateway. The registry is static files `apk`'s Caddy serves at `/apk/`, written by
`apk.js publish`.

```mermaid
sequenceDiagram
    actor User
    participant App as Android app (AppUpdateManager, UpdateSheet)
    participant Reg as apk (Caddy /apk/)
    participant Android as Android installer

    App->>App: on start: delete cached APKs at or below the installed versionCode
    App->>Reg: GET latest.json (on start, on return to foreground)
    Reg-->>App: { version, versionCode, url, notes }
    alt versionCode > installed
        App->>App: UpdateSheet opens (once per version), UpdateChip on Home
        User->>App: Update
        App->>Reg: GET the APK → cache/updates/(versionCode).part, progress + Cancel
        App->>App: rename to .apk (status ready)
        App->>Android: ACTION_VIEW content:// URI
        Android-->>User: install screen (first time: allow installs from this app)
    end
```

## Compose & build layout

`devops/docker-compose.yml` only lists what to `include:` (one `devops/<unit>/docker-compose.yml`
per unit: `apk`, `krakend` (Gateway), `users`, `keycloak` and `postgres` today), plus the shared `networks:`.
`docker compose up -d` starts all of them. One more include, `test-accounts`, is a tool, not a service:
its `tools` profile keeps `up` from starting it, and `node scripts/test-accounts.js` runs it
(`docker compose run --rm -T test-accounts`) to call `http://users:8001` on the stack's own network, so a change to
the network reaches the script with no edit there. Adding a backend
service means a new `devops/<service>/docker-compose.yml` and one more `include:` line — see
`.claude/agents/devops.md`; where its code and Dockerfile go is in `docs/plans/go-backend/plan.md`'s "The folders".

Restart policy, logging, and `env_file` live once in `devops/common.yml`'s `_defaults` service,
applied per-service via `extends:` (YAML anchors don't resolve across the split files, so that's not
an option here). Every service of the app stack extends it, so each one's logs rotate the same way
(json-file, 10 MB × 3). `apk`, `krakend`, `keycloak`, `postgres-init` and `test-accounts` reset `env_file`
(`!reset []`): the registry, Postgres' one-shot schema setup and the test-accounts tool need no
`backend/.env`, KrakenD has no secret, and Keycloak gets only `KEYCLOAK_USERS_SECRET`; the two one-shots also set `restart: "no"`.
`users` keeps it; so does `postgres`, which uses nothing in it. Compose won't start without the file.
A new service extends `_defaults` too.
`networks:` stays out of `common.yml` and per-service instead, since KrakenD, `users` and Keycloak, like anything that exports telemetry,
need `[personal-copilot, observability]` while `postgres` needs just
`[personal-copilot]` and `apk` none (Compose's default network).
A backend service gets two `env_file` layers in order: `backend/.env` (the shared base), then `devops/docker.env`
(container-network addresses) — later entries win.

**Postgres**: one instance, one database (`personal_copilot`, `POSTGRES_DB`), one schema per
table-owning service, which connects with the shared `DATABASE_URL` and writes only its own schema.
`devops/postgres`'s `postgres-init` is a one-shot container where each schema is created if missing, on
every `up` (idempotent; Postgres's own first-boot init scripts can't, once `devops/data/postgres`
exists). It creates `users`, and `keycloak`, which Keycloak fills itself. Adding a service with tables = add its schema there.

`devops/docker-compose.yml`'s `observability` network is declared `external: true` — the telemetry
stack (`devops/observability/`) owns it and must already be running before the app stack's
`up`, or it fails outright ("network observability not found"). `apk` doesn't join it. See root
`CLAUDE.md`'s "First run".

**Android app**: built outside compose. `node devops/android/apk.js build` builds
`devops/android/Dockerfile` (JDK 17, Android SDK command-line tools, Node 22) and runs `apk.js`
itself inside it (`devops/android` mounted read-only at `/tools`) over a read-only `frontend/`
mount, with Docker volumes caching the SDK (`pc-android-sdk`), Gradle (`pc-android-gradle`) and
npm, and the release key plus the built APKs in `devops/data/android/`. It bakes in, as
`EXPO_PUBLIC_*` values Expo inlines into the bundle at build time: the `frontend` version from
`version/versions.json` (also Android's `versionCode`), the build time,
`GATEWAY_PUBLIC_URL` from `devops/.env` (optional, HTTPS when set) and the registry the app checks
for updates — `APK_REGISTRY_URL` (env or `devops/.env`), else
`https://<GATEWAY_PUBLIC_URL's host>/apk/`, `apk`'s address as `devops/tailscale/serve.js`
publishes it; it refuses to build when neither is set. arm64 by default
(`ANDROID_ABIS=arm64-v8a,x86_64` → an `-emulator` APK). `node devops/android/apk.js publish`
copies a built APK into `devops/data/apk/` — directly, or via a `node:22-alpine` container when that
folder is root-owned — which `apk` serves at `/apk/`.

**Phone smoke tests**: outside compose too. `node devops/maestro/smoke.js` builds
`devops/maestro/Dockerfile` (JRE 17, adb, the Maestro CLI) and keeps one container running for the
whole run — its adb server holds the phone, over USB (`/dev/bus/usb`, privileged) or
`--device <ip:port>` (wireless debugging). It mounts adb's key from the home folder (the one the phone
already trusts), `frontend/maestro/` read-only as the flows and `devops/data/maestro/` for the
screenshots, and drives the already-installed APK; it installs nothing but Maestro's helper apps.

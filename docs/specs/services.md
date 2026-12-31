# Services

Gateway (KrakenD, `devops/krakend/`), `users` and `finance` (Go, `backend/`), Keycloak (`devops/keycloak/`), the Android app
(`frontend/`, with its calendar maths in `frontend/src/lib/jewish-calendar/`) and `apk`, the static APK registry. All but
the app run in the compose stack. The app calls Gateway to log in, from the Finance tab, from Account and from the hidden
Admin tab (see [frontend](#frontend)); everything else in it works without a backend. See `architecture.md` for the topology
diagram.

## gateway

[KrakenD CE](https://github.com/krakend/krakend-ce) (`krakend:3.0.7`, Apache 2.0): no code of ours, only
`devops/krakend/krakend.json`, with how-tos in `devops/krakend/README.md`. Its compose service is `krakend`; its role
and name everywhere else is `gateway`. It is the only backend service reachable from outside the Docker network,
on `127.0.0.1:8000` through `tailscale serve` (`architecture.md`'s "System topology"). HTTP only.

- **Routes:** each route is one endpoint in `krakend.json`, with the same method and path on Gateway and on the
  service it names (`http://users:8001`, `http://finance:8002`). Anything unlisted is a `404`, and a known path with the wrong method a `405`. `no-op` encoding passes the
  service's status and body through unchanged, and each endpoint lists the headers it forwards (`input_headers`):
  `Content-Type`, plus `X-User-Id` on routes behind login, and `Accept-Language` on `/finance/categories`. A `GET` passes its
  query string on as sent; `/finance/entries` passes only `month`.
  - `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/account` and
    `DELETE /auth/account`, to `users`. No token check: each carries its own proof (a password or a refresh token).
  - `GET /users/me`, `PATCH /users/me` and `PUT /users/me/location` (token checked), to `users`.
  - `/finance/ping`, `/finance/cards`, `/finance/categories` and `/finance/entries`, with the methods in
    [finance](#finance)'s table (token checked), to `finance`.
- **The token check:** KrakenD's JWT validator checks that Keycloak signed the access token (RS256): the signature, the
  issuer, `exp` and `iat`, so a token "issued in the future" is refused too. No token, or a bad or expired one, is a `401`
  with an empty body. It fetches Keycloak's public keys when it needs them and keeps them for 15 minutes; while it has none
  and Keycloak is down, every token is a `401`.
- **Timeouts:** the `/auth/` routes wait 20 s for `users`, the others KrakenD's default 2 s. A service that's down or too slow
  is a `500` with no body, which the app reads as "out of reach"; a service's own `500` has one.
- **User identity for internal services:** a route behind login sets `X-User-Id` from the token's `sub`
  (`propagate_claims`), replacing any `X-User-Id` the client sent. Open routes never pass the header on, and no
  route passes on `Authorization`. An internal service can trust the header because only Gateway can reach it.
- **`GET /admin/status`:** admins only. The token must carry `role: admin` (`roles_key`/`roles`), so a user gets a
  `403`.
  - KrakenD asks `users` and `finance` for `/health` with a 3 s timeout and merges the answers under each service's
    name. A static block adds Gateway's own entry, with its version from `version/versions.json` (flexible config,
    `FC_ENABLE`), and the list of services expected.
  - A service that doesn't answer is left out of the result (`X-KrakenD-Completed: false`), and the app shows it as
    down (`frontend/src/features/account/utils/systemStatus.js`). For example, with `finance` down:

  ```json
  { "expected": ["users", "finance"],
    "gateway": { "status": "ok", "service": "gateway", "version": "1.0.0" },
    "users": { "status": "ok", "service": "users", "version": "0.4.0", "builtAt": "…", "startedAt": "…" } }
  ```
- **Rate limits** (per client IP, in memory): 5 a minute on `register`, `login`, `refresh` and `account` (both
  methods), and 100 a minute on each other route.
  - KrakenD CE has no limit across all routes; that's Enterprise-only.
  - Over the limit is a `429` with an empty body.
  - The client IP is read from `X-Forwarded-For` only when the request comes from loopback or a private network
    (`trusted_proxies`). That's safe because the port is published on `127.0.0.1` alone, so every connection is
    `tailscale serve` or a container; see `architecture.md`.
- **No test accounts:** `POST /auth/register`'s `email` and `POST /auth/account`'s `newEmail` may not end in
  `.test` (KrakenD's JSON Schema validator): such a request is a `400` with an empty body and goes no further. Such an
  email is a test account's, which only `scripts/test-accounts.js` may make, by calling `users` from inside the Docker
  network (`devops/test-accounts/`).
- **No request-size limit:** that's Enterprise-only in KrakenD, so each service has to set its own.
- **No CORS headers:** the app is native, so CORS doesn't apply to it.
- **Errors:** a service that's down or missing gives a `500` with an empty body.
- **Health:** `/__health`, used by the compose healthcheck.
- **Telemetry:** traces and metrics go to the Collector as `gateway`; its logs go to stdout only.
- **Usage stats** to KrakenD's makers are off (`USAGE_DISABLE=1`).
- **Test:** `scripts/krakend.test.js` (host, no Docker) applies the safety rules above to every endpoint in
  `krakend.json`.

## users

Go, `backend/users/`, port 8001 on the Docker network only. Login, accounts and profiles: a facade over
[Keycloak](#keycloak), so the app keeps its own login screens and never sees Keycloak. Its variables are in
[docs/users/environment.md](../users/environment.md).

| Route | Body | Answers |
|---|---|---|
| `POST /auth/register` | `email`, `password`, `firstName?`, `lastName?`, `phone?` | `201` tokens · `409` email taken |
| `POST /auth/login` | `email`, `password` | `200` tokens · `401` |
| `POST /auth/refresh` | `refresh_token` | `200` tokens · `401` used, expired or unknown |
| `POST /auth/logout` | `refresh_token` | `204`, also for an unknown one |
| `POST /auth/account` | `email`, `currentPassword`, `newEmail?`, `newPassword?` | `200` tokens · `400` neither sent · `401` · `409` |
| `DELETE /auth/account` | `email`, `currentPassword` | `204` · `401` |
| `GET /users/me` | — | `200` profile · `404` |
| `PATCH /users/me` | any of `firstName`, `lastName`, `phone`; `null` clears one | `200` profile · `400` nothing sent · `404` |
| `PUT /users/me/location` | `lat`, `lon` | `200` profile · `404` |
| `GET /health` | — | `200` `{ status, service, version, builtAt, startedAt }` |

- **Tokens** are `{ access_token, refresh_token }`, Keycloak's own. **A profile** is `{ firstName, lastName, phone, location }`,
  with `location` as `{ lat, lon, updatedAt }` or `null`.
- **Who's asking:** `/users/me*` takes the user from `X-User-Id`, which Gateway sets. `/auth/*` carries its own proof.
- **Errors** are `{ statusCode, message, error }`. A body that breaks a rule is a `400` with a list, one sentence for each
  problem. The app finds its own words by the text of `Invalid email or password`, `Email is already registered` and
  `Account not found` (`frontend/src/features/account/utils/errorKey.js`), so those stay word for word.
- **Rules:** a password has at least 8 characters. A name is 1 to 100 English or Hebrew letters with single spaces, a phone
  is in international format. Fields that aren't listed are ignored, and named on the trace.
- **When Keycloak or Postgres is down**, the answer is a `500`, never a `401`: a `400` or `401` from `/auth/refresh` signs the
  app out.
- **Two systems hold an account,** Keycloak and `users.users`:
  - Register undoes everything if a later step fails.
  - Delete removes our data first, then the account, so one that stopped halfway can be repeated.
  - Login makes the row if it's missing.
  - A new email or password is saved inside a transaction that holds the user's row. Two devices changing the same account
    take turns: the second one's password or email is checked again and, if no longer right, gets the `401`.
  - A new password ends every session before it's saved, so a crash can't leave old ones open, and again after, for a login
    in between. If the sessions can't be ended, it isn't saved. If it's then refused (the new email is taken), they have
    ended all the same.
  - A change goes on to its end when the caller hangs up.
- **A new password** ends every other session at its next refresh. **A new email** alone ends none. Both sent together are
  saved together or not at all.
- **Admins:** nobody is made one automatically, and Register always makes a `user`. `node scripts/admin.js add <email>`, on the PC,
  makes an existing account an admin, through a command in this service's container (`/service set-role`), not a route. The
  account gets the role with its next access token.
- **Data:** the schema `users`. `users.users` (Keycloak's id, `is_test`, `created_at`) is what other services' tables
  reference, with `ON DELETE CASCADE`; `users.profiles` has the details. Emails, passwords and roles are only in Keycloak.
  `is_test` marks an account whose email ends in `.test`.

## finance

Go, `backend/finance/`, port 8002 on the Docker network only. It keeps the Finance tab's cards, categories and
entries; the totals, photos and the monthly check come with [`docs/plans/finance/plan.md`](../plans/finance/plan.md)'s next
stages. Its variables are in [docs/finance/environment.md](../finance/environment.md).

| Route | Answers |
|---|---|
| `GET /finance/ping` | `200` `{ ok: true, userId }`, from `X-User-Id` · `401` without it |
| `GET /finance/cards` | `200` your cards, the most recently used first: the card of the newest entry added; never used ones last, oldest first |
| `POST /finance/cards` `{ cardLast4 }` | `201` the card, billing day 10 · `409` you have it |
| `PATCH /finance/cards/{id}` `{ billingDay }` | `200` the card |
| `DELETE /finance/cards/{id}` | `204`; its entries keep its digits |
| `GET /finance/categories` | `200` every category in order, archived ones too. A new user's first ten are made here |
| `POST /finance/categories` `{ name, icon }` | `201` the category, last · `409` an active one has the name |
| `PATCH /finance/categories/{id}` `{ name?, icon?, archived? }` | `200` the category · `409` as above, restoring one too |
| `GET /finance/entries?month=2027-01` | `200` the month's entries, the latest day first, in a day the last added first |
| `POST /finance/entries` | `201` the entry; the same `clientId` again answers the entry already made |
| `PATCH /finance/entries/{id}` | `200` the entry; only what's sent changes, and the whole must still keep the rules |
| `DELETE /finance/entries/{id}` | `204`; it's hidden, not erased |
| `GET /health` | `200` `{ status, service, version, builtAt, startedAt }` |

Every `/finance` route is a `401` without `X-User-Id`; a broken rule is a `400` with a sentence for each; another user's id, an
unknown one, or anything that isn't an id is a `404`. The JSON of a card, a category and an entry is written at the top of
`frontend/src/features/finance/services/financeApi.js`.

- **An entry's rules** (`backend/finance/models/entry.go`):
  - the amount is whole agorot, above 0; `direction` says which way the money went;
  - the day isn't after today in Israel;
  - `cardLast4` is sent only when paid by card, and is one of your cards. An edit may keep a card since removed;
  - the category is yours, and not archived for a new entry;
  - the description may be empty, up to 100 English or Hebrew letters, digits and `-`, with single spaces.
- **A new user's categories** are in Hebrew when `Accept-Language` starts with `he`, else in English. From then on they're the
  user's own.
- **Data:** `cards`, `categories` and `entries` in the schema `finance`, over its own database user, `finance`. That user can reference `users.users(id)`, so a table's
  `ON DELETE CASCADE` works, but it can't read or change any other schema. `postgres-init` makes the user and the schema; a `users`
  migration gives the reference.

## keycloak

[Keycloak](https://www.keycloak.org) (`quay.io/keycloak/keycloak:26.8.4`): no code of ours, only the realm
`personal-copilot`, `devops/keycloak/personal-copilot-realm.json`; how to change it is in `devops/keycloak/README.md`. It
keeps accounts, passwords and sessions, and signs the access tokens. `users` calls it, and
Gateway checks tokens with its public keys. No published port: only the Docker network reaches it, at
`http://keycloak:8080`.

- **Accounts:** an email (also the username, unique in any case), a password of at least 8 characters, and `role`: `user`
  unless set, or `admin`. Only the admin API can set any of them. Nobody can register with Keycloak directly.
- **Tokens:** `POST /realms/personal-copilot/protocol/openid-connect/token`, with the `users` client's secret.
  - The access token is RS256 and lasts 15 minutes. It carries `sub` (the account's id), `email` and `role`, each one
    string. Its issuer is `http://keycloak:8080/realms/personal-copilot`, and the public keys are at
    `/realms/personal-copilot/protocol/openid-connect/certs`.
  - The refresh token lasts 30 days and is replaced at each use. The same one works once more, for a phone that lost the
    answer, until its replacement is used; after that, sending it ends its session.
- **The `users` client** is the only one with a secret, `KEYCLOAK_USERS_SECRET` (at least 32 characters, or Keycloak
  won't start). It can manage users and nothing else.
- **No admin account and no web pages:** the admin and account pages are off.
- **Data:** the schema `keycloak` in `personal_copilot`, which Keycloak creates its own tables in. Sessions are there too,
  so a restart logs nobody out.
- **Memory:** limited to 1.25 GB; it uses 600 to 800 MB.
- **Health:** `/health/ready` on its port 9000, used by the compose healthcheck.
- **Telemetry:** traces go to the Collector as `keycloak`, which removes the emails Keycloak puts on them. Its logs go to
  stdout only, and a failed login's line there has the email that was typed.
- **Test:** `scripts/keycloak.test.js` (host, no Docker) checks these rules in the realm file.

## frontend

Expo Router app, built only as an Android APK (`node devops/android/apk.js build`). Login is optional app-wide, not a gate on the whole app: `(tabs)` routes are
reachable while signed out, and `(auth)/login`/`(auth)/register` each add a "Continue without
logging in" link (routes to `/`) for whoever lands there without wanting to authenticate.

The root layout (`app/_layout.js`), inside the Redux `Provider` and `PersistGate`, renders
`ThemedStatusBar`, the router's `Stack`, then the app-wide `AuthGate` (the session, below),
`ReminderScheduleManager`, `OutboxSender`, `NotificationsPrompt` and `AppUpdateManager` (each described below).
Login is needed by the Finance tab and Account (and the hidden Admin): `FinanceTab` shows the
month logged in, else `RequireAuthNotice` (screen 9: why, Log In, Register). The entry
(`frontend/index.js`) loads `src/shared/device/notificationDisplay.js` (the foreground
notification handler: a reminder due with the app open shows as a banner too) and
`src/store/backgroundTasks.js` before the app, since Android can start the JS with no app at all.

The tabs are a swipeable row (`SwipeTabs` over `TabPager`, `(tabs)/_layout.js`): drag sideways
anywhere on a screen to the next or previous tab in the bar's order — the screen follows the finger,
past a quarter of the width or a flick slides on in 250 ms, otherwise it springs back, and past the
first or last tab it only stretches a little. A tap on the bar runs the same slide (a jump of more
than one tab starts from the tab next to the target). A drag starting within 20 dp of either side is
left to Android's back gesture; on the Calendar, a drag on the month grid moves months instead
(`SwipePager` blocks the tab pan). A tab mounts when it's shown or next to the one shown, then stays
mounted. The bar and the swipe order are Home, Calendar and Finance, each topped by `TabTitleBar`
(`src/shared/components/composite/`: the tab's name, and a round gear that pushes `/settings` — the
app-frame plan's look B; beside the gear, `AccountButton`: your initial, opening `/account`, or a
guest's person icon opening `/login`). Admin is `hidden: true` in `TABS`, left out for everyone, and
its route opens only from a direct link (`/admin`), drawn over the row with the swipe off. In Hebrew the bar and the swipe keep the English
order (Home on the left, a drag to the left goes to the next tab — `CustomTabBar` and `TabPager`
are laid out `direction: 'ltr'`); each screen inside is mirrored.

- `settings` (`app/settings.js`, `src/features/settings/`) — a screen over the tabs (`BackButton`),
  opened by each tab's gear: `LanguageCard` (English / עברית, presentational; the screen dispatches
  `changeLanguage`), `ThemeCard`, `NotificationsCard` (see Notifications below) and `VersionInfo`. `languageSlice` (`src/shared/i18n/`,
  `{ code: 'en' | 'he' }`, persisted, English on a new install): `changeLanguage` saves the pick,
  waits for it to be written (the store's `flushState`, a thunk extra argument), then, if the
  direction changes, `layoutDirectionService` sets Android's `I18nManager.forceRTL` and restarts the
  app with `expo`'s `reloadAppAsync()` — Android applies right-to-left only at start. Before the
  restart it saves `reopenSettings`; the tabs layout, finding it at start, opens Settings and clears
  it, so the restart lands back where the change was made. Every screen — login,
  Account and Admin included — and the notifications take their words from `src/shared/i18n/`
  (`en.js`, `he.js` — the same keys; `useTranslate()` → `translate(key, vars)` in the saved
  language, `translateIn(code, key, vars)` outside React), and every date is put together by
  `src/shared/i18n/format.js` in the chosen language (month and weekday names from the
  dictionaries; times, numbers and ₪ the same in both). A server's error message is never shown
  (see "Logging in" below); the service names on Admin (Gateway, Users, Finance) are in English in both; text the user
  types may be in either language or both. Bidi rules (marks, isolates) and what Android doesn't
  mirror: `.claude/agents/frontend.md`.

- `(tabs)/index` (Home — the landing tab, no session required: live clock, today's Gregorian date,
  and today's Hebrew/Jewish date ("22 Cheshvan 5787"; in Hebrew in letters, "כ״ב בחשון תשפ״ז")
  via `@hebcal/hdate`, chosen over `Intl`'s `'he-u-ca-hebrew'`
  calendar extension because Hermes's bundled ICU data isn't guaranteed to include non-Gregorian
  calendar tables on-device — see `frontend/README.md`). Under the clock, `ShabbatSection` shows the current/next Shabbat for
  the device's location: a label (holiday or parasha, or "Shabbat Shalom" while it's in progress),
  candle lighting and Havdalah with their dates, and a countdown to whichever comes next. "In
  progress" and the countdown are computed from the device clock against the two returned times
  (`calendarService.getShabbat`, computed on the phone from `src/lib/jewish-calendar` — no network,
  so it works offline; times as ISO strings — see [Calendar maths](#calendar-maths)).
  - When it computes: on Home's first mount (`locate()` for a fresh GPS fix; the persisted
    last-known location is used meanwhile), when the fix arrives, when Havdalah passes (next
    Shabbat, same location), and on Retry. Switching tabs or returning from the background doesn't
    refetch.
  - `locationSlice` persists only `coords` (`{ latitude, longitude }`) and `calendarSlice` persists the last `shabbat` response, so Home still shows
    times offline. Location refused → "Location is off" + Retry (or, with a cached result, a
    "using your last known location" note).
  - **Candle-lighting reminder** — `CandleReminder`, passed as `ShabbatSection`'s `footer` (shown
    only while there are times): a bell pill reading "Remind me before candle lighting", or, while
    on, "Reminder · 1h 30m before" (amber); no login needed. It opens a `BottomSheet` whose private form starts on
    the saved offset (90 min until one is saved): hours 0–23 and minutes in steps of 5
    (`Stepper`), presets 30m / 1h / 1h 30m / 2h / 3h, and "Every Friday · fires at HH:MM this
    week" — Home's candle lighting minus the offset ("first one next week" if that's already
    past); "We'll schedule it once we know your location" for the saved offset while the phone has
    no `location.coords`. Unless notifications are allowed (`permission` `granted`), a nudge says
    the reminder won't arrive here, with Turn on (`enableNotifications`) while Android can still
    ask, Open settings (`openNotificationSettings`) once it's `denied`, nothing when unsupported.
    Save (`saveCandleReminder`) and Turn off (`turnOffCandleReminder`, shown only
    while on) are local and close the sheet. Closing the sheet drops an unsaved offset. Each change
    reschedules its notifications (see Reminder notifications below).
- `(auth)/register` — email and password, plus optional first name, last name and phone
  (`ProfileFields`, shared with `ProfileCard`). Names accept English and Hebrew letters only, with
  single spaces between words — `sanitizeName` in `src/shared/utils/validation.js` drops anything else
  (digits, punctuation, niqqud, other alphabets) as it's typed; the server must enforce the same (`contract.md`). Phone is a country dropdown (`PHONE_COUNTRIES` in
  `src/features/account/utils/phone.js`, Israel only today) plus a digits-only local number, validated with
  `libphonenumber-js` and sent as E.164; its error shows once the field is left (or on submit).
  Blank optional fields are left out of the request.
- `(tabs)/calendar` — no session required: a month grid (`MonthHeader`, `WeekdayRow`, then
  `MonthGrid` pages in `SwipePager`; `MonthStatus` under it when location or the month fails;
  presentational) for the device's location (`calendarSlice.fetchMonth` → `calendarService.getMonth`,
  computed on the phone like Home's times; not persisted). Opens on the device's current month. A sideways drag moves the month with the
  finger (vertical still scrolls); let go past a quarter of the width or with a flick and it slides
  on (~250 ms), else springs back; a held drag runs through as many months as it covers, the title
  following the month mostly in view; ‹ › run the same slide, and quick taps add up. A "Today"
  pill in the header, shown whenever another month or day is in view, slides back to this month (a
  far jump starts one month short and slides one) and selects today. The month landed on is fetched
  first, then the one either side (`calendarSlice.loadMonthsAround`), so a swipe lands on a month
  already filled in (drawn complete, no fade; `SwipePager` keeps two built either side, the
  header's Hebrew title follows the month in view); one not loaded yet shows its day numbers
  (`placeholderDays`) and only then do its Hebrew dates and dots fade in when it answers. Fetched months are kept by month for the current place
  (location rounded to ~1 km; a move clears them), each fetched once, pruned to those near the
  month shown. Weeks start on
  Sunday; each day shows its date, its Hebrew day, and a dot — `error` color for a fast, `accent`
  for any other holiday; Friday and Saturday dates in `pending` (amber), today outlined (and
  "today" in its accessibility label). Under the title: the Hebrew months the month spans and the
  year it ends in. Opened straight to this tab, it asks for the location itself (Home normally
  does); location refused → "Location is off" + Retry, as on Home; location or month failing →
  "Couldn't load this month." + Retry. Below the month, `DayCard` (presentational) shows the selected
  day — today on opening, the 1st after ‹ ›, or the day tapped (filled `accent`): its weekday and
  date, Hebrew date, its events' names in English and Hebrew (else Shabbat / Erev Shabbat / the
  weekday), Today / Yom Tov / Fast chips, Saturday's parasha, and its times (candle lighting in
  `pending`; a fast starting with candle lighting is one row, "Candle lighting · fast begins"),
  or "No candle lighting or fast times"; dimmed while a swipe is between months.
  **Your reminders** (no login needed): kept on the phone — `customRemindersSlice`'s `items`, each a
  definition `{ id, title, hour, minute, repeat, calendar, start, skipped, changed }` — `changed`
  maps a day (`YYYY-MM-DD`) to its own `{ title, hour, minute }` (`{}` on create; create and update
  can't set it). On every month change
  the tab sets `range` (`setRemindersRange`) to the month shown ± `PRELOAD` (1, exported by
  `calendarSlice`; `remindersRange` in `src/features/reminders/utils/customReminders.js`), and the
  `selectDayReminders` selector works out each definition's days in it
  (`src/features/reminders/utils/occurrences.js`, over `src/lib/jewish-calendar`'s
  `ReminderOccurrences`, Israel time; cached per definition, so a change recomputes only that
  one) as `{ date: [{ id, title, hour, minute, reminder }] }`, sorted by time — on a changed day
  the row has that day's title and time; `reminder` is always the series. A day's count shows in amber under its dot (`99+` past 99; the
  count line only in a month that has some, so plain months keep their height), and the card lists
  "Your reminders" with the total, the first 3 by time and "+N more · Show all", which opens
  `RemindersSheet`: all of them grouped by hour, each hour's header pinned, in a virtualized list
  scrolling inside the sheet (only its grab bar drags it). Each row shows the title, how it repeats
  ("Monthly · the 8th (Hebrew)") and its time; a once-reminder whose time (the row's) has passed
  in Israel time (`isDone`, `Asia/Jerusalem`) is dimmed "Done · …". The tab's `now` ticks once a minute, so
  a reminder dims while the tab is open and "today" moves on after midnight. A floating + (`FloatingButton`, base/buttons) adds a reminder on the selected day. Tapping a row
  (card or sheet) opens the same `CustomReminderSheet` (composite, a `BottomSheet`) as "Edit
  reminder" with Delete, filled with that day's values on a changed day. The sheet: a title (`titleProblem`, 60
  max; curly quotes straightened as typed, `straightenQuotes`), the start date with ‹ › and its Hebrew date, hour and 5-minute steppers, Once / Daily /
  Monthly / Yearly, Gregorian or Hebrew for monthly and yearly (each choice showing the day it
  means), notes for dates some months or years lack (`oddDateNotes`), and a summary with the next
  3 dates (`nextDates` in `occurrences.js`, recomputed as the timing changes). Changing or
  deleting a repeating reminder asks "Only <day>" — delete → `skipCustomReminderDay` for the
  tapped day (dropping its `changed` entry); edit → `editCustomReminderDay`: sets
  `changed[day]` to the new title and time, in place (again for the same day overwrites it; the
  series' own values remove the entry) — or "Every time" (`updateCustomReminder` /
  `deleteCustomReminder` on the series; an update drops the tapped day's `changed` entry — the
  form started from its values — and those on days the new rule no longer falls on). An edit that changed the date, repeat or calendar offers
  only "Every time", since those are the series'. Deleting a once-reminder asks Keep / Delete.
  Each thunk saves with one plain action (ids from RTK's `nanoid`, titles trimmed, `calendar`
  `gregorian` unless given, `skipped` sorted without duplicates); the only checks are the title
  (`titleProblem`) and at most 300 reminders — the sheet's controls can't produce anything else —
  and a failed one rejects with a dictionary key the sheet shows in the chosen language (`error`).
  An id that's gone does nothing. Saving selects the reminder's start day when it's in the month
  shown. `customRemindersSlice` persists only `items` and isn't reset on sign-out
  or account deletion. Each change reschedules the
  notifications (see Reminder notifications below).
- `(tabs)/finance` (`src/features/finance/`) — needs login: logged out, `FinanceTab` shows `RequireAuthNotice`. Every Finance screen's data
  comes from `financeSlice` over `finance/services/api.js`: the entries, categories and cards are the `finance` service's, and the
  month's totals are added up on the phone from its entries. **Photos and the monthly check are still examples** — a fake API
  in the app, over data kept in memory until it reloads (October 2026 as on the design canvas linked from
  `docs/plans/finance/plan.md`; how it behaves is `EXPO_PUBLIC_FAKE_API`, `docs/frontend/environment.md`): answering one of its
  charges makes no real entry. The month is loaded on opening, on ‹ ›, by pulling
  down and by Retry; the add sheet picks one of your cards (or "+ Another card" adds one) and its Save
  creates the entry on the server (its photos — from the phone's camera or gallery (`expo-image-picker`; the camera permission is asked on
  first use — refused, a notice under Camera / Gallery opens Android's settings — the microphone blocked; each shrunk
  at once to a ~1600 px JPEG with no EXIF, so no location) — are kept in the app's storage and sent after their entry,
  one at a time with a ring filling to its %: waiting for the server, or refused with Try again; their × deletes one, sent
  or not; the list row counts them, "3 pics · 1 wait · 1 fail"). A Save, Edit or Delete the server doesn't answer waits in an outbox kept on
  the phone (`financeSlice`'s `outbox`, persisted), shown at once as "not sent", and is sent on start, back in the
  foreground and every minute (`OutboxSender`) — once: one send at a time, a new entry with its `clientId`; the tab's
  notice says the server is out of reach, or counts what still waits (a login that ended, too many calls or a server error keep it
  waiting too); a change the server refused (a 4xx) is "not saved" in
  red with its own notice, and its entry says why with Edit it and Try again. Your categories and cards are kept on the phone too, so an entry can be added with
  the server out of reach since the app started. All of it is one account's: logging out empties the tab, and what still waits is
  kept for that account only, sent once it logs in again. The monthly check goes through the fake: the statement sent, followed while it's
  read, its charges answered (Yes, Neither and each answer sent at once — out of reach, nothing changes and it says so); so do the
  settings' cards (billing day on every tap, add, remove) and the categories screen (rename, add, archive, Restore), asked again on
  opening — a change the server didn't take says so. The reminders' one switch and time are kept on the phone (`financeSlice`'s
  `reminderSettings`, persisted) with a copy of your cards (`reminderCards`: digits, issuer, billing day — refreshed whenever
  they load or change), which the phone schedules the statement day below from. The
  tab: ‹ month › (none after the current one), the banner of the newest statement waiting for review (asked whenever the tab shows; on
  the month it covers), "Loading…" or why the month
  can't load (the server out of reach, an error) with Retry, the "can't reach the server" notice after a
  failed refresh, "Spent this month" by category, and the month's entries with
  search, category chips, a filter sheet and a sort (cleared on another month or leaving the
  tab); the + opens the add sheet. Screens on the root `Stack`, each a route file rendering
  finance's screen: `/finance-entry?id=` (an entry's details, photos, Edit in the same sheet,
  Delete), `/finance-check` (the Monthly check pill: the card — `?card=`, a statement-day reminder's, starts on it — upload a file or paste text) →
  `/finance-reading?id=&source=` (the statement asked every second while it's read: the steps, or an error with what to do —
  Try again when the LLM was out of reach) → replaced by `/finance-review?id=` (also the banner's: "Is this yours?" questions, then the charges not
  reported, each answered in the sheet in turn; nothing left → the month closed, where its button
  and Android's back both go to `/finance`), `/finance-settings` (the header's icon: billing day
  per card, one reminders switch and time) → `/finance-categories` (rename, add, archive,
  restore). Components, props and rules: `.claude/agents/frontend.md`.
- `account` (`app/account.js`) — a screen over the tabs (`BackButton`), opened by `AccountButton`:
  who you are (your initial, name from the profile when loaded, email from the token), then four cards (`src/features/account/components/`): `AccountCard` (email; edit email/password via `POST /auth/account` — the
  `updateAccount` thunk), `ProfileCard` (name and phone; fetches
  `GET /users/me` on mount, saves via `PATCH /users/me`, an emptied field sent as `null`),
  `LogoutCard` (confirmed in place; `authSlice`'s `logOut`, which also revokes the refresh token
  with a best-effort `POST /auth/logout` — offline, the device still signs out), `DeleteAccountCard` (asks for the password, then
  `DELETE /auth/account` via `authSlice`'s `deleteAccount`, which signs out on success). Each card
  holds its row and its edit/confirm form as a private component in the same file, so Cancel drops
  whatever was typed. The cards render only while signed in, so signing out unmounts them — every
  form starts closed for the next session; Log out or Delete account here goes back to the tab,
  where the button is the guest's again. No tab is `requiresAuth: true` today (`(tabs)/_layout.js`'s
  `TABS`), but the guard stays for one. A press on a `requiresAuth` tab in
  `CustomTabBar`, or a swipe onto it (it springs back), while signed out shows `ConfirmModal`
  ("Log in to view <tab>?") instead of navigating; a direct hit on a route that needs login (deep link)
  bypasses that entirely, so `AccountScreen` calls `useRequireAuth()` on mount and renders
  `RequireAuthNotice` in that case — both are generic (`src/features/account/hooks/`, `src/features/account/components/`),
  reusable by any future `requiresAuth` tab, not Account-specific. Settings' `VersionInfo`
  (`base/feedback/`): "Personal Copilot <frontend version>" and "built <date>" from
  `src/shared/config/version.js` — "dev", and no date, when not built by `apk.js build`
  (see [Versions](#versions)).
- `(tabs)/admin` — hidden (direct link only, see above); admins only: `requiresRole: 'admin'` in
  `TABS` would leave it out of the bar and the swipe order for everyone else, and the screen checks again (`useRequireAuth`, `useHasRole('admin')`) for a direct
  link, showing `RequireAuthNotice` otherwise; Gateway checks the role too (`role: admin`).
  `SystemStatus` lists `GET /admin/status` (`adminSlice.fetchSystemStatus`, not persisted, reset on
  sign-out): each service up/down with its version, build time and uptime (Gateway: its version only). Refreshed on every
  visit, by its button and by pull; then `VersionInfo`.
- **Notifications** — `notificationsSlice` is this phone's permission to show the reminders it
  schedules itself (see Reminder notifications below): Android's notification permission, with no
  account involved and nothing registered with a server. State `{ permission, ready, busy,
  promptDismissed }` — `permission` is `'unsupported'` (the channel failed, or not Android),
  `'default'`, `'granted'` or `'denied'` (only once Android won't ask again: Android 13+ asks twice
  at most; below 13 notifications are allowed unless turned off in settings); `ready` once
  `initNotifications` has run; `busy` while Android's prompt is open. Only `promptDismissed`
  persists — the permission is read from Android on every start. The I/O is
  `localNotificationsService` (`ensureChannel`, `getPermission`, `requestPermission`,
  `openSettings`).
  - `initNotifications` creates the "Reminders" channel and reads the permission.
    `ReminderScheduleManager` (`app/_layout.js`) dispatches it at start, and its
    `watchNotificationPermission` re-runs it on every return to the foreground
    (`appStateService.watchForeground`) — the permission is changed in Android's settings, outside
    the app. `NotificationsCard` also re-runs it on mount.
  - `enableNotifications` shows Android's "Allow notifications?" and stores the answer;
    `openNotificationSettings` opens the app's page in Android's settings. Turning notifications
    off is Android's setting, not the app's.
  - `NotificationsPrompt` (`features/reminders`, rendered once in `app/_layout.js`, so it opens
    over any tab, signed in or not): a one-time "Turn on notifications?" `ConfirmModal` ("Get your
    reminders on this phone, even when the app is closed."), shown only when needed — a reminder
    exists (the candle-lighting one is on, the user has one of their own, or Finance's are on with a card in
    `finance.reminderCards`), `ready`, `permission`
    is `default`, and the prompt hasn't been answered on this device (`promptDismissed`). Turn on → `enableNotifications`; either answer sets `promptDismissed`
    (`dismissNotificationsPrompt`). Afterwards the candle reminder's nudge and Settings' card
    still offer it.
  - `NotificationsCard` (Settings): a switch showing the permission (on = `granted`). Switched on
    while `default`, it asks Android; any other change opens Android's settings. `denied` adds a
    warning `Alert` with Open settings; the switch is disabled while unsupported or busy.
  - Log Out and account deletion leave notifications alone: the reminders and their notifications
    belong to the phone, not the account.
- **Staying signed in** — the 15-min access token is renewed with the 30-day refresh token
  (`authSlice.refreshSession` → `authService.refresh`, `POST /auth/refresh`; each use rotates the
  pair), so an app opened at least once in 30 days stays signed in. One renewal at a time:
  concurrent callers share the one in flight (a refresh token forgives only one repeat), and at
  most one starts per 30 s (`RENEW_RETRY_MS` — the route is rate-limited). A renewal that
  fails with a `5xx` keeps the session. `authorizedFetch`
  (every signed-in HTTP call) renews before sending when its token has already expired. 
  `AuthGate` (mounted by `app/_layout.js`) also renews a
  minute before expiry (`RENEW_BEFORE_EXPIRY_MS`) and on `AppState` `active` when due
  (`renewSessionIfDue`), retrying one the server didn't answer 30 s later. And on a `401`:
  it passes the rejected token to the handler set with
  `setUnauthorizedHandler` (`src/store/index.js`) — the current token → `refreshSession`; an
  older one → the current token if it's still the same user's — and retries that call once with
  the token it resolves with, never more.
- **Logging in** — the tab's Log In and Register push `/login` and `/register`; their links to each
  other replace one with the other, so once logged in `AuthGate` goes one step back, to the tab
  that asked (Home when login was opened directly). Gateway's own `429` (5 tries a minute) has no
  body: `errorKey` (`utils/errorKey.js`) words it as "Too many tries — wait a minute and try
  again." It gives every failed account, profile or admin call a dictionary key — by the server's
  exact message, else "no connection" or "something went wrong" — so an error is always in the app's language.
- **Session ended** — only a refresh the server refuses (`400`/`401`: revoked by Log Out, account
  deletion or a password change elsewhere, or 30 days unused) signs out:
  `clearAuth({ notice: SESSION_ENDED_NOTICE })`. Offline, a `5xx` or `429` keeps the session.
  `RequireAuthNotice` (the Finance tab logged out) and the login screen show it as a warning
  `Alert`; nothing opens login for it, so Home and Calendar never ask. The notice (not persisted) is
  cleared by Register, "Continue without logging in", unmounting login, and a successful
  login/register. Log Out signs out with no notice (it waits for a renewal in flight, then revokes
  the current refresh token). Other errors (e.g. `500`) keep the session.
- `profileSlice` (`{ profile, status, error }`) isn't persisted; it's fetched when
  `ProfileCard` mounts, and reset on `clearAuth` and a successful
  `deleteAccount` so one user's profile is never shown to the next.
- `remindersSlice` (`{ candles, candleFirings }` — `candles` is `{ enabled, offsetMinutes }`,
  starting `{ enabled: false, offsetMinutes: 90 }`, never `null`; `candleFirings` see "Reminder
  notifications" below) persists both and isn't
  reset on sign-out or account deletion. Turning off keeps the offset, so the sheet reopens on it.
- **Reminder notifications** (Android only — the plain `localNotificationsService.js`, which Jest's
  default platform resolves, does nothing). Every kind of reminder fires as exact local alarms the phone schedules
  itself (`src/shared/device/localNotificationsService.android.js` over expo-notifications: a date
  trigger in the "Reminders" channel, `reminder-alerts`, which it also creates — `ensureChannel`:
  high importance, the phone's notification sound and a vibration, the ringer mode deciding; it
  deletes the older `reminders` channel, and the reconcile redoes what was scheduled on it, marked
  `stale`). `reminders/utils/schedulePlan.js` is the pure planner: each reminder's
  firings from now to 30 days ahead (`WINDOW_DAYS`) plus its very next one even when further, at
  most 100 in all (`MAX_TOTAL` — every reminder's next firing first, then the earliest of the rest).
  Each reminder's firings come from a generator, worked out only as far as they're kept (a merge
  of the reminders' streams), so a few hundred reminders plan in well under a second on the phone.
  - Candle lighting: each successive `ShabbatCalendar.nextCandleLighting` for `location.coords`,
    fired at candle lighting − offset (whole minutes) — "Shabbat candle lighting" / "Candle lighting
    is at 17:34 (in 1h 30m)." ("הדלקת נרות שבת" / "הדלקת הנרות ב־17:34 (בעוד שעה ו־30 דק׳)." in
    Hebrew — the texts are in the language picked in Settings), opening `/`. No location, or one with no sunset (polar) → none.
    Once a week: after each reconcile, the shabbat slice keeps the planned firing time per candle
    lighting date (`reminders.candleFirings`, persisted, set with `candleFiringsPlanned`); a date
    whose time has passed — gone off, or dropped with the phone off — is left out of the plan
    until it's over, so a move or a new offset after it can't fire that week again.
  - Custom: its days walked from Israel's midnight today, each at that day's `changed` time and
    title if any, else the series' — its title / "Your reminder for 08:00." ("התזכורת שלך לשעה
    08:00."), opening `/calendar`.
  - Finance's statement day: one per card in `finance.reminderCards`, while `finance.reminderSettings` is on — its
    billing day each month (the month's last day when it has fewer) at Finance's one reminder time — "Statement day ·
    MAX ••4821" / "Time for the monthly check: the statement against your entries." ("יום חיוב · …" / "הגיע הזמן
    לבדיקה החודשית: הפירוט מול הרשומות שלך."), opening `/finance-check?card=4821` (the monthly check on that card).
  - Ids are deterministic: `rem:candles:<candle lighting ms>`, `rem:c:<reminder id>:<YYYY-MM-DD>`,
    `rem:statement:<card last 4>:<YYYY-MM-DD>`;
    only `rem:` ids count as ours. Data `{ url, at }`; HH:MM from `israelClock`
    (`src/shared/utils/date.js`).
  - `reconcileReminderNotifications` (`reminders/store/scheduleNotifications.js`) cancels every one
    of ours not in the plan or different from it and schedules the missing ones. One run at a time
    (asked for during one, it runs once more after); it never rejects — a failure is logged and the
    next trigger retries. Triggers: every custom-reminder change thunk and both candle thunks (after
    their plain action, not awaited), and `ReminderScheduleManager` (`app/_layout.js`) on start —
    which also covers the first start after an update — on return to the foreground
    (`appStateService.watchForeground`) and when the location really moves (`placeOf` in
    `src/shared/utils/geo.js`: coordinates rounded to 2 decimals, ~1 km — GPS wobble doesn't count),
    or the language changes (the texts are re-written in it), or Finance's reminder switch, time or cards copy
    changes. A tap on any
    notification with `data.url` (also the one that opened the app) navigates there.
  - Daily background run, so the 30-day window keeps moving with the app unopened:
    `ReminderScheduleManager` registers the task `reminder-notifications`
    (`registerBackgroundReconcile`, ~every 24 h; a failure only warns), and Android's WorkManager
    runs it through expo-background-task (`src/shared/device/backgroundTaskService.android.js`;
    the plain `.js`, Jest's, does nothing) — when it allows, only while online, never at an
    exact time, with the app closed or swiped away. The task (`defineBackgroundReconcile`) waits
    for redux-persist to rehydrate, then dispatches the same `reconcileReminderNotifications`. It's
    defined in `src/store/backgroundTasks.js`, imported by the entry (`frontend/index.js`) before
    the app, since Android starts the JS headless just for the task. A late or skipped run costs
    nothing: the exact alarms already scheduled cover 30 days.
  - expo-notifications re-arms pending alarms after a reboot or an APK update; one due while the
    phone was off is dropped, never shown late. `app.json`'s `USE_EXACT_ALARM` keeps them exact.
- **App update** (`appUpdateSlice` does nothing off Android, or when
  `URLS.apkRegistry`/`EXPO_PUBLIC_FRONTEND_VERSION` isn't baked in — a dev server). `app/_layout.js`'s
  `AppUpdateManager` dispatches `deleteOldUpdates` and `checkForUpdate` at start, and
  `checkForUpdate` again whenever `AppState` returns to `active`. The check fetches the registry's
  `latest.json` (`appUpdateService`, `cache: 'no-store'`; a relative `url` resolved against the
  registry folder) and compares its `versionCode` with the installed one —
  `src/shared/utils/versionCode.js` applied to the baked frontend version; a failed check is ignored. No
  login needed.
  - Newer → `latest` is set, `UpdateSheet` (composite, a `BottomSheet` mounted app-wide by
    `AppUpdateManager`, so it opens over any tab) opens by itself once per version: Later, Update
    and Install all set `dismissedVersionCode` (the slice's only persisted field). `UpdateChip`
    ("↑ <version>", top right of Home's clock card) stays while `latest` is set and reopens the sheet.
  - Update → `installUpdate`: unless the APK is already in the cache, downloads `latest.url` into
    `<cache>/updates/<versionCode>.part` (`expo-file-system`, progress throttled to one dispatch per
    percent), renames it to `.apk` when complete, then opens Android's installer
    (`expo-intent-launcher`, `ACTION_VIEW` on the file's `content://` URI with read permission;
    `REQUEST_INSTALL_PACKAGES` in `app.json`). `download.status`: `idle` → `downloading` (progress
    bar + Cancel, which returns to `idle` and closes the sheet) → `ready` (the file is cached; the
    sheet says to turn on "Allow from this source" if Android asks, and Install reopens the installer) or
    `failed` (Try again). Closing the sheet mid-download doesn't stop it. A successful install
    restarts the app.
  - `deleteOldUpdates` (start) deletes every `.part` and every APK at or below the installed
    `versionCode`. Update files never go to Downloads.

Only login/register, the Finance tab, Account and the hidden Admin screen make API calls, and only to Gateway
(`URLS.gateway`, `EXPO_PUBLIC_GATEWAY_ORIGIN`, baked in at build time) — never a service behind it. The variable is optional: without it `URLS.gateway` is `null`
and those calls fail; nothing else in the app needs it. The one other origin it reads is the APK registry
(`URLS.apkRegistry`, `EXPO_PUBLIC_APK_REGISTRY_URL`): static, read-only files (`latest.json` and
the APK) served by `apk`'s Caddy at `/apk/` — not a backend service and no API, see
[apk](#apk).

Themed via `themeSlice` → `useAppTheme()` and the shared components under `src/shared/components/`
(`base/` primitives, `composite/` built from them) — the list is in `frontend/README.md`, the
conventions in `.claude/agents/frontend.md`. The code is in feature folders (`src/features/<name>/`:
`shabbat`, `calendar`, `reminders`, `finance`, `settings`, `app-update`, `account`), cross-feature code in `src/shared/`,
the calendar maths in `src/lib/jewish-calendar/` — layout and import rules in `frontend/README.md`'s
"Feature folders".

I/O lives in each feature's `services/` and in `src/shared/`. HTTP (fetch-based calls — `authService`,
`usersService` for `/users/me`, `adminService` for `/admin/status`, `appUpdateService` for the APK
registry's `latest.json`, `financeApi` for Finance's routes — photos and the monthly check answered in the app by its fake, which
`finance/services/api.js` picks; signed-in calls go through `httpClient`'s `authorizedFetch`
(`shared/http/`)) and on-device I/O (`shared/device/`: `locationService` — `expo-location`
permission + position; `localNotificationsService` — the phone's own scheduled reminder
notifications, the "Reminders" channel and the notification permission; `appStateService` —
foreground changes; `backgroundTaskService` — periodic background tasks (WorkManager);
`photoPickerService` — the camera and gallery, each photo shrunk; `photoStore` — Finance's photos kept in the
app's storage until sent; `documentPickerService` — Android's file picker; `layoutDirectionService` —
right-to-left and the restart;
app-update's `apkInstallerService` — the update APK's download into the app cache, Android's
installer, and cleanup). calendar's `calendarService` does no I/O but keeps the same boundary:
Shabbat times and months computed on the phone from `src/lib/jewish-calendar/`, returned as plain
JSON (times as ISO strings) so Redux state stays serializable.

`authSlice` stores the `refreshToken` that register/login return; it renews the session (see
"Staying signed in" above) and is revoked by `logOut`.

## apk

The APK registry: `caddy:2-alpine` (`devops/apk/docker-compose.yml` + `devops/apk/Caddyfile`)
serving `devops/data/apk` read-only at `/apk/` (`/` and `/apk` redirect there), published on
`127.0.0.1:8081`, which `tailscale serve` puts at `https://<pc>.ts.net/apk/`. No API, no logic: the
files are written by `node devops/android/apk.js publish` (every published APK, `releases.json`,
`latest.json`, the `index.html` download page — `frontend/README.md`'s "APK registry"). `.apk`
files go out as `application/vnd.android.package-archive`; the page and `latest.json` with
`Cache-Control: no-cache`, so a new release shows at once. The installed app's update check reads
`latest.json` and downloads the APK from here (see [frontend](#frontend)'s "App update").

## Versions

`version/versions.json` (repo root) holds one version per deployable component (`frontend`,
`gateway`, `users`, `finance`), each its own; `gateway` versions `devops/krakend/`'s config, which reads it at
start for Admin's status (there's no image to bake it into).
Bumped only by
`node scripts/version.js` (bump rules: `CLAUDE.md`'s "Versions" section; tests:
`node --test scripts/version.test.js`):

- `node scripts/version.js` — prints the file.
- `node scripts/version.js <component> major|minor|patch [--test]` — bumps the component; `--test`
  gives the next `-test.N` of that bump (`1.2.0` → `1.3.0-test.1` → `1.3.0-test.2`).
- `node scripts/version.js <component> release` — drops `-test.N`.

Minor and patch must stay ≤ 99 and `N` ≤ 98 (room for an Android `versionCode`). Never runs git;
prints the `git tag <component>-v<version>` to add after committing.

`apk.js build` bakes the frontend's version and build time
into the APK (`EXPO_PUBLIC_FRONTEND_VERSION`/`EXPO_PUBLIC_BUILT_AT`; the version also sets
Android's `versionCode`), shown by the
Settings screen's `VersionInfo` (and at the bottom of the hidden Admin tab, which lists Gateway's version and those of
the services that answer, from `GET /admin/status`).

## Calendar maths

`frontend/src/lib/jewish-calendar/` — all of the app's Jewish-calendar maths, on the phone.
`@hebcal/core` v6, imported only under `hebcal/` (`HebcalCalendarCalculator` behind
`ICalendarCalculator`, and `hebrew-dates.ts`); `ShabbatCalendar` (`IShabbatCalendar`),
`MonthCalendar` (`IMonthCalendar`) and `ReminderOccurrences` (`IReminderOccurrences`) are the
entry points, pure and synchronous. Home's times and the Calendar tab's months go through
calendar's `calendarService`, the reminders' days and firings through `reminders/utils/` — so
Home, the calendar and reminders always agree, and a rule changes in one place
(`calendar-options.ts` picks the candle-lighting minutes for all of them).

- `current(location, now)` — the Shabbat in progress at `now`, otherwise the next one: candle
  lighting, Havdalah, parasha, holidays, `isNow`. The Shabbat that started last Friday is returned
  while it's still running — including through a Yom Tov directly after it (`havdalah` can be
  Sunday night when a Yom Tov falls on Sunday). `parasha` is `null` when a holiday replaces the weekly reading;
  `holidays` lists what falls on that Saturday, minus eves, modern civic days and Leil Selichot.
  Names come in English and unvoweled Hebrew, tidied where hebcal's read badly
  (`holiday-names.ts`: "Rosh Hashana I" without the year, "Sukkot · day 3 (Chol HaMoed)" for
  Sukkot/Pesach II–VI (CH''M), "Hoshana Raba" for Sukkot VII).
- `nextCandleLighting(location, after)` — the first Friday candle lighting strictly after `after`.
  Weeks with no sunset are skipped; throws `InvalidLocationError` only after 26 such weeks in a row
  (or from `current` when this week has none).
- `MonthCalendar.month(location, year, month)` — every day of a civil month: its Hebrew date
  (numbers, plus the day and year in Hebrew letters), its holidays/fasts — `yomTov` when work is
  forbidden (Yom Kippur too), `fast` for other fasts, `holiday` for the rest (Chol HaMoed, Rosh
  Chodesh, eves, special Shabbatot, modern days) — Saturday's parasha, and its times: candle
  lighting on the day it's lit (Friday, an eve, or a second Yom Tov night after nightfall), Havdalah,
  and a fast's start and end — Yom Kippur as a fast too: `fastBegins` at its eve's candle
  lighting, `fastEnds` instead of Havdalah. Chanukah's candles aren't included.
- `ReminderOccurrences` — when a user's own reminder falls, from its `ReminderRule`: `start` (a
  civil date; a once-reminder's only day), `hour`/`minute` (wall clock), `repeat` (`once` / `daily`
  / `monthly` / `yearly`), `calendar` (`gregorian` / `hebrew`, for monthly and yearly) and
  `skipped` days. `fallsOn(rule, date)`, `datesBetween(rule, from, to)` (both days included) and
  `nextAfter(rule, after, timeZone)` — the first time it fires strictly after `after`, `null` if
  never. A date a month or year doesn't have (a Hebrew 30th in a 29-day month, the 31st, 29 Feb)
  falls on that month's last day; a Hebrew yearly one in Adar made in a regular year is in Adar II
  in a leap year, and one in Adar I or II of a leap year is in Adar in a regular year. A wall time
  the clocks skip lands that much later; one they repeat is the second. `ISRAEL_TIME_ZONE`
  (`'Asia/Jerusalem'`) is exported for callers that fix the zone to Israel's.
- Rules, for all: the app is Israel-only. A `GeoLocation` is just `{ latitude, longitude }`;
  every calculation uses Israel's calendar (one-day Yom Tov) and Israel's time zone
  (`ISRAEL_TIME_ZONE`) wherever the point is — "today" is the date in Israel, never the device's,
  and a point abroad gets Israel's rules with that spot's sunset. Candle lighting is 20 min before
  sunset — 40 in Jerusalem and Petach Tikva, 30 in Haifa, Tzfat and Zikhron Ya'akov (OU Israel /
  MyZmanim), matched by distance from the city center (`israel-city-customs.ts`; the radius is
  approximate, so a town right next to a city can count as it). Havdalah is Hebcal's default (sun 8.5° below the horizon).

See `frontend/src/lib/jewish-calendar/README.md` for the non-obvious implementation details
(`@hebcal/core` on Hermes and Jest, the device's time zone, finding Havdalah, reminders' repeat
rules).

# Plan: Finance — daily entries, the monthly check, receipts

Branch: `feature/finance` (suggested — the user decides). Asked 2026-10-27.
The design (diagrams, services, tables, API, storage and LLM choices) is
[`README.md`](README.md); this file is the work, stage by stage. Section numbers (§) point there.
**Screens: https://claude.ai/artifact/2vuaYsXsUddipMJ5A1Gfe9** — the Claude design canvas
"Finance — screens". "Screen N" below means its artboard N. Changes go to this same canvas
(`.claude/agents/frontend.md`). Artboards 11–15 (filter and sort the list, U4b) signed off
2026-11-14. Artboards 25–27 (loading, can't reach your PC, couldn't load — L1.3) signed off 2026-12-07.
Artboards 28–29 (quick add picks one of your cards, "+ Another card" — L2.3) signed off 2026-12-07.
Artboards 30–33 (Delete: the X or a tap outside closes it, "Are you sure?", waiting on your PC, when it fails — L3.1)
signed off 2026-12-07.
Artboards 36–37 (a change your PC refused: "not saved", its notice, the entry says why with Edit it and Try again — L4.3)
signed off 2026-12-09; the demo row they sit in (34–37) came off the canvas once L4.3 was built (2026-12-09).
Artboards 34–35 (the camera refused: a notice under Camera / Gallery with Open settings — L5.1) signed off 2026-12-21.
Artboards 36–37 (photos on their way: a ring filling to the real %, waiting for the server, refused with Try again, an ×
on each, the row's "3 pics · 1 wait · 1 fail" — L5.3) signed off 2026-12-21. Asked the same day: the app and the
canvas say "the server", never "your PC" — it will be a server.

## How we work through this plan

**UI first, then logic, then the server.** Three phases, each in small stages:

1. **Phase U — the UI, with example data.** Every component is built and seen on the phone before
   any logic exists behind it: one or two components per stage (e.g. "the `SpentCard` panel card"),
   in every state they can be in (empty, loading, error, long text, Hebrew). Nothing is saved;
   buttons only move between screens. The phase ends with the whole flow clickable and signed off.
2. **Phase L — the logic, on the phone.** Redux, validation, the outbox, photos, reminders — wired
   to a **fake API** in the app that answers exactly like the real one will (§6). Everything works
   on the phone, nothing reaches the PC yet.
3. **Phase B — the server.** The `finance` service (Go), Garage, then `llm` (Python) and FreeToken. Each stage switches one
   area of the app from the fake API to the real one, so the screens you already know keep
   working, now with real storage.

Rules for every stage:

- **One task at a time.** After each task: stop, summarize what changed and how to check it, wait.
- **Every stage ends with a test session** (below), a **docs update** and a **feedback
  checkpoint**. The next stage starts **only when the user says so explicitly**.
- **Feedback first goes to the canvas, then to code.** A change to how a screen looks or flows is
  made on the canvas (same link), the user agrees, then the code follows. Small fixes (copy, a
  colour, spacing) go straight to code.
- **Feedback is logged** in that stage's "Feedback" line with the date — what was asked and what
  changed — so later stages don't undo it.
- Tick a task's box when it's done, with a dated *Done* note of what was found.
- **Never stage or commit** — leave changes unstaged for review. The user commits.
- If a task turns out bigger than expected, split it here first.
- After each stage, ask which components to bump (CLAUDE.md "Versions") — a `-test.N` while a
  stage is being tried, the real version when it's accepted.
- A task isn't done while `node scripts/docs-check.js` or the tests fail.

### Docs, every stage

Docs are updated **in the same stage** as the code they describe, never saved up for the end:

- **Each stage's "Docs" line** lists what it touches — usually `.claude/agents/frontend.md`'s
  component list (every new component: what it's built from and its props), `frontend/README.md`,
  `docs/specs/services.md` (API routes, once Phase B adds them), `docs/finance/environment.md`
  (every new variable), CLAUDE.md's "What's implemented".
- **Every stage ends with `node scripts/docs-check.js`** passing.
- **At the end of each phase**, the `docs` agent does a full sweep (`docs/specs/`, CLAUDE.md, the
  READMEs, the agent guides) so nothing drifted.

### The test session at the end of every stage

1. **Claude runs the automated tests** (`frontend: npm test`, and the Go module's checks in Phase B)
   and shows the result — nothing goes to the phone with a red test.
2. **Phase U and L: the dev build.** While a stage is in progress, the code runs live on the phone
   in "Personal Copilot Dev" (U0.0) over Tailscale, so a change shows in seconds without a new APK.
   **At the end of the stage** Claude builds a test APK (`node devops/android/apk.js build`,
   `x.y.z-test.N`) and publishes it, so the stage is also tried in the real app.
3. **Phase B:** Claude restarts what changed (`docker compose up -d --build <service>`) and checks
   `/health` through Gateway.
4. **The user follows the stage's "Try it" list.** Each line is one thing to do and what should
   happen.
5. **The user reports back.** In Phase B Claude can also read the server logs (Grafana/Loki) and
   the database to see what happened behind a problem.
6. Fixes → try again → the stage's feedback questions → the user says "next stage".

### Storybook (from U0.4)

Every component is checked on its own, **in every state**, in Storybook on the phone (the dev
build; `docs/frontend/environment.md`, "Storybook"): its stories sit next to it, one per state —
empty / loading / error / offline / many entries / a 40-character "what for" / Hebrew shop names —
in the phone's own light or dark. It's how a component is checked before the screen it belongs to
exists, and how odd states (errors, offline) are checked without making them happen for real. Not
part of any APK — Metro strips it — so nothing has to be removed later. (It replaced a hidden
preview screen inside the app, U0.2, dropped 2026-10-29.)

### Example data and test data

- **Phase U and L:** `src/features/finance/mocks/` — example months, entries, categories,
  statements and their errors, the same data the canvas shows. The fake API (Phase L) starts from it.
- **Phase B:** **test accounts** (`node scripts/test-accounts.js`, B0.4: `.test` emails, marked
  `users.is_test`), and `node scripts/finance-dev.js reset|seed <email>` to wipe or fill a test
  account's months (rows and S3 photos), added once Finance has tables (B2); it refuses any account
  not marked as a test account. A
  blurred sample MAX statement and hand-made broken ones as test fixtures.

## Goal

1. **Daily quick add** — amount, what it was for, category, how it was paid, any number of photos.
2. **The monthly check** — a reminder on statement day → upload or paste the statement → a list of
   **only the charges not reported yet**, each answered with what it was for (+ photos).
3. **Saved on the server** so it survives reinstalling the app.
4. **A local LLM** helps read pasted statements and suggests matches — it never
   decides alone that a charge was already reported.

## Decisions (2026-10-27)

- All finance data on the **server**, in a new **`finance`** service (schema `finance`). The phone
  keeps only an outbox (offline queue) and the reminder settings.
- **Login comes back for the Finance tab only.** Home and Calendar stay login-free.
- **The backend is no longer dormant** — it runs all the time on the PC.
- Card notifications: **dropped** (MAX only notifies on online / >₪500 / abroad / unusual charges).
- **No backups.**
- Receipt photos and uploaded statements in a **local S3: Garage**, no published port.
  `attachments` stores only ids — size and type come from S3.
- The LLM runs on **FreeToken** (an MoE model, not Llama 3), behind a small Python service, `llm`
  (2026-12-31). `finance` is written in Go, login is in Keycloak.
- **6 tables:** `cards` (2026-12-07), `categories`, `entries` (each in exactly one category, 2026-11-25),
  `attachments`, `statements`, `statement_lines`. Dropped:
  `payment_methods` (→ `paid_with` + `card_last4` fields), `merchant_rules` (no category
  suggestions for now), `llm_calls` (→ logs and traces).
- **Background jobs: River** (Go, in Postgres; 2026-12-31, was pg-boss) with **3 automatic retries**; when all fail, the statement is
  `failed` and the app shows the error. A content error (totals don't add up) fails at once.
- Matching is **code, not the LLM**: when unsure, the charge goes on the list (§4).
- **Order: UI → logic on the phone → server**, each in small stages tested on the phone with the
  user. Docs updated every stage.

## The components

Every new component, where it lives and what it's built from — the stage that builds it is in
brackets. All in `src/features/finance/components/` unless marked *shared*. Names follow the
existing kit (`frontend.md`'s "Build for reuse").

| Component | What it is | Built from | Stage |
|---|---|---|---|
| `FinanceHeader` | Title, ‹ month ›, the Monthly check pill | `PillButton` | U1 |
| `FinanceEmpty` | "Nothing yet this month — tap + to add" | — | U1 |
| (logged out) | Screen 9 — the existing `RequireAuthNotice` | `RequireAuthNotice` | U1 |
| `EntryRow` | One entry: what for, category · paid with, badges, amount | `Row` | U2 |
| `EntryList` | Entries grouped under day labels | `EntryRow` | U2 |
| `CategoryBar` | Category name, amount, a bar | — | U3 |
| `SpentCard` | The "Spent this month" panel card | `GlowCard`, `CategoryBar` | U3 |
| `ReviewBanner` | "October statement: 6 to answer" | — | U4 |
| `ConnectionNotice` | "Can't reach the server" / "2 entries waiting for the server" | `Alert` | U4 |
| `ListToolbar` | Search field, all-filters button over the entries | `InputField` | U4b |
| `CategoryFilterChips` | All · each category · "+ New", one row, scrolls sideways | `PillButton` | U4b |
| `FilterSummary` | "Eating out · 8 entries · ₪640", the sort, Clear | — | U4b |
| `FilterSheet` | Screen 13: sort, categories, amount from–to, paid with, "Show N entries" | `BottomSheet`, `PillButton`, `InputField`, `GradientButton` | U4b |
| `NewCategorySheet` | Screen 14: name and icon; reused by `CategoryEditor` for rename | `BottomSheet`, `InputField`, `GradientButton` | U4b |
| `NoMatch` | Screen 15: "Nothing matches", search all categories | — | U4b |
| `AmountInput` | The big ₪ amount field | — | U5 |
| `CategoryChips` | The entry's category, one | `FilterChip` | U5 |
| `QuickAddSheet` | Screen 2 — the add / edit / answer sheet | `BottomSheet`, the rows below, `GradientButton`, `Alert` | U5–U7 |
| `SegmentRow` | One row of buttons, one chosen | — | U6 |
| `DirectionPicker` | I spent / I received | `SegmentRow` | U6 |
| `PaidWithPicker` | Card / Bit / PayBox / Cash / Transfer | `SegmentRow` | U6 |
| `CardDigitsField` | The card's last 4 digits, remembered | `InputField`, `PillButton` | U6 |
| `DateField` | Today / pick a day | `PillButton` | U6 |
| `DayPicker` | A month's days, none in the future | `MonthSwitcher` | U6 |
| `MonthSwitcher` | ‹ month › | — | U6 |
| `PhotoStrip` *(shared)* | Thumbnails + an add tile | — | U7 |
| `PhotosField` | The sheet's photos, "Camera / Gallery" | `PhotoStrip`, `PhotoViewer`, `PillButton` | U7 |
| `PhotoPager` *(shared)* | The gallery's swipe, zoom, drag down | — | U7 |
| `PhotoViewer` *(shared)* | The gallery: full-screen photos, thumbnails, delete | `PhotoPager`, `ConfirmModal` | U7, U8 |
| `EntryDetails` | Screen 3 | `BackButton`, `GlowCard`, `PhotosField`, `ConfirmModal` | U8 |
| `BackButton` *(shared)* | A screen's back arrow | — | U8 |
| `CardChips` | Which card the statement is for | `FilterChip`, `CardDigitsField` | U9 |
| `StatementSource` | Upload file / Paste text, the file card, the paste box, the total, Check | `SegmentRow`, `GlowCard`, `InputField`, `GradientButton`, `Alert` | U9 |
| `StatementProgress` | "Reading your statement…" and its steps | `GlowCard` | U10 |
| `StatementError` | One error, in plain words, with what to do | `Alert` | U10 |
| `MatchQuestion` | "Is this yours?" with Yes / The other one / Neither | `GlowCard`, `GradientButton` | U11 |
| `UnreportedRow` | A charge not reported yet | `Row` | U11 |
| `ChargeSummary` | The statement line on top of the answer sheet | `GlowCard` | U12 |
| `MonthClosed` | Screen 8 | `GradientButton` | U12 |
| `FinanceSettings` | Screen 10's settings: billing days, reminders, categories | `GlowCard`, `Row`, `Stepper`, `Switch` | U13 |
| `CategoryEditor` | Rename / add / archive categories | `BottomSheet`, `InputField` | U13 |

Screens (`src/features/finance/screens/`): `FinanceScreen` (tab), `EntryScreen`,
`StatementCheckScreen`, `StatementReviewScreen`, `FinanceSettingsScreen`; route files in `app/`
only render them.

## The stages at a glance

| Stage | You see on the phone | Screen |
|---|---|---|
| **Phase U — UI with example data** | | |
| U0 | The Finance tab exists; Storybook shows the first stories | — |
| U1 | `FinanceHeader`, `FinanceEmpty`, the logged-out view | 1, 9 |
| U2 | `EntryRow`, `EntryList` with example entries | 1 |
| U3 | The `SpentCard` panel card and its `CategoryBar`s | 1 |
| U4 | `ReviewBanner`, `ConnectionNotice`, the + button | 1 |
| U4b | Search, sort and filter the list; add a category | 11–15 |
| U5 | `QuickAddSheet`: amount, what for, `CategoryChips` | 2 |
| U6 | `QuickAddSheet`: `PaidWithPicker`, `CardDigitsField`, `DateField`, messages | 2 |
| U7 | `PhotoStrip` in the sheet | 2 |
| U8 | `EntryDetails` and the `PhotoViewer` | 3 |
| U9 | The monthly check: `CardChips`, `StatementSource` | 4 |
| U10 | `StatementProgress`, `StatementError` | 5 |
| U11 | The review list: `MatchQuestion`, `UnreportedRow` | 6 |
| U12 | The answer sheet (`ChargeSummary`), `MonthClosed` | 7, 8 |
| U13 | `FinanceSettings`, `CategoryEditor` | 10 |
| U14 | The whole flow, polished — **UI sign-off** | all |
| **Phase L — logic on the phone** | | |
| L1 | The fake API; the tab shows its data through Redux | 1 |
| L2 | Adding an entry really adds it | 1, 2 |
| L3 | Edit and delete | 3 |
| L4 | The outbox — adding while "offline" | 1, 2 |
| L5 | Photos: pick, shrink, strip GPS, queue | 2, 3 |
| L6 | The monthly check flow against the fake API | 4–8 |
| L7 | The real reminders and settings | 10 |
| **Phase B — the server** | | |
| B0 | Server groundwork (nothing new on the phone) | — |
| BK | KrakenD replaces the NestJS Gateway (Admin's status list changes shape) | — |
| B1 | Real login for the Finance tab | 9 |
| — | The backend in Go, login in Keycloak ([its own plan](../go-backend/plan.md)) | — |
| B2 | Cards, categories and entries on the server | 1, 2, 3 |
| B3 | Totals from the server | 1 |
| B4 | Photo storage (server only) | — |
| B5 | Photos on the server | 2, 3 |
| B6 | Real statement upload and reading | 4, 5 |
| B7 | Real matching and the review list | 6 |
| B8 | Answering and closing on the server | 7, 8, 1 |
| B9 | FreeToken and the Python `llm` service (server only) | — |
| B10 | Pasted statements | 4, 5 |
| B11 | The LLM ranks unclear matches | 6 |
| B12 | Clean-up: fake API out of the app | — |

---

# Phase U — the UI, with example data

No Redux I/O, no server, nothing saved. Components take plain props; screens read
`src/features/finance/mocks/`. Buttons move between screens; Save closes the sheet.

## Stage U0: the tab, example data, Storybook

- [x] **U0.0 The dev build** *(added 2026-10-27: Expo Go can't run this app — it lacks
  `expo-notifications`, and the Play Store's Expo Go is already SDK 58)*. `expo-dev-client`; an
  `APP_VARIANT=dev` variant in `app.config.js` (app id `com.lidor.personalcopilot.dev`, "Personal
  Copilot Dev", scheme `personalcopilotdev`) so it installs next to the real app;
  `node devops/android/apk.js build --dev` builds it as a debug APK; how to run it in
  `docs/frontend/environment.md`.
  *Done 2026-10-27:* built in 3m49s, installed over USB next to the real app (both packages
  present), loaded the code from `expo start` on `:8082` (bundle 2.6 s). `apk.test.js` 14/14.
  Also installed the missing `expo-background-task` in `node_modules` (fixes the test suite that
  failed in U0.1) and deleted the leftover `frontend/e2e/` (git-ignored Playwright files). Docs:
  README's "Android app (APK)", CLAUDE.md's Commands, `frontend/README.md`, `frontend.md`,
  `docs/frontend/environment.md` ("The dev build") — Expo Go removed everywhere.
- [x] **U0.1 The Finance tab.** `src/features/finance/` (components, screens, mocks, `index.js`), a
  Finance row in `TABS`, `app/(tabs)/finance.js` rendering `FinanceScreen` (a title for now).
  *Done 2026-10-27:* `screens/FinanceScreen.js` (`AmbientBackground` + the title) and `index.js`;
  `components/` and `mocks/` are created by the tasks that first put something in them. Tab icon
  `wallet-outline` / `wallet`. Not `requiresAuth` — the tab shows its own logged-out view (U1.3).
  Docs: Finance added to the tab and feature lists in CLAUDE.md, `frontend/DESIGN.md`,
  `frontend.md` and `docs/specs/services.md`. Tests: 32/33 suites pass; the failing one,
  `backgroundTaskService.android.spec.js`, was failing before this change — `expo-background-task`
  is in `package.json` but missing from this PC's `node_modules` (`npm install` fixes it).
- [x] **U0.2 The preview screen.** `app/finance-preview.js` (deep link
  `personalcopilot://finance-preview`, no tab) with a list of component sections and the state
  switches (theme, empty, loading, error, offline, long text, Hebrew). Empty sections for now.
  *Done 2026-10-29:* `FinancePreviewScreen` (a root `Stack` route, not in `TABS`; a Close pill —
  back, or the Finance tab when opened cold from the link). `PreviewSwitches` (`GlowCard`, `Row`,
  `Switch`): Dark theme sets the app's real `themeSlice.mode`, so it stays as left; the six states
  are the screen's own state. `PreviewSection` per row of the components table
  (`utils/previewSections.js`, 28 sections), each a dashed "Not built yet — U<n>" until its stage.
  Test: `PreviewSwitches.spec.js`; frontend 34/34 suites, 330 tests. On the phone (dev build,
  S23 Ultra): the link opens it over the tabs, a switch flips, Close returns, no JS errors. Docs: `frontend.md`
  (feature folders, the two components, "The finance preview screen"), `frontend/README.md`
  (finance in the feature folders; the intro's stale "only those two" tabs), CLAUDE.md,
  `docs/specs/services.md#frontend`.
  *Removed 2026-10-29* (the user: no preview code to maintain, or to forget in the app) — the
  screen, its two components, the section list and its test are deleted; `mocks/` stays.
  Showing components in every state moves to Storybook, if adopted (see Feedback below).
- [x] **U0.3 Example data.** `mocks/` with October 2026 as on the canvas: categories, ~15 entries,
  one statement with 42 lines.
  *Done 2026-10-29:* `mocks/` — `categories.js` (10 defaults), `entries.js` (42 entries, `TODAY` =
  2026-10-27), `statement.js` (MAX ••4821, 42 lines built from the entries: 36 auto-matched, the
  BIT ₪150 question, 5 not reported; its errors; the paste sample), `index.js` (links each entry to
  its line; the screen 10 settings). Shapes as README §5, money in agorot. `mocks.spec.js` pins the
  canvas's numbers (₪7,840 both spent and on the statement, top 3 categories, today's rows, screen
  6's list). **42 entries, not ~15:** each of the 36 matched lines needs its own entry. Where the
  canvas contradicts itself: "Dinner with Dana" is both today (screen 1) and Oct 12 (screen 6) —
  two ₪150 dinners; "Weekly groceries" is today's charge, so line 42, not 14 (screen 3); the 4 smaller
  categories, unnamed on the canvas, are Transport ₪620, Bills ₪600, Shopping ₪520, Subscriptions ₪400.
  Frontend 35/35 suites, 337 tests.
- [x] **U0.4 Storybook** *(added 2026-10-29, replaces U0.2's preview screen)*. Storybook for React
  Native on the phone, for every component and screen of the app, not only finance: stories next
  to their component (`*.stories.js` under `src/`), one story per state; the dev build shows
  Storybook instead of the app when its dev server is started with `EXPO_PUBLIC_STORYBOOK=true`;
  with it unset (every APK) Metro strips Storybook out of the bundle. No native module added (the
  lite UI), so the dev build needs no rebuild. Example stories for a few shared components and
  `FinanceScreen`.
  *Done 2026-10-29:* `@storybook/react-native` 10.7.0 + `react-native-ui-lite` + ondevice
  actions, `storybook` 10.6.5 (exact, dev dependencies; no existing package moved).
  `metro.config.js` (`withStorybook`, lite mode, telemetry off), `index.js` picks Storybook or the
  app, `.rnstorybook/` (config, root, `StoryFrame`: the app's store behind `PersistGate`, the
  system's light/dark, a stand-in focused screen for `useIsFocused`). `react-native-svg`, pulled in
  by Storybook's unused full UI, is excluded from Android autolinking (checked: no longer linked).
  A release-style `expo export` with Storybook off has no Storybook code. On the phone: the story
  list by folder, search, `FinanceScreen` with its stars, `Alert`'s four stories, no JS errors. A
  Dark/Light pair over each story was tried and removed (the user: follow the system). Found by
  the Hebrew story: `Alert` lines Hebrew text up on the left — for U14.2. `notificationDisplay.spec`
  now reads `index.js`'s `require`s. Frontend 34/34 suites, 335 tests.

**Try it:** Finance is a third tab, swipeable like the others; Home and Calendar unchanged.
**Docs:** `frontend.md` (the finance feature folder, the example data, Storybook), `frontend/README.md`,
`docs/frontend/environment.md` (Storybook).
**Feedback questions:** Is the tab's place (third, after Calendar) right?
**Test session 2026-10-29:** `0.6.0-test.13` built, published and installed over USB; Finance is
the third tab (tap and swipe), the preview link opens and closes in the real app. Found: the
Finance title sat under the status bar (U0.1's 20 px top padding) — now `paddingTop: 64` like
Account (in the next test build).
**Feedback:** 2026-10-29 — couldn't open the preview on the phone (no place to type the link); a
Preview pill was added, then the user asked to drop the preview screen altogether: no preview code
in the app. Removed (U0.2). Instead, the user chose Storybook (U0.4), for every component and
screen of the app; the plan's preview steps became stories.

## Stage U1: `FinanceHeader`, `FinanceEmpty`, logged out (screens 1, 9)

- [x] **U1.1 `FinanceHeader`** — "Finance", ‹ October 2026 › (no months after this one), the
  Monthly check pill. Both arrows and the pill pressable (move between example months; the pill
  goes to an empty screen 4 for now).
  *Done 2026-10-29:* `components/FinanceHeader.js` (+ stories: the current month, › dimmed; an
  earlier one); the screen keeps the month (`monthIndex`/`monthAt` from `shared/utils/date.js`),
  `mocks/` gained `CURRENT_MONTH` and `entriesOfMonth`. **The pill does nothing yet** — it gets its
  `onMonthlyCheck` when U9 builds screen 4, rather than 2 files for an empty screen now.
- [x] **U1.2 `FinanceEmpty`** — the empty month: a short line and a hint at the + button.
  *Done 2026-10-29:* `components/FinanceEmpty.js` (a `GlowCard`: "Nothing yet this month" / "Tap
  + to add what you spent."), shown for any month without entries (+ a story).
- [x] **U1.3 Logged-out view** — screen 9 with the existing `RequireAuthNotice` (text adapted: "kept
  on your PC, survives reinstalling"). A story shows it.
  *Done 2026-10-29:* the `LoggedOut` story of `FinanceScreen`; `account` now exports
  `RequireAuthNotice` (finance → account). The tab itself shows it from B1, when login is live —
  before that nobody could see the tab. On the phone: October with › dimmed, ‹ to September →
  `FinanceEmpty`, no JS errors. 10 files. Frontend 34/34 suites, 335 tests.

**Try it:** switch months with the arrows; an empty month shows `FinanceEmpty`; the logged-out
story; check both themes.
**Docs:** `frontend.md` component list (`FinanceHeader`, `FinanceEmpty`).
**Feedback questions:** Header size and spacing right? Is the empty state friendly enough?
**Feedback:** —

## Stage U2: `EntryRow` and `EntryList` (screen 1)

- [x] **U2.1 `EntryRow`** — what for (one line, cut with …), "category · paid with" below
  (`Card ••4821`, `Bit`…), the amount on the right, optional badges: "not sent", "2 photos",
  "matched". Pressable (opens screen 3, empty for now).
- [x] **U2.2 `EntryList`** — grouped under day labels (TODAY, YESTERDAY, OCT 25), newest first,
  inside a panel card; scrolls with the screen.
- [x] **U2.3 Stories** — every badge, a 40-character "what for", a Hebrew one, 0 / 1 / 50
  entries.
  *Done 2026-10-29 (U2.1–U2.3):* `components/EntryRow.js` (its own layout, not `Row`: the title
  needs one line with …), `components/EntryList.js` (in a `GlowCard`; a hairline between rows of a
  day), `utils/format.js` (₪ from agorot, the day heading, "Card ••4821") + `format.spec.js`;
  stories: every badge, plain, 40 characters, Hebrew; 1 / 42 / 50 entries (0 is `FinanceEmpty`).
  **Rows do nothing when tapped yet** — screen 3 comes in U8. Photos sit in the details line, as on
  the canvas. On the phone: October as on screen 1, scrolls with the screen, no JS errors; seen —
  "matched" is on 36 of 42 rows, and next to a badge the details line is cut ("2 …"). 9 files.
  Test APK `0.6.0-test.14` (U1 + U2) published and installed over USB: the same in the real app.
  Frontend 35/35 suites, 342 tests.

**Try it:** scroll a 50-entry month; every badge in its story; long and Hebrew text never
overlap the amount; tap a row → screen 3 opens.
**Docs:** `frontend.md` (`EntryRow`, `EntryList`).
**Feedback questions:** Which details belong on a row? Too dense or too airy?
**Feedback:** —

## Stage U3: the `SpentCard` panel card (screen 1)

- [x] **U3.1 `CategoryBar`** — name, amount, a bar scaled to the biggest category.
  *Done 2026-11-14:* `components/CategoryBar.js` (as on the canvas: a 13 px line, a 7 px bar; any
  spending shows at least a dot), `utils/spending.js`'s `barShare` + `spending.spec.js`; 10 stories
  (biggest, part, small, tiny, nothing, a long name, a huge amount, names in either language, the
  app in Hebrew). On the phone in Storybook: all as expected, the bar fills from the right in
  Hebrew, no JS errors.
- [x] **U3.2 `SpentCard`** — a `GlowCard` panel: "SPENT THIS MONTH", the big total, the top 3
  `CategoryBar`s, "+ N more" expanding to all of them (animated).
  *Done 2026-11-14:* `components/SpentCard.js`; `spending.js`'s `categoryTotals` (biggest first,
  only categories with spending, income left out) and `totalAgorot`, tested (October: ₪7,840, 7
  categories); "+ N more categories" / "Show less" (`count.moreCategories`, `finance.showLess`), the
  extra rows fading in and the card resizing (Reanimated `LinearTransition`). On the Finance tab
  above `EntryList` — a month with no entries still shows only `FinanceEmpty`, so the card never
  shows ₪0 there. On the phone in Storybook: as on the canvas in both languages, opens and closes,
  no JS errors.
- [x] **U3.3 Stories** — 0 categories (card hidden or "₪0"?), 1, 3, 10; a total over
  ₪100,000 still fits.
  *Done 2026-11-14:* `SpentCard.stories.js`: October, 0 (on its own "₪0"; the tab shows
  `FinanceEmpty` instead), 1, 3, 4 ("+ 1 more category"), 10, ₪124,900.90, Hebrew (7 and 4).

**Try it:** expand and collapse "+ N more"; huge and tiny totals; both themes.
**Docs:** `frontend.md` (`CategoryBar`, `SpentCard`).
**Feedback questions:** Bars, or another view (list, ring)? Should the card show anything besides
spending (e.g. vs last month)?
**Feedback:** —

## Stage U4: banner, notices, the + button (screen 1)

- [x] **U4.1 `ReviewBanner`** — amber, "October statement: 6 to answer · MAX ••4821 · 36 already
  reported", pressable (goes to screen 6, empty for now).
  *Done 2026-11-14:* `components/ReviewBanner.js` + stories (October, 1, September with 3-digit
  counts, Hebrew 6 and 1); a new `pendingBorder` color in both palettes; Hebrew "פירוט אוקטובר: 6
  חיובים ממתינים לתשובה" / "MAX ••4821 · 36 כבר דווחו" (the card an isolate). `onPress` is a prop —
  the tab wires it to screen 6 in U4.4. On the phone in Storybook: as on the canvas, no JS errors.
- [x] **U4.2 `ConnectionNotice`** — two variants: "Can't reach the server — you can still add" and "2
  entries waiting for the server".
  *Done 2026-11-14:* `components/ConnectionNotice.js` (an `Alert`, warning) + `ConnectionNotice.spec.js`
  + stories. `reachable` and `waiting` pick the variant: unreachable wins (the "not sent" badges show
  what waits), nothing when all is sent. Hebrew "אין חיבור לשרת — אפשר להמשיך להוסיף" / "2 רשומות
  ממתינות לשרת". On the phone in Storybook: both variants in both languages, no JS errors.
- [x] **U4.3 The + button** — the existing `FloatingButton`, above the tab bar, opens screen 2
  (empty sheet for now).
  *Done 2026-11-14:* on `FinanceScreen` as on the Calendar tab (bottom 20, the side's 20 — the left
  corner in Hebrew; `testID` `add-entry`, label "Add an entry"); `components/QuickAddSheet.js`, a
  `BottomSheet` with only its "New entry" title, + stories. The list's bottom padding (96) keeps the
  last row's amount clear of it. On the phone in Storybook: opens and closes, both languages.
- [x] **U4.4 Screen 1 assembled** — header, banner, notice, `SpentCard`, `EntryList`, + — in that
  order, as on the canvas.
  *Done 2026-11-14:* `FinanceScreen` in that order. The banner shows on the month the statement
  covers while it has lines to answer (`utils/statement.js`'s `statementSummary`, tested: October 6
  / 36) and opens `StatementReviewScreen` — screen 6, `app/finance-review.js` on the root Stack, a
  back arrow and a title until U11. The notice counts the "not sent" entries (1 in the example data)
  on every month; `reachable` is a prop until L4 (stories `Unreachable`, Hebrew). In the dev build
  (Hebrew): the whole screen as on the canvas, the banner opens screen 6, Android back returns, no
  banner on September; no JS errors. 402 tests.

**Try it:** the full screen 1 with example data; the banner and both notices in their stories;
the + never covers the last row's amount.
**Docs:** `frontend.md` (`ReviewBanner`, `ConnectionNotice`).
**Feedback questions:** Screen 1 as a whole — what's too loud, what's missing?
**Feedback:** —

## Stage U4b: search and filters (screen 1) *(added 2026-10-29)*

**Paused after U2 for the Hebrew plan (`docs/plans/hebrew/plan.md`), signed off 2026-11-14** —
every stage from U3 on is built in both languages.

**The user's own text is in either language, or both** (asked 2026-11-02): "what for", category
names, shop names, notes — typed in English, Hebrew or a mix ("Coffee וכריך"), whatever the
app's language. Every field takes both (`project_english_hebrew_only`: A–Z and א–ת); each
piece is shown in its own direction — a whole line by its first letter, a piece inside a line of
the app's words as an isolate (`\u2068…\u2069`, as `entryDetails`' category). Search (U4b)
matches in both. The example data is a mix too (`finance/mocks/`). Every stage's stories show a
mixed entry in each language.

- [x] **U4b.1 Design** — on the canvas first: a search field (by name — "what for" and the shop)
  and filters by category and by price range (from–to ₪) over the month's list; how they show
  when on, and how to clear them. *Widened 2026-11-14 (asked):* sort by day or by amount, filter
  by category ("types"), and add a category from the list itself — saved in the database
  (`categories`, README §5; `POST /finance/categories`, §6), so it's on every phone and in Quick
  add's chips. *Signed off 2026-11-14* ("looks perfect"): artboards 11–15, "Filter and sort the
  list". As drawn:
  - **The toolbar** sits on top of the entries card: the search field ("what for" or the shop, in
    either language), a sort button and an all-filters button; under it one row of category chips
    — All, each category (biggest first), "+ New" — that scrolls sideways. The chips are always
    there; one tap shows only that category, tapping it again (or All) clears it.
  - **Sort:** by day (newest first, the day headings as now) or by amount (one flat list, biggest
    first, the date moved into each row's second line: "Oct 14 · Bit"). The sort button is lit
    while it isn't the default.
  - **While anything is on**, a line over the rows says what's shown and its total — "Eating out ·
    8 entries · ₪640", the sort under it — with Clear (everything back to the default).
  - **The filter sheet** (all-filters button): sort (newest / oldest / highest ₪ / lowest ₪),
    categories (pick any number), amount from–to, paid with; "Clear all"; the button counts what
    it will show ("Show 12 entries").
  - **New category** (the chips' "+ New" and the sheet's "+ New category"): name (English or
    Hebrew, unique, the existing name rules) and an icon from a grid; a note that it's saved to the
    account. The new category is selected in the filter it was added from.
  - **Nothing matches:** the summary line says what was asked ("challah" in Eating out ·
    nothing), a short line under an icon, and "Search all categories" when a category is on.
  - **Scope:** the month on screen; filters reset when you leave the tab or change month.
- [x] **U4b.2 Filtering logic** — `utils/filter.js`: `filterEntries(entries, { query, categoryIds,
  minAgorot, maxAgorot, paidWith })` (search matches "what for" and the shop, either language,
  case-insensitive) and `sortEntries(entries, sort)` (`newest` | `oldest` | `highest` | `lowest`;
  ties by date), with a spec of every filter and their combinations.
  *Done 2026-11-14:* `utils/filter.js` — also `NO_FILTER`, `isByAmount(sort)` (the list drops its day
  headings) and `isFiltering(filter, sort)` (the summary line shows); amounts inclusive, equal
  amounts newest first, same-day entries keep their order. `filter.spec.js`, 12 tests over October
  ("challah", "חלה", a shop, a mixed "what for", categories, ₪150–₪300, Bit/cash, all combined).
- [x] **U4b.3 `ListToolbar` and `CategoryFilterChips`** — over `EntryList` in its card; the chips
  filter at once; stories in both languages (a long category list, a Hebrew one).
  *Done 2026-11-14:* both components + stories; `EntryList`'s `header` prop puts them inside its
  card; `FinanceScreen` keeps the filter (`NO_FILTER`), clears it on another month or leaving the tab
  (`useIsFocused`); the chips list every category, the month's spending first
  (`spending.js`'s `categoriesBySpending`, tested; archived ones left out). The sort and filters
  buttons and "+ New" appear once U4b.4–U4b.6 give them handlers. 416 tests.
  In the dev build (Hebrew): the field and chips mirror (the chips start on the right), Groceries
  leaves only groceries and lights up, "challah" leaves "Challah and pastries"; no JS errors.
- [x] **U4b.4 Sort by amount and `FilterSummary`** — `EntryList` gets a flat mode (no day headings,
  the date on each row); the summary line with its count, total and Clear.
  *Done 2026-11-15:* `EntryList` takes `sort` (by day: headings, newest or oldest; by amount: flat,
  `EntryRow`'s `day` leads the second line — "Oct 14 · Eating out · Bit", the category kept since
  more than one can be shown); the toolbar's sort button flips by day ↔ highest first (the sheet,
  U4b.5, has all four), lit while not newest, with a "₪" by amount. `FilterSummary` shows while
  `isFiltering`: what's asked ("challah", one or two category names else "3 categories", ₪50–₪300,
  how it was paid) · N entries · total, the sort under it, Clear (filters and sort back to the
  default; also on another month or leaving the tab). `format.js`'s `filterSummary`, tested in both
  languages; stories for the summary, the toolbar's sort and the list's sorts. 421 tests.
- [x] **U4b.5 `FilterSheet`** — every option at once, "Show N entries" counting live; stories for
  each section.
  *Done 2026-11-15:* `FilterSheet` (screen 13) from `BottomSheet` (dragged by its handle; the body
  scrolls, up to 60% of the screen): sort as a 2×2 grid, categories with their icons (any number, the
  chips' order), ₪ from–to (decimal keyboard; text that isn't an amount filters nothing —
  `format.js`'s `parseShekels`/`shekelsText`, tested), paid with, "Clear all" (the sheet's options;
  the toolbar's search stays). It edits a draft: "Show N entries" counts the month live, search
  included, and applies; closing any other way drops it. The toolbar's filters button opens it, lit
  by `filter.js`'s `sheetFiltering` (one category is the chips', so it doesn't light it). The chip
  is now `FilterChip`, shared by the chips row and the sheet. "+ New category" shows once U4b.6
  gives it a handler. Stories: the sheet as drawn, paid with + search, nothing matching, Hebrew; the
  chip. In the dev build (Hebrew, 2026-11-15): the keyboard covered the amount fields and the button
  — an Android Modal isn't resized for it — so `BottomSheet` now lifts itself above the keyboard
  (shared: every sheet) and the sheet scrolls back to a field being typed in; the keypad's "," is a
  decimal point ("12,5"). Then: sort, two categories, ≤ ₪300 counted live ("Show 38 entries"), a
  back swipe closes only the keyboard, Show applied it — the summary "Groceries, Eating out · 25
  entries · ₪2,500", highest first. Seen there: by amount, a row with a badge cuts its card digits
  (day · category · card is long). 440 tests.
- [x] **U4b.6 `NewCategorySheet`** — name and icon, from the chips and from the sheet; Phase U adds
  it to the example categories in memory (L2.5 and B2 save it through the API); `CategoryEditor`
  (U13.2) reuses it to rename.
  *Done 2026-11-15:* `NewCategorySheet` (screen 14): the name takes English and Hebrew letters only,
  ≤ 30 (`utils/categories.js`, tested: blank keeps Add off, an active category's name in any case
  says "There's already a category called …", an archived one's is free); 12 icons, six to a row,
  the cup first; the "saved to your account" note. `FinanceScreen` keeps the categories in state
  (L2.5 saves them): the chips' "+ New" adds and filters to it, the filter sheet's "+ New category"
  opens it over the sheet and picks it there (`onNewCategory(select)`). In the dev build (Hebrew):
  "Housing" taken, "Coffee" added and filtered ("Coffee · 0 entries · ₪0"), "Pets" with the paw from
  the sheet, chosen there. Found there: Add sat under the keyboard — the sheet's body now scrolls and
  shrinks. Quick add's chips show it once U5.3 exists. 448 tests.
- [x] **U4b.7 `NoMatch`** and the whole flow on the phone: search, a chip, the sheet, a new
  category, sorting, clearing — in both languages; a test APK.
  *Done 2026-11-15:* `NoMatch` (screen 15) under the summary, which then reads
  "“pizza” · Groceries · nothing" with no sort line; its line says what was asked ("No October entry
  in Groceries mentions “pizza”.", or the filters as a whole), "Search all categories" drops the
  categories (`format.js`'s `noMatchLine`, tested). The whole flow in the dev build, Hebrew then
  English: a search with nothing → Search all categories found it; sort by amount + a chip ("Groceries
  · 19 entries · ₪1,860", rows "Oct 6 · Groceries · ••4821"); the sheet; "Coffee" added from it and
  chosen there; Clear back to the default. 451 tests. Test APK 0.6.0-test.26 published.

**Try it:** search "challah"; filter Groceries; ₪50–₪300; combine them; sort by amount; add
"Coffee" and see it in the chips and in Quick add; clear.
**Docs:** `frontend.md` (`ListToolbar`, `CategoryFilterChips`, `FilterSummary`, `FilterSheet`,
`NewCategorySheet`, `NoMatch`, `utils/filter.js`).
**Feedback questions:** Search only the month on screen, or every month (answered for now: the
month on screen)? Does the full `SpentCard` stay above the toolbar, or shrink to artboard 11's
one-line total?
**Feedback:** 2026-11-14 — the design "looks perfect". 2026-11-15 — by amount, a row with a badge cut its card digits: there
the card is only "••4821" ("Today · Groceries · ••4821"; the day list keeps "Card ••4821"). 2026-11-15 — a way to see every category at once: drawn on the canvas first
(artboard 16, a ⌄ on 11 and 12), signed off — the ⌄ at the end of the chips row wraps every chip
onto several rows, in place, until ⌃ is pressed (picking a chip or Clear leaves it open). Built in
`CategoryFilterChips`, tested, tried in the dev build (Hebrew: the ⌄ on the left end). 2026-11-25 — the toolbar's sort
button replaced a sort chosen in the sheet (lowest became highest): the button is gone (artboards 11, 12, 15, 16), and
the sheet's sort is optional — none chosen at first, tapped again to clear, lighting the filters button while on.

## Stage U5: `QuickAddSheet` — amount, what for, categories (screen 2)

- [x] **U5.1 `AmountInput`** — big "₪ 150", number keyboard opens on its own, decimals allowed
  (agorot), nothing but digits and one dot.
  *Done 2026-11-15:* `AmountInput` (₪ left in Hebrew too, as `formatShekels` writes it), already in
  the `QuickAddSheet` under its title so it can be tried from the +; what it keeps is `format.js`'s
  `typedShekels` ("," from the keypad → ".", 2 decimals, 7 whole digits, "007" → "7"; tested).
  It focuses itself 250 ms after opening (Android can drop `autoFocus` in a Modal still sliding in). In the dev
  build, Hebrew: the keyboard opened with the sheet; "0012,567" kept as "12.56". 464 tests.
- [x] **U5.2 "What was it for?"** — the existing `InputField`.
  *Done 2026-11-15:* under the amount, hint "Dinner with Dana"; kept through `format.js`'s
  `typedDescription` (tested): English and Hebrew letters plus digits and "-" (see Feedback), single
  spaces, 100 at most. In the dev build, Hebrew: it fits under the amount with the keyboard up;
  "Super-Pharm  2 'coffees'!" kept as "Super-Pharm 2 coffees". 466 tests.
- [x] **U5.3 `CategoryChips`** — all categories as pills, any number selected, "More…" when they don't
  fit two lines.
  *Done 2026-11-23:* from `FilterChip` (screen 2's chips are outlined, not `PillButton`'s solid), in the
  month's spending order as the list's chips. What fits is measured (`utils/chips.js`'s `chipsThatFit`,
  tested); selected ones show even when past "More…"; opened, it ends with "Less". The sheet's body
  now scrolls under the keyboard and only its handle drags it. A category added in U4b.6's sheet is
  listed too. In the dev build, Hebrew: two lines and the last chip fit above the keyboard; three
  picked, two from the opened list, all still showed after Less; dragging the
  handle closed the sheet, and it reopened empty. 480 tests.
- [x] **U5.4 The sheet** — `BottomSheet` with the three above and Save (closes it).
  *Done 2026-11-23:* Save (`GradientButton`) sits under the scrolling body, so it's always in reach;
  always on (U6.4 adds the messages). In the dev build, Hebrew: above the keyboard with two lines of
  chips; under every category after More; Save closed the sheet. 480 tests. Test APK
  0.6.0-test.27 published.

**Try it:** open from +; type an amount; the keyboard never hides Save; pick categories; drag the
sheet down to close.
**Docs:** `frontend.md` (`AmountInput`, `CategoryChips`, `QuickAddSheet`).
**Feedback questions:** Is the order of fields right for the checkout line?
**Feedback:** 2026-11-15 — the description also takes digits and "-" ("2 coffees", "Super-Pharm"),
an exception to the letters-only rule for typed text; other punctuation is still dropped.
2026-11-23 — nothing in the sheet closes the keyboard by itself ("More…" did, for a while; scrolling
was considered): the user taps an empty spot. A backdrop tap with the keyboard up only hides it
(`BottomSheet`, every sheet). The body scrolls, with or without it (at most 60% of the screen).
2026-11-23 — no category suggestions anywhere, for now (maybe something like it later); the monthly
check still asks which entry a charge is. An entry can have several categories. It counts in full in each
(the total counts it once), a category's filter finds it, and its row names two, else "3 categories":
`categoryIds` in the example data, list, filters and totals; §5's `entry_categories`.
2026-11-25 — changed: one category only, and nothing is saved without one ("Choose a category"), spent or received:
`categoryId` in the data, §5's `entries.category_id`, no `entry_categories`. Artboards 2, 7 and 18.

## Stage U6: `QuickAddSheet` — paid with, card digits, date, messages (screen 2)

- [x] **U6.1 `PaidWithPicker`** — Card / Bit / PayBox / Cash / Transfer, one row.
  *Done 2026-11-23:* screen 2's outlined buttons (44 dp), one row of radios; Card to start, the most
  common. In the sheet under the categories; stories, tested (482 tests). In the dev build, Hebrew: the
  five fit one row, uncut; a tap moves the choice; with the keyboard up it's a scroll below the chips.
- [x] **U6.2 `CardDigitsField`** — appears only for Card; 4 digits; the cards used as pills to tap,
  the last one first, one row that scrolls sideways.
  *Done 2026-11-23:* under the paid-with row; digits only, 4 at most (`typedCardDigits`, tested); a pill
  fills them in and lights while they match (six example `CARDS`; L2.3 keeps the real ones). The digits
  survive switching to Bit and back. `InputField` gets `onFocus`, so the sheet scrolls back to the
  field when the keyboard opens. In the dev build, Hebrew: all of it, and the cursor (it sat left of the
  digits; the input is now left to right). 490 tests.
- [x] **U6.3 `DateField`** — "Today" pill, tap to pick another day (none in the future).
  *Done 2026-11-23:* the pill beside the title opens `DayPicker`, a month grid on top of the sheet's body
  (no native picker: it would need a new dev build); days and months after today are off; picking a day
  closes it. ‹ month › is now `MonthSwitcher`, shared with `FinanceHeader`. In the dev build,
  Hebrew: found there, 100/7% cells wrapped the 7th day (now rows of 7); a future day ignores the tap,
  the arrows, yesterday picked. 501 tests.
- [x] **U6.4 Messages** — `Alert` in the sheet for: no amount, 3 card digits (a future date can't be
  picked: U6.3).
  *Done 2026-11-23:* over Save, once it's pressed, following the fields until nothing's missing
  (`utils/entry.js`'s `entryProblem`, tested); a card needs all 4 digits. In the dev build, Hebrew.
- [x] **U6.5 `DirectionPicker`** *(asked 2026-11-23)* — "I spent" / "I received" over the amount: money
  someone sent (an item sold on Facebook, paid in Bit).
  *Done 2026-11-23:* received → the amount in green, "Received with" without Card (Bit to start), its own
  hint; switching back keeps how it was paid. `EntryRow` shows "+₪150" in green. `SegmentRow`, shared with
  `PaidWithPicker`. In the dev build, Hebrew: both sides. 514 tests.

**Try it:** every payment kind; the card field appears and goes; pick yesterday; trigger each
message.
**Docs:** `frontend.md` (`PaidWithPicker`, `CardDigitsField`, `DateField`, `DirectionPicker`).
**Feedback questions:** Anything to remove from the sheet to make it faster?
**Feedback:** 2026-11-23 — with six cards, one pill for the last card isn't enough: a pill for every card
used (tried on the phone, "looks good").

## Stage U7: `PhotoStrip` (screen 2)

- [x] **U7.1 `PhotoStrip`** *(shared)* — thumbnails in a row, an add tile, a small × on each,
  scrolls sideways past 4. With example images.
  *Done 2026-11-24:* in `base/form/`, screen 2's 64 dp thumbnails; the × has a 44 dp touch target; a photo
  added scrolls the row to its end; one that won't load shows an icon. Eight made-up receipts in
  `frontend/assets/example-photos/` (shared code can't read a feature's mocks). In Storybook on the phone,
  English and Hebrew: found there, removing at the row's end left a gap (Android keeps the old scroll;
  fixed). 517 tests.
- [x] **U7.1b `PhotoViewer`, open and swipe** *(shared; asked 2026-11-24, from U8.2)* — a tap on a
  thumbnail opens it full screen; swipe left and right between the photos (artboard 17, signed off 2026-11-24).
  *Done 2026-11-24:* in `base/layout/`, opened by `PhotoStrip`'s new `onPressPhoto`; native paging, whole photo
  on black in both themes, "2 / 8", the × or Back closes; in Hebrew the next photo is on the left. In Storybook
  on the phone, English and Hebrew; the Hebrew app itself comes with U7.2. 523 tests.
- [x] **U7.2 In the sheet** — under the other fields; the add tile asks "Camera / Gallery" (the
  choice only — the real pickers come in L5).
  *Done 2026-11-24:* `PhotosField`: the two open as pills under the strip; until L5 Camera adds one example
  photo, Gallery two. In the dev build, Hebrew: photos added, opened, swiped, Back returns to the sheet; found
  there, a scroll sent in the same layout pass is overridden by Android's own (the strip's end; the card field
  under the keyboard) — now sent a frame later. 525 tests.
- [x] **U7.3 A better gallery** *(asked 2026-11-24; takes in U8.2)* — pinch or double tap to zoom, drag to move
  around, drag down to close, a row of thumbnails, delete; the sheet's thumbnails show the whole photo, uncut
  (artboards 19–21, signed off 2026-11-24).
  *Done 2026-11-24:* `PhotoPager` (the gestures; arithmetic in `utils/photoZoom.js`, tested) under `PhotoViewer`,
  now in `composite/`; `PhotoStrip`'s tiles show the whole photo. On the phone, English and Hebrew: found there, a
  drag down taken for a swipe (the first update has no movement) and a zoomed photo dragged past its edge (its size
  lost when several load together); fixed. Pinching can't be done over adb: the user's to try. 537 tests.

**Try it:** 0, 1 and 8 photos in stories; remove one; the sheet still fits on screen.
**Docs:** `frontend.md` (`PhotoStrip`, `PhotoPager`, `PhotoViewer`, `PhotosField`).
**Feedback questions:** Thumbnail size — readable enough to tell receipts apart?
**Feedback:** 2026-11-24 — the strip "looks good"; open a photo and swipe like a gallery (U7.1b). Camera / Gallery as
buttons in the sheet: OK, drawn as artboard 18. Thumbnails uncut, a better gallery (U7.3).

## Stage U8: `EntryDetails` and the `PhotoViewer` (screen 3)

- [x] **U8.1 `EntryDetails`** — back, title, Edit; the amount; a panel card with date, category,
  paid with, statement status; photos; "+ Add photos"; Delete (asks with `ConfirmModal`).
  *Done 2026-11-24:* `EntryScreen` at `/finance-entry?id=`, opened by tapping a row; photos change on the screen only
  and Delete just goes back (L3). The statement line only for a card or a matched entry. `BackButton` shared with
  the review screen. Edit is off until U8.3. In the dev build, Hebrew. 540 tests.
- [x] **U8.2 `PhotoViewer`** *(shared)* — in the entry's details (the viewer itself: U7.1b, U7.3).
  *Done 2026-11-24:* with U8.1, through `PhotosField`'s `large`.
- [x] **U8.3 Edit** opens the `QuickAddSheet` filled in.
  *Done 2026-11-24:* `QuickAddSheet`'s `entry`, `entryPhotos`, `onSave` (`utils/entry.js`'s `entryDraft`,
  `entryFields`, tested); "Edit entry", the keyboard closed. The change shows on the details screen only (L3 saves
  it). In the dev build, Hebrew. 544 tests.

**Try it:** open an entry from the list; zoom into a receipt photo; Edit shows the same sheet
filled in; Delete asks first.
**Docs:** `frontend.md` (`EntryDetails`, `BackButton`).
**Feedback questions:** What else should an entry show?
**Feedback:** 2026-11-24 — the details "look good"; nothing else to show for now. An edit to
what an entry was matched by removes the match (`editedEntry`, tested; README §4).

## Stage U9: the monthly check — `CardChips`, `StatementSource` (screen 4)

- [x] **U9.1 `CardChips`** — the cards seen in entries, "+ Another card".
  *Done 2026-11-24:* one row, scrolls sideways; "+ Another card" opens the digits field, the 4th digit picks the card
  as a chip and closes it, with the keyboard. In Storybook on the phone, English and Hebrew. 553 tests.
- [x] **U9.2 `StatementSource`** — "Upload file" / "Paste text"; the file card ("Download the
  month's statement from MAX's website as Excel…", Choose file…); the paste box (monospace,
  Hebrew right-to-left lines) and the "Statement total" field; Check statement.
  *Done 2026-11-24:* Check stays above the keyboard and says what's missing (`statementProblem`, tested); switching
  keeps both sides; Choose file… is a handler until L6. In Storybook on the phone, English and Hebrew: each pasted
  line takes its own direction; found there, a keyboard already open as it mounts sends no event (measured too).
  564 tests.
- [x] **U9.3 Screen 4 assembled**, reached from the Monthly check pill.
  *Done 2026-11-24:* `StatementCheckScreen`, `/finance-check`; Choose file… picks an example one (L6), Check goes
  straight to the review until U10. In the dev build, Hebrew. 564 tests.

**Try it:** switch between upload and paste; paste a Hebrew block — it reads right; the keyboard
never hides Check statement.
**Docs:** `frontend.md` (`CardChips`, `StatementSource`).
**Feedback questions:** Are the instructions on the file card enough to find the file on MAX's site?
**Feedback:** 2026-11-24 — the one sentence is enough, "looks good". "+ Another card" opened: drawn as artboard 22.

## Stage U10: `StatementProgress` and `StatementError` (screen 5)

- [x] **U10.1 `StatementProgress`** — a spinner, "Reading your statement…", steps that tick (file
  received → lines read · total ✓ → matching), "You can leave".
  *Done 2026-11-25:* steps from the statement's status (`statementSteps`, tested); a pasted statement says "Text
  received". In Storybook on the phone, dark, English and Hebrew; light theme and TalkBack not checked. 572 tests.
- [x] **U10.2 `StatementError`** — one card per error, each with its own words and action: totals
  don't match (both amounts), not a MAX file, couldn't reach the LLM (tried 3 times), unknown.
  *Done 2026-11-25:* words from `statementErrorText` (tested); totals differ for a file and pasted text; every button
  goes back to screen 4; the LLM one also has Try again (asked 2026-11-25, on artboard 5). `Alert` gains `title`.
  In Storybook on the phone, dark, English and Hebrew.
- [x] **U10.3 Screen 5** — the progress animates through its steps with example timing, then goes
  to screen 6; a story per error.
  *Done 2026-11-25:* `StatementReadingScreen`, `/finance-reading`; the review replaces it, so Back from the review goes
  to screen 4; leaving stops it. In the dev build, Hebrew, dark; its error stories too. 586 tests.

**Try it:** watch the steps tick; every error in its story; "Upload or paste again" goes back.
**Docs:** `frontend.md` (`StatementProgress`, `StatementError`).
**Feedback questions:** Is each error clear enough to act on without asking anyone? Should a failed LLM read have a
"Try again"? Are the words not on the canvas OK?
**Feedback:** 2026-11-25 — the errors are clear, "looks good", the words too. Asked for a Try again when the LLM is out of
reach: added (artboard 5, README §2, §3.3, §6; L6.2, B10.1).

## Stage U11: the review list — `MatchQuestion`, `UnreportedRow` (screen 6)

- [x] **U11.1 `MatchQuestion`** — the charge, "Two of your entries match. Most likely: …", Yes /
  The other one / Neither ("The other one" shows the second entry).
  *Done 2026-11-25:* "The other one" shows the next entry and Yes is for the one shown; three or more: "Another one" /
  "None"; one: Yes / No. Words from `matchText` (tested); `BoldText` shared with `StatementError`. In Storybook on the
  phone, dark, English and Hebrew. 594 tests. *Feedback the same day:* the filled Yes was biased — each answer has its
  own color at the same strength (green, cyan, red; artboard 6).
- [x] **U11.2 `UnreportedRow`** — shop (Hebrew right-to-left), date, installment "payment 1 of 12", foreign amount "$24.99", the amount.
  *Done 2026-11-25:* from `ChargeLine`, shared with `MatchQuestion`; `chargeDetails` and `formatForeign` tested ("24.99
  CHF" without a symbol of ours). Added: a refund (negative line) is "+₪49.90" in green. In Storybook on the phone, dark,
  English and Hebrew. 599 tests.
- [x] **U11.3 Screen 6** — header "October · MAX ••4821 · 42 lines · 36 already reported ✓", the
  question cards, the "Not reported" list; answering a question removes its card (animated).
  *Done 2026-11-25:* Yes counts it as reported and takes the entry from other questions, Neither moves it to the list
  (`confirmLine`, `rejectLine`, tested); a row opens its answer in U12. In the dev build, Hebrew, dark: both tapped; the
  stories (30 rows, English) not opened on the phone. 604 tests.

**Try it:** answer each kind of question; every row variant in its story; a list of 30.
**Docs:** `frontend.md` (`MatchQuestion`, `UnreportedRow`).
**Feedback questions:** Is it obvious why each charge is on the list?
**Feedback:** 2026-11-25 — clear, "the feature looks good".

## Stage U12: the answer sheet and `MonthClosed` (screens 7, 8)

- [x] **U12.1 `ChargeSummary`** — the line on top: shop, amount, date, "from the statement".
- [x] **U12.2 Answer mode of `QuickAddSheet`** — `ChargeSummary` instead of the amount and paid
  with; "1 of 5"; Skip for now; Save · next moves to the next charge.
  *Done 2026-11-25 (both):* a row answers from it on and around, a skipped one stays on the list; the last one's button
  is Save. How it was paid comes from the shop (`chargeEntry`, tested). A category and what for are
  required (asked the same day; the add sheet's what for stays optional). In the dev build, Hebrew, dark: saved, skipped, the missing category.
- [x] **U12.3 `MonthClosed`** — after the last one; Back to Finance.
  *Done 2026-11-25:* takes the review's place once nothing is left to answer (`closedSummary`, tested); its button goes to
  the Finance tab. A count of none isn't shown. In the dev build, Hebrew, dark: all 5 answered in a row, closed. 617 tests.

**Try it:** answer all 5 example charges in a row; skip one and come back; reach "October is
closed".
**Docs:** `frontend.md` (`ChargeSummary`, `MonthClosed`, the answer mode).
**Feedback questions:** Is answering 5–10 charges in a row comfortable?
**Feedback:** 2026-11-25 — answering in a row is comfortable. What for is required here, the test limit 20 s.

## Stage U13: `FinanceSettings` and `CategoryEditor` (screen 10)

- [x] **U13.1 `FinanceSettings`** — per card: billing day (`Stepper` 1–31); the evening reminder
  (`Switch` + a time); Categories ›.
  *Done 2026-11-25 (with U13.3, to be seen in the app):* a pill opens its steppers under its row, one at a time; "+ Another
  card" adds one by its 4th digit, billed on the 10th (`utils/settings.js`, tested); removing one asks first. Categories
  waits for U13.2. `ordinal` moved from reminders to `shared/i18n/format.js`. In the dev build, Hebrew, dark. 625 tests.
- [x] **U13.2 `CategoryEditor`** — the list, rename, add, archive (with a note that old entries
  keep their category).
  *Done 2026-11-25:* artboards 23 and 24, signed off the same day; also the icon, and Restore. The last active one can't be
  archived (an entry needs a category); Restore refuses a name an active one has. `CategoriesScreen`, `/finance-categories`. In the dev build, Hebrew, dark.
  632 tests.
- [x] **U13.3 Reached from** a settings icon on `FinanceHeader`.
  *Done 2026-11-25:* `FinanceSettingsScreen`, `/finance-settings`.

**Try it:** change every setting; rename and add a category; archive one.
**Docs:** `frontend.md` (`FinanceSettings`, `CategoryEditor`).
**Feedback questions:** Anything else you'd want to set?
**Feedback:** 2026-11-25 — no time button: one switch and one time for all the reminders, billing days and evenings, the time
showing while it's on; a card can be removed (artboard 10).

## Stage U14: the whole flow, polished — UI sign-off

- [x] **U14.1 Flow pass** — every screen reachable and back works everywhere (Android back too);
  sheets close the same way; nothing dead-ends.
  *Done 2026-12-01:* walked in the dev build, Hebrew, dark — settings › categories and their sheets, the monthly check
  (file, leaving the reading midway stops it), the review from both ways in, all 5 answered to closed, an entry's
  photos / Edit / delete, +, filters with a new category on top (Back closes the top sheet only), a search with no
  match, an empty month. Found: Android's back on "October is closed" went to screen 4 when reached through the check —
  now to Finance like its button (tested). The add and filter sheets drag from their bar only (their bodies scroll),
  the others from anywhere — every sheet shows the bar; Back and a backdrop tap close all of them. 633 tests.
- [x] **U14.2 Look pass** — both themes, a small phone (5.5"), font size at Android's largest,
  Hebrew everywhere text can be Hebrew, the motion of sheets and cards.
  *Done 2026-12-01:* every screen and sheet in the dev build, light and dark, Hebrew and English — as drawn, nothing
  cut but what's meant to be (a row with a badge ends its details with "…"). Motion: no glitch seen; the frame times
  measured in the dev build (debug JS) aren't the app's — measured again in the stage's test APK. A 5.5" phone
  (360×640 dp, `wm size`/`density` for the test, the phone's values put back): every Finance screen fits; the sheets
  shrink their body above the keyboard and keep their button. Font 1.3: fine. Font 2.0 (Android's largest): usable —
  sheets keep their button — but the title "Finance" and the month wrap, and list rows show little more than "Weekl…";
  Home's clock wraps and the Shabbat dates overlap (outside Finance; feedback asked).
- [x] **U14.3 Accessibility pass** — TalkBack reads every control; touch targets ≥ 44 dp.
  *Done 2026-12-01, without TalkBack (the user: not needed for now — a later pass):* touch targets from the code — `PillButton` (~35 dp), `FilterChip` and the chips' ⌄ (36),
  `Stepper`'s −/+ (34) and `Switch` (26 tall) now reach 44 dp with `hitSlop`, drawn as before; an entry row is a
  button to TalkBack. Every icon-only control has a label.
- [x] **U14.4 The canvas matches the app** — any change made during Phase U is on the canvas too.
  *Done 2026-12-01:* every artboard read against the app. Brought up to date: 1 (the settings icon, U13.3; "matched"
  badges, U2; "1 entry waiting for the server", U4.2), 2 and 18 ("I spent / I received", U6.5; the date as a "Today"
  pill with a calendar, U6.3). The rest match, but for example numbers and messages that only show on a mistake.

**Try it:** a full pretend month — add 5 entries, open one, run the monthly check, answer, close —
then the same with TalkBack and with the largest font.
**Docs:** `docs` agent sweep for the end of Phase U.
**Sign-off:** the UI is accepted 2026-12-01 ("I don't see any problems") — Phase L starts only after this.
**Feedback:** 2026-12-01 — TalkBack not needed for now (U14.3 without it). The Settings theme switch got its spoken name
("Theme"). At Android's largest font (2.0) Home's clock wraps and its Shabbat dates overlap, and Finance's title, month and
rows crowd: the app's text now grows only to 1.5× (`plugins/withFontScaleCap.js`, chosen over a text component in
61 files; asked the same day).

---

# Phase L — the logic, on the phone

The screens stop reading `mocks/` directly. A **fake API** (`services/financeApi.fake.js`) answers
every route in §6 exactly as the server will, keeping its data in memory (seeded from `mocks/`) —
with modes, "slow", "offline", "saves-offline" (L4) and "fails", picked by the dev server
(`EXPO_PUBLIC_FAKE_API`, documented in L1) — no switch inside the app. The real API client
(`services/financeApi.js`) has the same functions; Phase B switches each area over.

## Stage L1: the fake API and the Redux wiring

- [x] **L1.1 The API contract** — `financeApi.js`'s functions, one per §6 route, with JSDoc for each
  shape; the fake implements them all.
  *Done 2026-12-07:* `services/financeApi.js` (the real client, unused until Phase B), `financeApi.fake.js` (seeded from
  `mocks/`, the server's 400/404/409s, modes `slow`/`offline`/`fails` from `EXPO_PUBLIC_FAKE_API`), `services/api.js` (the
  fake for every area). §6 gained `GET /finance/statements?status=needs_review` for the banner (decided 2026-12-07: the
  phone asks, it keeps no statement ids — Finance leaves the remembering to the server). `httpClient` errors carry
  `status`; `isUnreachable`.
- [x] **L1.2 `financeSlice`** — month, entries by month, summary, categories, loading/error;
  thunks call the API service only (the services-layer rule).
  *Done 2026-12-07:* not persisted; `loadFinance`, `refreshFinance`, `showMonth`; `selectShownStatus`, `selectShownTotals`
  (`utils/spending.js`'s `monthSummary`/`summaryTotals`, `utils/days.js`'s `monthKey`). `categoryAdded` until L2.5.
- [x] **L1.3 Screen 1 from Redux** — switching months loads through the thunk; pull to refresh;
  loading and error states come from the slice.
  *Done 2026-12-07:* `FinanceStatus` (artboards 25–27, drawn after the code and signed off the same day). "1 entry
  waiting" and the not-sent badge are gone until L4's outbox; the tab's today is still the canvas's (Oct 27) until B2.
  In the dev build, normal mode. 685 tests.

**Try it:** the tab looks the same as in U4, now through Redux; "slow" shows loading; "fails"
shows the error with Retry.
**Docs:** `frontend.md` (the finance slice, the API contract, the fake), `frontend/README.md`.
**Feedback:** 2026-12-07 — the loading and Retry cards look good (artboards 25–27). A waiting statement is found by
asking the server, not by the phone remembering it: in Finance the server does the heavy lifting and the phone keeps as
little as it can (unlike reminders and the calendar) — what Finance saves on the phone gets revisited in Phase B.

## Stage L2: adding an entry

- [x] **L2.1 Validation** — the U6 messages from real rules (`utils/`, tested): amount > 0, no
  future date, 4 card digits.
  *Done 2026-12-07:* `entry.js`'s `entryProblem` now refuses what the fake server does: card digits must be digits, and a
  day after today ("The day can't be in the future", a guard — the day picker offers none). 687 tests.
- [x] **L2.2 Create** — Save calls the API with a `client_id`; the list and `SpentCard` update.
  *Done 2026-12-07:* `financeSlice`'s `createEntry`: the entry joins its month at once, then the month is asked again so
  the totals are the server's. The sheet makes one `clientId` per opening and waits on Save (spinner, a second tap ignored);
  if it fails it stays open: "Can't reach the server — not saved yet. Try again" / "Couldn't save it. Try again" (L4's outbox
  will take the offline case). Photos aren't sent until L5. 694 tests.
- [x] **L2.3 Your cards** — quick add has no card-digits field: it picks one of your cards (the most recently used first,
  that one chosen to start) or adds one with "+ Another card" (artboards 28–29). Your cards are one list on the server
  (README §5's `cards`, §6's `/finance/cards`), answered by the fake; an entry with a card not in it is refused.
  Nothing kept on the phone (decided 2026-12-07 — Finance leaves the remembering to the server; one list for quick add,
  settings and the monthly check — settings and the check switch to it in L7.1).
  *Done 2026-12-07:* §6 `/finance/cards` (list, add, billing day, remove) in the client and the fake; the fake refuses an
  entry by a card not yours (a statement's answer takes its card; an edit that keeps the card is fine). "Last used" is the
  newest entry added with it. `financeSlice`: `cards`, `fetchCards`, `addCard`, `selectCards`. Quick add uses
  `CardChips` (`onAdd`); the message is now "Choose a card". Settings and the check still on example cards (L7.1). 706 tests.
- [x] **L2.5 New category** — `NewCategorySheet` (U4b.6) saves through the fake API's
  `POST /finance/categories` (§6): the name rules checked, the new category in the chips, the filter
  sheet and Quick add at once.
  *Done 2026-12-07:* `financeSlice`'s `createCategory` (the stopgap `categoryAdded` gone). The sheet waits on Add (spinner,
  a second tap ignored); the server's 409 says "There's already a category called …" under the name, as the phone's own
  check does; not reached / failed: the save messages, the sheet open. 709 tests.

**Try it:** add entries and watch the total; double-tap Save → one entry; the card digits come
back next time.
**Docs:** `frontend.md`.
**Feedback:** 2026-12-07 — saving works. A card you don't have could be typed and saved → quick add has no digits
field: it picks one of your cards or adds one with "+ Another card" (artboards 28–29), one list of cards on the server
for quick add, settings and the check (README §5, L2.3, L7.1).

## Stage L3: edit and delete

- [x] **L3.1** Edit through the filled-in sheet, delete through `ConfirmModal`; list and totals
  follow; an edit that removes a match (README §4) puts its line back on the review list.
  *Done 2026-12-07:* `financeSlice`'s `updateEntry` (the entry replaced at once — moved if its day left the month — then
  both months asked again, and your cards) and `deleteEntry` (gone at once, then the month again); `selectEntry`.
  `EntryScreen` reads the entry, categories and cards from the slice; Edit saves through `updateEntry` (the sheet's
  spinner and save messages as in L2); photos still on the screen only (L5). The match is the server's to remove:
  `utils/entry.js`'s `editedEntry` is gone (the fake's `updateEntry` does it, tested there). Delete (artboards 30–33):
  asks, then "Are you sure?" → "Yes, delete"; the X or a tap outside closes it; it waits on the server (nothing closes it) and
  goes back once deleted, or stays with "Can't reach the server — not deleted. Try again" / "Couldn't delete it. Try again".
  `ConfirmModal` gained `onClose` (the X, no No), `busy`, `error`, `confirmVariant` — its other users unchanged. The
  review list itself is still example data until L6. 717 tests.

**Try it:** change an entry's category → the bars move; delete one → it's gone everywhere.
**Docs:** `frontend.md`.
**Feedback:** 2026-12-07 — the waiting and failure states look good, but No should go: an X on the card, or a tap
outside it, closes it; Yes asks once more, "Are you sure?" → "Yes, delete" (artboards 30–33, redrawn and signed off
the same day). Only Finance's Delete uses it; Log Out, delete account and the reminders keep Yes/No.

## Stage L4: the outbox

- [x] **L4.1 The queue** — persisted; new, edited and deleted entries wait there while the API is
  unreachable; sent on app start, back to foreground, and every minute while open; never twice.
  *Done 2026-12-09:* `utils/outbox.js` (the rules, pure) and `financeSlice`'s `outbox` (the only part persisted — the
  store's `finance` config). Save, Edit and Delete still ask the server first (the sheet waits as in L2/L3); only when it
  doesn't answer does the change wait in the outbox — the thunk is fulfilled, the sheet closes, the entry shows at once
  with "not sent" (`local-<clientId>` until sent) and counts in "Spent this month" (that month's summary counted on the
  phone by the server's own `monthSummary` while something waiting changes it). A 500 still says "Couldn't save it".
  One item per entry: an edit of an unsent entry goes into its create, a delete drops it unsent; an entry already
  waiting changes only through the outbox, so its changes reach the server in order. Never twice: one send at a time, a
  create carries its `clientId`, and a `rev` per item — one changed while it was on its way is sent again (a create
  edited meanwhile becomes an edit of the entry the server made, one deleted meanwhile its delete). `sendOutbox`: oldest
  first; stops at an unreachable server or a 5xx; a 404 of an edit or delete is done; any other 4xx (e.g. a card removed
  meanwhile) marks it refused — it stays, not sent again until it's edited or deleted (how it shows: L4.2).
  `OutboxSender` (app-wide, `app/_layout.js`, inside `PersistGate`) sends on start, back in the foreground, and every
  minute while in front. The fake gained `saves-offline` (reads answer, every change unreachable): with `offline` the
  tab itself can't load, so nothing could be added to try the outbox. 738 tests.
- [x] **L4.2 The UI follows** — "not sent" badges, `ConnectionNotice` with the count.
  *Done 2026-12-09:* no new UI — U2's badge and U4.2's two notices, wired. The badge comes with the waiting entry
  (`notSent`, on the row and the entry screen). `ConnectionNotice` gets `selectReachable` (false once a change or a send
  found the server out of reach, or the month's last load did; any answer clears it — the slice's `unreachable`) and
  `selectWaitingCount` (every item, refused ones too): "Can't reach the server — you can still add", or, the server back with
  something still to go, "N entries waiting for the server". The overlay keeps the server's order — each day newest first,
  an edited entry in its place (found on the phone: a waiting entry was listed under the day's older ones). New stories:
  the tab's `SavedUnreachable`, `Waiting`, `HebrewWaiting`; the entry screen's `NotSent`, `HebrewNotSent`. 742 tests.
  On the phone (the dev build, 2026-12-09): in "saves-offline", Coffee ₪25 added → closed at once, "not sent" on top
  of today, the notice, the total ₪7,840 → ₪7,865; still there after a reload; Dinner with Dana deleted → gone; Metro
  restarted normally → on opening both reached the fake once, the badge and notice gone, the total ₪7,715.
  Open: a change the server refused (4xx) shows just "not sent", like one still waiting — saying why is new UI (canvas
  first); asked 2026-12-09 → L4.3.

- [x] **L4.3 A change the server refused** (artboards 36–37, added 2026-12-09) — a refused outbox item (a 4xx: e.g. its card
  was removed meanwhile) no longer looks like one still waiting: a red "not saved" badge on its row and on the entry,
  and its own red notice on the tab, "1 entry the server didn't take — open it to fix", which opens it. The entry shows a
  red box, "The server didn't take this entry", why in plain words (a known refusal — a card no longer yours, an archived
  category — gets its own sentence; anything else "Your PC couldn't save it."), and **Edit it** and **Try again**:
  Edit sends it again with the change; Try again sends it as it is (after fixing the cause elsewhere, e.g. adding the
  card back) — refused again, it stays as it is, with the reason. Delete stays at the bottom. It still counts in "Spent
  this month" until fixed or deleted. A waiting entry keeps the orange "not sent"; with both kinds, both notices show.
  English and Hebrew. Then the demo row (34–37) comes off the canvas.
  Done 2026-12-09: `RefusedNotice`, `utils/refusal.js` (the reason from the phone's cards and categories, not the
  server's message), `retryEntry` / `outbox.js`'s `retryItem`, `ConnectionNotice`'s red notice (`refused`,
  `onOpenRefused` → the first refused entry), the red "not saved" badge on `EntryRow` and `EntryDetails`;
  `selectWaitingCount` no longer counts refused items (`selectRefusedCount`, `selectFirstRefusedId`). Stories: the
  tab's and the entry's `Refused` / `HebrewRefused`, `ConnectionNotice`'s refused ones, `RefusedNotice`'s. 752 tests.
  Checked in Storybook on the phone, English and Hebrew: matches 36–37 (Try again styled like Edit it's caps). The
  demo row and its two notes are off the canvas.

**Try it:** run the dev server in the "saves-offline" mode (the tab loads, saves don't reach the PC), add two
entries, edit one, delete another one → each shows at once, "not sent"; close the app, restart the dev server
normally, reopen → they arrive once (the fake starts afresh, so only these and the example month are there).
**Docs:** `frontend.md` (the outbox, the refused notice), `services.md#frontend`.
**Feedback:** 2026-12-09 — the queue is saved on the phone (only the outbox; entries, categories and cards stay the
server's). Asked to see what a change the PC refused looks like: demo artboards 34–37 on the canvas ("Demo: a change your
PC refused — for showing only, to be removed"): now (34–35, it looks like one still waiting) and a proposal (36–37, a red
"not saved", its own notice, the entry saying why with Edit it). The user asked for a retry too: 37 gained Try again next to Edit it (sends it as it is — e.g.
after adding the card back). Signed off the same day → L4.3. Frontend bumped to 0.7.0-test.4 (test.3 was L3's, never run) and published as a test build.

## Stage L5: photos

- [x] **L5.1 Pickers** — camera and gallery (several at once) behind `src/shared/device/`.
  *Done 2026-12-21:* `shared/device/photoPickerService.js` over `expo-image-picker` (a native module: the APK and the
  dev build need building again): the camera asks its permission first, the gallery is Android's photo picker (several,
  in the order picked, no permission); full size, no EXIF asked for (L5.2 shrinks). `app.json`: its plugin with the
  microphone blocked; the old storage permissions stay blocked. financeSlice's `pickPhotos(source)` thunk (nothing
  stored) gives each its id; the tab, the entry screen and the statement's answer sheet use it — stories and specs keep
  `pickExamplePhotos`. `PhotosField` waits on a promise; cancelled or the camera refused, nothing is added. 761 tests.
  A refused camera (asked 2026-12-21; artboards 34–35, signed off the same day): `CameraBlockedNotice` under Camera /
  Gallery, as Home's candle reminder — "No access to the camera — allow it in Android's settings to take photos.
  Gallery still works." and Open settings (`openCameraSettings`, the app's page in Android's settings); gone with the
  next pick or the sheet. Stories: `CameraBlockedNotice`'s, `PhotosField`'s `CameraRefused` / `HebrewCameraRefused`.
  764 tests. Installed on the phone as 0.7.0-test.5, not yet tried there.
- [x] **L5.2 Shrinking** — ~1600 px JPEG, EXIF (incl. GPS) removed, before anything else.
  *Done 2026-12-21:* `photoPickerService`'s `shrinkPhoto` over `expo-image-manipulator` (another native module: a new
  build): decoded upright (Glide applies the EXIF rotation), the longest side to 1600 (`shared/utils/photoSize.js`'s
  `shrinkResize`, never enlarged), saved again as an 80% JPEG even when already small — Android's `Bitmap.compress`
  writes no EXIF, so the location goes. The picker's full-size copy in the app's cache is deleted (only there); the
  decoded images are released at once. `pickPhotos` shrinks each as it's picked, one at a time (each full-size decode
  is ~48 MB for 12 MP), before the sheet sees it; one that can't be shrunk is left out, the rest kept. 775 tests.
  Open: a 200 MP photo decodes at full size (~800 MB) and is likely left out — rare, the camera saves 12 MP by
  default. On the phone (the dev build, 2026-12-21): a photo added in the sheet came out 1200×1600, 184 KB, with no
  EXIF block at all (only the colour profile) — read from the dev build's cache over adb (`run-as`; the release APK's
  files can't be); the picker's `ImagePicker/` copy was gone.
- [x] **L5.3 Queue** — photos ride the outbox after their entry; a progress ring per photo.
  *Done 2026-12-21* (artboards 36–37): a persisted `photoQueue` in financeSlice (`utils/photoQueue.js`), apart from the
  outbox: `changePhotos` takes the list wanted — a new photo is copied into the app's storage
  (`shared/device/photoStore.js`; the cache may be emptied) and queued, the × on a sent one queues its delete, on one
  not sent yet drops it with its file, on one on its way deletes it once there. `sendPhotos` goes after the outbox, one
  at a time: an upload of a new entry waits for the entry and then goes to its id; the kept file is deleted once sent.
  The real upload reports its progress (`httpClient`'s `authorizedUpload`, over `XMLHttpRequest`); the fake goes up in
  tenths. On screen 3 each photo from the phone shows `waiting` (a clock, "Waiting for the server"), `sending` (a
  `ProgressRing` filling, its real %) or `refused` ("The server didn't take this photo", Try again); the large photos
  got an × that asks "Delete this photo?" first. The row: "3 pics · 1 wait · 1 fail" (wait orange, fail red).
  The server's photos come from `attachmentImage` (`loadPhotoImages`); `photosOf` is left for the screens still on
  example data. Stories: `PhotoStrip`'s `States` / `StatesSmall` / `HebrewStates` / `Sending` (the ring filling),
  `EntryRow`'s and `FinanceScreen`'s `PhotosStillToGo` (+ Hebrew), `EntryScreen`'s `PhotosSending` / `PhotosWaiting`
  (+ Hebrew). 804 tests. Not yet tried on the phone.

**Try it:** add 3 photos (camera + gallery); check one's size and that it has no location (Claude
reads the file); offline → they wait.
**Docs:** `frontend.md`.
**Feedback questions:** Photo quality enough to read a receipt?
**Feedback:** —

## Stage L6: the monthly check against the fake API

- [x] **L6.1 Picking the file** — the real document picker (`.xlsx`); the paste text and total.
  *Done 2026-12-21:* `shared/device/documentPickerService.js` over `expo-document-picker` (a native module: the APK
  and the dev build need building again): Android's file picker, one `.xlsx`, copied into the app's cache.
  financeSlice's `pickStatementFile` (screen 4's Choose file…; cancelled, the file stays as it was) and
  `uploadStatement` (Check: the file, multipart, or the pasted text with its total; resolves the statement's `id`;
  nothing stored). Check spins while it's sent, then opens screen 5 with `?source=&id=` (screen 5 still shows the
  example timing — L6.2 follows the id). Not sent: "Can't reach the server — not sent. Try again" / "Couldn't send it.
  Try again" above Check (new words, in the same place and look as the missing-field message). The cards are still
  the example ones (L7.1). Stories: `StatementSource`'s `Sending`, `SendUnreachable`, `SendFailed`,
  `HebrewSendUnreachable`. 811 tests. *On the phone 2026-12-22* (dev build rebuilt, frontend 0.7.0-test.7): the
  picker opens filtered to Excel files, Back leaves no file, a picked `.xlsx` shows its name, Check sends it and
  opens screen 5. Paste and the not-sent messages not tried there yet.
- [x] **L6.2 Status** — polling the statement's status; the progress steps from it; each error
  from the fake's error switches; Try again after an unreachable LLM.
  *Done 2026-12-22:* screen 5 (`/finance-reading?id=&source=`) asks `fetchStatement(id)` every second while it's read
  (one ask at a time; out of reach, it keeps asking), its steps from the status, all done for 0.8 s, then the review
  replaces it; `failed` shows the statement's error (Try again → `retryStatement`), a statement the server doesn't have
  the unknown one. The fake's "error switches" are what's sent: a pasted total other than ₪7,840 → totals don't add
  up; a file name or pasted text with `not-max` / `llm` / `broken` → not a MAX file / the LLM out of reach (Try again
  then reads it) / unknown. `Statement` now has `month` ('YYYY-MM' its charges cover, once read).
- [x] **L6.3 Review and answer** — the to-review list, confirm, answer (with photos), close; the
  `ReviewBanner` from the slice (`listStatements({ status: 'needs_review' })` on every load).
  *Done 2026-12-22:* screen 6 (`/finance-review?id=`) loads the statement and its charges to answer (`fetchReview`; loading
  and can't-load with Retry); Yes, Neither and each answer go to the server at once (`confirmCharge`, `rejectCharge`,
  `answerCharge` — its photos queued behind the new entry, its month asked again); out of reach, nothing changes and it
  says so. "Neither" is kept on the server: a new route, `POST /finance/statement-lines/:id/reject` (README §6). The
  month closed counts the statement's charges and the Yes and answers given here. The banner is the newest statement
  waiting (`fetchWaitingStatements`, on load, pull-down and whenever the tab shows), on the month it covers, and opens
  its review. Stories for screens 5 and 6 bring their own state. 829 tests.

**Try it:** a full month against the fake: upload → read → answer → closed; each error.
**Docs:** `frontend.md`.
**Feedback:** 2026-12-22 — "Neither" is saved on the server (a `reject` route), not only on the screen. The fake's errors
are chosen by what's sent (a wrong pasted total, or `not-max` / `llm` / `broken` in the file name or text).

## Stage L7: the real reminders and settings

- [x] **L7.1 Settings** — the cards in Finance settings and the monthly check are your cards from the server (L2.3):
  billing day through `PATCH /finance/cards/:id`, Remove card through `DELETE`, "+ Another card" through `POST`;
  reminders on/off and their one time (where they're kept: to decide before L7 — 2026-12-07). The Categories screen
  (rename, archive, Restore, add) through `PATCH`/`POST /finance/categories` too (added 2026-12-07).
  *Done 2026-12-24:* the settings, the categories and the monthly check ask the server on opening ("Loading…" or why not,
  with Retry — `FinanceStatus`). A billing day is saved on every tap (`setBillingDay`: shown at once, back if refused),
  Remove card and "+ Another card" (a 409 opens it all the same) through the server; one that didn't take says "not saved
  yet" / "Couldn't save it" under the cards. Categories: `updateCategory` (rename, archive — said in its sheet — Restore,
  409: the name is taken). The reminders' switch and time are `financeSlice`'s `reminderSettings`, persisted on the phone
  (on, 21:00 to start). `utils/settings.js` went (the server keeps the cards); the add field offers no cards (yours are all
  listed). 833 tests.
- [x] **L7.2 Statement-day reminder** — a new reminder kind in `ReminderScheduleManager` (the
  30-day window), one per card; tapping opens screen 4 with that card.
  *Done 2026-12-24:* `schedulePlan.js`'s statement days: one per card, its billing day each month (the month's last day
  when it has fewer) at Finance's one reminder time, while the switch is on — "Statement day · MAX ••4821", opening
  `/finance-check?card=4821`. The phone plans them from `financeSlice`'s `reminderCards` (persisted: digits, issuer, billing
  day, refreshed whenever your cards load or change), so they keep moving with the app closed. `ReminderScheduleManager`
  reconciles when the switch, time or that copy changes; the notifications prompt counts them. 841 tests.
- ~~**L7.3 Evening reminder** — daily at the set time; tapping opens the quick-add sheet.~~ *Dropped 2026-12-24:* the
  user found a daily nudge annoying; Finance's only reminder is the statement day.

**Try it:** set the billing day to today and a time 2 minutes away → it fires and opens the
check; reboot the phone → it still fires.
**Docs:** `frontend.md`, `docs/specs/services.md#frontend` (the new reminder kinds); `docs` agent
sweep for the end of Phase L.
**Feedback:** 2026-12-24 — the reminders' switch and time are kept on the phone (it schedules them; an exception to
"Finance keeps nothing on the phone", up for review at Phase B with the outbox); a billing day is saved on every tap, not
when its panel closes. The phone keeps a copy of your cards (digits, issuer, billing day) for the statement-day
reminders, so they come with the app unopened (also for review at Phase B); a billing day a month lacks fires on its last day.
No evening reminder (L7.3 dropped): the switch and time are the statement day's alone, on at 21:00 to start.

---

# Phase B — the server

**The backend moves to Go before B2** (decided 2026-12-31): [`../go-backend/plan.md`](../go-backend/plan.md) removes
the TypeScript services, then builds `users` over Keycloak and `finance`, both in Go. B9–B11 add a Python service, `llm`,
between Finance and FreeToken. The done stages below describe the TypeScript services as they were built.

Each stage builds one area on the server and **switches that area of the app from the fake API to
the real one**. Tests run against both, so the fake can't drift from the server.

## Stage B0: server groundwork

- [x] **B0.1 The backend runs by default** — `devops/docker-compose.yml`: Gateway, Users and
  Postgres start with a plain `up -d` (no `backend` profile), after the observability stack.
  *Done 2026-12-24:* `profiles: ["backend"]` removed from gateway, users, postgres and postgres-init; observability up
  first, then `cd devops && docker compose up -d --build` starts apk, Gateway (`127.0.0.1:8000`), Users and Postgres (both
  healthy). Every doc that said "`--profile backend`" or "starts only `apk`" follows. Found: the observability stack
  publishes Grafana, the Collector, Loki, Tempo and Prometheus on `0.0.0.0` — against this stage's "Try it"; the user
  asked for every one on `127.0.0.1` (Grafana: `http://localhost:3001` on this PC).
- [x] **B0.2 `backend/apps/finance` skeleton** — Users' layering, `build-info` + `otel`, `/health`,
  TypeORM with the `finance` schema, migrations on boot. `devops/finance/docker-compose.yml`, **no
  published port**. A `finance` component in `version/versions.json`.
  *Done 2026-12-24:* `apps/finance` (port 8002 on the Docker network, no host port), `/health` with `buildInfo('finance')`,
  TypeORM on schema `finance` (made by `postgres-init`) with `FINANCE_MIGRATIONS` run on boot — none yet — and never
  `synchronize` (money records: migrations only, unlike Users). Healthy in Docker; `finance` `0.1.0-test.1`. Docs:
  `services.md#finance`, the topology node, `docs/finance/environment.md`, its README, CLAUDE.md.
- [x] **B0.3 Gateway wiring** — a `GET /finance/ping` row (`auth: 'user'`), `finance` in Admin's
  status, contract rows in `proxy.api.spec.ts`.
  *Done 2026-12-24:* the row, a `finance` service client (`FINANCE_SERVICE_URL`, `http://finance:8002` in Docker; Gateway
  waits for Finance healthy), Finance's `PingController` (`{ ok: true, userId }`), `finance` probed by `/admin/status`;
  the `CONTRACT` row and over-the-wire service, Admin and ping tests. In Docker: no or a bad token → `401`, a fresh
  account's → `200` (the account deleted after). 142 backend tests.
- [x] **B0.4 Test tools** — test accounts. *Redefined by the user (2026-12-25): general test
  accounts, as many as a load test needs, marked by a flag in the database, passwords worked out
  from a secret, `.test` emails that only a script on the Docker network can make.*
  *Done (2026-12-25):*
  - Users: `users.is_test` (migration `1793000000000-add-users-is-test`), set from the email
    (`.test` ending) on register and email change.
  - Gateway refuses a `.test` email on register and email change (`400`, KrakenD's JSON Schema
    validator); `scripts/krakend.test.js` checks it. The app's register and change-email forms
    refuse one too ("A .test email is only for test accounts", in English and Hebrew).
  - `node scripts/test-accounts.js create [N] | list | password | token | delete <n|email|all>`:
    calls Users straight from the stack's `test-accounts` compose service (`devops/test-accounts/`,
    profile `tools`, run with `docker compose run --rm -T`, so it follows the stack's network; Users
    stays unpublished); password = HMAC-SHA256(`TEST_ACCOUNTS_SECRET`, email), the secret in
    `devops/.env`. Tested: `scripts/test-accounts.test.js`; live: 3 made, a token passed
    `/finance/ping`, a password logged in through Gateway, all deleted.
  - `scripts/finance-dev.js reset|seed` waits for B2: Finance has no tables to wipe or fill yet.

**Try it** (on the PC, with Claude): after a PC restart everything is healthy; `/finance/ping`
→ `401` without a token, `200` with the test account's; nothing listens on a host port except
Gateway (`127.0.0.1`) and `apk`.
**Docs:** `docs/specs/services.md` (finance), `architecture.md` (the node), CLAUDE.md (the backend
runs by default), `docs/finance/environment.md`, `backend/apps/finance/README.md`.
**Feedback:** —

## Stage BK: KrakenD replaces the NestJS Gateway *(added 2026-12-24)*

*Worked before B0.4* — the user moved it ahead of the rest of Phase B (2026-12-24).

Gateway only forwards requests, checks tokens and rate-limits, so we stop maintaining it as code.
The user chose [KrakenD CE](https://github.com/krakend/krakend-ce) (Apache 2.0, the official
`krakend` Docker image), configured by one JSON file. Every request still goes through Gateway on
`127.0.0.1:8000`, behind `tailscale serve`, so the phone and `serve.js` keep the same URL.

**What KrakenD CE does on its own** (checked against its docs on 2026-12-24):
- **Token check:** `auth/validator` checks the HS256 access token that Users signs.
- **The user id:** `propagate_claims` turns the token's `sub` into `X-User-Id`.
- **Header allowlist:** a header reaches a service only if `input_headers` lists it.
- **Rate limits per client IP:** `qos/ratelimit/router`, with `strategy: "ip"`.
- **Real client IP:** the router's `trusted_proxies` and `forwarded_by_client_ip` settings.
- **Unknown routes:** anything not listed returns `404`.
- **Status checks:** `/__health`.
- **Telemetry:** `telemetry/opentelemetry` sends to the Collector.

**What changes from today:**
- **No limit across all routes per IP.** CE limits per endpoint and per IP; its service-wide limit is
  Enterprise-only. The 100 per minute becomes 100 per minute on each route. The strict tier stays
  5 per minute on `/auth/register`, `/login`, `/refresh` and `/account`.
- **No request-size limit in Gateway.** `max_payload` is Enterprise-only. Each Nest service keeps
  its own body limit (Express's 100 kB JSON default). Photos and statement files will need their own
  limit when B4 and B6 add them.
- **The token key needs a file.** KrakenD reads the HS256 key from a JWK file, not from an
  environment variable. That file is built from `JWT_SECRET` when the container starts and is never
  in git.
- **KrakenD's own errors look different.** Its `401` and `429` have no body. Services' answers pass
  through unchanged (`no-op` encoding). Check whether the dormant login screens read Gateway's error
  body.
- **Admin's status needs a new home.** KrakenD can't probe services and report up or down the way
  `/admin/status` does now.

- [x] **BK.1 KrakenD next to Gateway.**
  - `devops/krakend/`: its compose file, with the image pinned to an exact CE 3.0.x tag (check
    Docker Hub first). For the test only it's published on `127.0.0.1:8010`; the NestJS Gateway
    keeps `8000`.
  - One route, `GET /finance/ping`, with the JWK built from `JWT_SECRET` and `sub` copied into
    `X-User-Id`.
  - Proved in Docker:
    - no token, a bad token or an expired token → `401`;
    - a real token → `200` with the right `userId`;
    - a forged `X-User-Id` from the client is replaced, never passed on.
  - A `/finance/*` route added without auth must fail a test.
  *Done 2026-12-24:*
  - `devops/krakend/` holds `krakend.json` (config format 4, which KrakenD 3.x requires), `entrypoint.sh` (writes the
    JWK from `JWT_SECRET` at start), its compose file (`krakend:3.0.7`, the newest official tag; `127.0.0.1:8010`) and
    a README.
  - Checked in Docker: no token, a garbage token, the wrong secret, an expired token and `alg: none` all → `401`; a real
    token → `200` with its `userId`; a forged `X-User-Id` with a real token is replaced by the token's `sub`; a forged
    one with no token → `401`. Users' tokens have no `kid` and need none. The throwaway accounts were deleted.
  - `krakend.test.js` (host): with `auth/validator` removed from the route, two of its five tests fail.
  - A new `.gitattributes` keeps `*.sh` LF on a Windows checkout, so the script still runs in the container.
- [x] **BK.2 Every route.**
  - Each `PROXY_ROUTES` row becomes an endpoint with `no-op` encoding, so status codes and bodies
    pass through.
  - The two rate-limit tiers above, and `trusted_proxies` limited to loopback and Docker's bridge
    (today's `TRUST_PROXY`).
  - In Docker: the limiter keys on the real client IP, `429` after the sixth login in a minute, and an
    unlisted route → `404`.
  - Check what the dormant login and account screens do with KrakenD's empty-body `401` and `429`.
  *Done 2026-12-24:*
  - All 10 `PROXY_ROUTES` rows are in `krakend.json`, each with `Content-Type` (and `X-User-Id` behind the token) in
    `input_headers`; the GET routes also pass every query string on (`input_query_strings: ["*"]`).
  - Rate limits: `client_max_rate` 5 or 100 per minute, `strategy: ip`. The `trusted_proxies` match
    `TRUST_PROXY`.
  - Found: without `client_capacity` (now equal to the rate), the 2nd login in a minute got a `429`.
  - Checked in Docker through `127.0.0.1:8010`:
    - every route works, including register, login, refresh, logout, the profile, `/finance/ping` and the account
      delete with its body;
    - the services' errors come through unchanged;
    - the 6th login in a minute from one client → `429`, also when the client puts a fake address at the left of
      `X-Forwarded-For`, while another client still gets through;
    - an unlisted path → `404`.
  - Differences from Gateway:
    - a known path with the wrong method → `405` (Gateway: `404`);
    - Finance stopped → `500` (Gateway: `502`);
    - KrakenD's own `401` and `429` have no body. The app is fine: its 401 handling reads only the status, and
      `parseErrorMessage` falls back to `HTTP 429`. That text only shows on the dormant login screen. **B1:** give
      `429` a friendly message.
  - `krakend.test.js` adds two tests: each route's tier and capacity, and the trusted proxies (7 tests in all).
  - The throwaway account was deleted; Finance was stopped for the check and is healthy again.
- [x] **BK.3 Admin's status.** Suggested: KrakenD's `/admin/status` sends one request to each
  service's `/health` and merges the answers, one group per service. Only tokens with
  `role: admin` get through (`roles_key`/`roles`). A service that doesn't answer is missing from the
  result, and the app shows it as down. `adminService.js` and `SystemStatus` read the new shape;
  KrakenD's own row shows its pinned version.
  The fallback, if that's awkward: the probe moves into Users behind `AdminGuard`.
  *Done 2026-12-24:*
  - KrakenD's `/admin/status`: `roles_key: role`, `roles: [admin]`; Users' and Finance's `/health` grouped under their
    names, with a 3 s timeout; a static block (`strategy: always`) adds Gateway's entry and `expected`.
  - Gateway's version comes from `versions.json` through flexible config (`FC_ENABLE`; the file is mounted as a
    settings file).
  - Checked in Docker:
    - no token → `401`, a user token → `403`, an admin token → `200` with all three;
    - an expired admin token → `401`. The log says `token is expired`, which confirms BK.1's expiry check;
    - Finance stopped → `200` without Finance (`X-KrakenD-Completed: false`); both stopped → Gateway only.
  - Found:
    - KrakenD sends anonymous usage stats to its makers by default. Now off: `USAGE_DISABLE=1`, and a test checks it.
    - Docker's clock runs 20 s behind Windows, and KrakenD refuses a token "issued in the future". This doesn't
      matter in real use, because Users signs in Docker too; test tokens from Windows need their `iat` set back.
  - App: `utils/systemStatus.js`'s `toServiceList` turns the answer into SystemStatus's rows: Gateway, then
    `expected`, with a missing service shown as down. Until BK.5 it passes the NestJS Gateway's list through
    unchanged. Finance is named in the list. Gateway has no `builtAt`, `startedAt` or latency any more, so those
    aren't shown.
  - Tests: `krakend.test.js` has 9 tests; the app has 846.
- [x] **BK.4 Tests.** These replace `backend/apps/gateway/test/`:
  - On the host, plain `node --test`: a `CONTRACT` table checked against `krakend.json`. Every
    route, its method, its auth and its rate tier; no extra endpoint; every `auth: user` route has
    the validator and `X-User-Id`; no `auth: none` route lists `X-User-Id`.
  - `krakend check` (config lint) runs in the pinned image.
  - Opt-in, like the smoke tests: the BK.1 and BK.2 behaviour over the wire, with KrakenD in Docker
    and stub services.
  *Done 2026-12-24:*
  - `devops/krakend/contract.js` lists the routes once: the old Gateway's `CONTRACT` table plus Admin's status.
  - `krakend.test.js` (host): 17 tests, one per route plus the rules.
  - `krakend.docker.js` (opt-in, about 15 s): 23 tests over the wire with `test-stub.js` standing in for Users and
    Finance, removing its containers and network afterwards. Three runs passed in a row; the very first try failed
    oddly ("event loop already resolved") and never happened again.
  - Found: KrakenD's JWT library refuses an HS256 key under 32 bytes, so every token got a `401`. The
    `.env.example` placeholder was 31 bytes. `entrypoint.sh` now refuses to start with a short `JWT_SECRET`, and a
    test checks it. The placeholders and `docs/users/environment.md` say so. The real secret is long enough.
  - The NestJS Gateway's tests go with its code in BK.5.
- [x] **BK.5 The switch.**
  - KrakenD takes `127.0.0.1:8000` and the compose service name `gateway`, so `serve.js` and the app
    are unchanged. It waits for Users and Finance to be healthy.
  - `backend/apps/gateway` goes: its code, Dockerfile, the `nest-cli.json` entry and the
    `build:gateway` script. Its old image and container are removed.
  - The `gateway` entry in `versions.json` now versions the KrakenD config. Ask the user how to bump
    it; this suggests a major.
  - `auth-kernel`'s JWT guards stay for now, because the services still use `ForwardedUserId`.
  *Done 2026-12-24:*
  - **Compose:** `devops/gateway/` now holds KrakenD: compose service `gateway` (`krakend:3.0.7`, `127.0.0.1:8000`
    → 8080), health from `/__health`, after Users and Finance are healthy, on the `observability` network.
    `devops/krakend/` was folded into it.
  - **Telemetry:** `telemetry/opentelemetry` sends traces and metrics to the Collector as `gateway`; Tempo shows
    them. Logs go to stdout only, at `INFO`.
  - **Removed from the backend:** `backend/apps/gateway`, its `nest-cli.json` project (the default project is now
    `users`), `build:gateway`, `@nestjs/axios`, `@nestjs/throttler` and `axios`, and Gateway's variables in
    `backend/.env.example`.
  - **Removed from this PC:** the old `devops-gateway` image, the orphaned `krakend` container, and dead `dist/`
    folders (`gateway`, plus `auth`, `notifications` and `reminders` from services deleted long ago).
  - **App:** `toServiceList` no longer passes the old list through.
  - **New `JWT_SECRET`** (the user asked for it): 64 characters from `openssl rand -base64 48`, the same in
    `devops/.env` and `backend/.env`. Windows' `openssl` added a carriage return, which was removed. Pushed to
    `secrets/secrets.enc`; **upload it to Google Drive**. Older tokens are no longer valid.
  - **Checked:**
    - through `127.0.0.1:8000` and through `https://<pc>.ts.net:8443` (`tailscale serve`): register `201`, ping `200`,
      Admin's status `200` with Gateway, Users and Finance, delete `204`. The test accounts are gone.
    - KrakenD tests: 17 on the host and 23 in Docker. Backend: 71 tests (12 opt-in skipped), it builds and lint is
      clean. App: 845 tests.
  - `docs-check.js` fails on 24 references to the NestJS Gateway, which BK.6 fixes. Its "services documented" check
    assumes every service is a `backend/apps/` app.
  - Version not bumped yet (the user commits after BK.6). Suggested: Gateway major, `1.0.0-test.1`.
  *Cleanup after BK.5 (2026-12-25):*
  - The user didn't want to maintain JS test files, so `contract.js`, `test-stub.js` and `krakend.docker.js` were
    deleted. That over-the-wire test did its job in BK.4.
  - `krakend.test.js` is now a set of rules over every endpoint: 16 tests, needing no edits when a route is added.
    Routes outside `/auth/` must check the token. With the token check removed, or `X-User-Id` added to an open
    route, the test fails.
  - `auth-kernel` lost what only the NestJS Gateway used: `JwtAuthGuard`, `AdminGuard` and their tests,
    `AuthTokenService` (`AUTH_TOKEN_SERVICE`), and `JsonWebTokenService.verify`. Its spec now checks that Users signs
    HS256 with `JWT_SECRET`, which is what KrakenD checks. Users and Finance were rebuilt and are healthy. Backend: 57
    tests.
  - App: `latencyMs` removed, because only the NestJS Gateway measured it. Admin rows no longer show "N ms".
  - **Bug found:** after the PC restarted overnight, Gateway was stuck restarting with `can't create /tmp/jwk.json:
    Permission denied`. On a container restart the last start's key file, owned by `krakend`, is still in `/tmp`,
    and `/tmp`'s sticky bit stops even root from overwriting it. `entrypoint.sh` now removes the file first, and a
    test checks it. Two restarts in a row both came up healthy.
  - Checked through the tailnet HTTPS address: register, ping, Admin's status (Users and Finance `ok`) and delete
    all work. The test account was deleted.
- [x] **BK.6 Docs.**
  - CLAUDE.md: the gateway bullet, the key constraints (`TRUST_PROXY` → `trusted_proxies`), and the
    `ask-my-crawl` note, since this is now a deliberate difference.
  - `services.md#gateway`, `architecture.md`'s topology, and `docs/gateway/environment.md`.
  - `backend.md` and `devops.md`: how to add a route; the services keep trusting only `X-User-Id`
    from Gateway.
  - `docs-check.js`'s maps.
  *Done 2026-12-25:*
  - **The user's calls:** the folder is `devops/krakend/` and the compose service `krakend`, so it says which program
    it is; its role is still `gateway` in Admin's status, Grafana and `versions.json`. Only compose, `krakend.json`,
    `entrypoint.sh` and the README stay there; the JS test moved to `scripts/krakend.test.js`, and
    `node --test "scripts/*.test.js"` runs it.
  - **Rewritten:**
    - `services.md#gateway` and `#libs/auth-kernel`;
    - `architecture.md` (topology node, rate-limit and trust text, compose layout);
    - `docs/gateway/environment.md` (`JWT_SECRET`, at least 32 bytes; `FC_*`; `USAGE_DISABLE`);
    - CLAUDE.md (the summary, layout, gateway bullet, `ask-my-crawl` note, commands and key constraint);
    - `backend.md`, `testing.md` and `devops.md`;
    - the env pages, READMEs and repo memory notes.
  - **`docs-check.js`:** `gateway` is a section and topology node that isn't a `backend/apps/` app. A `DOCS_MAP`
    entry covers `devops/krakend/` and the test. `backend/.env.example` says why there's no `PORT`.
  - **Checked:** `docs-check` passes all 6 checks. Script tests: 46. Backend: 57, and it builds clean (stale `dist/`
    removed); lint is clean.

**Try it** (on the PC, with Claude):
- the BK.1 and BK.2 checks against `127.0.0.1:8000`;
- `/finance/ping` from the phone over `https://<pc>.ts.net:8443`;
- the Admin tab lists Gateway, Users and Finance, and shows Finance down while it's stopped.
**Docs:** BK.6.
**Feedback:** —

## Stage B1: real login for the Finance tab

- [x] **B1.1** `AuthGate` (token renewal) mounted for Finance; the logged-out view's buttons go to
  the existing login/register screens; logged in → the tab.
  *Done (2026-12-25):*
  - `FinanceTab` (the route `app/(tabs)/finance.js`): the month logged in, else screen 9
    (`RequireAuthNotice`: why — "kept on our server" —, Log In, and "Don't have an account? Register").
    Only this tab needs login.
  - `AuthGate` mounted app-wide (after `Stack`): renews a minute before expiry and back in the
    foreground. After login or register it goes one step back, to the tab that asked (login and
    register now replace each other); Home when login was opened directly.
  - A session the server ended no longer opens login (Home and Calendar never ask): its notice
    shows on the tab's logged-out view (and on login).
  - Gateway's `429` (BK.2's note): "Too many tries — wait a minute and try again.", in both languages.
  - Stories: `LoggedOut`, `HebrewLoggedOut`, `SessionEnded`. Specs: `FinanceTab`, `AuthGate`,
    `authService` (429). Frontend 86 suites, 867 tests.
  - Finance's data is still the fake API (B2 switches it); log out is on the hidden Account tab.

**Try it:** create an account from Finance (a real-looking email: the app refuses `.test` ones
since B0.4; `node scripts/test-accounts.js delete` can't remove it — delete it from Account); close the app 20 minutes → still logged in;
Home and Calendar never ask to log in.
**Docs:** CLAUDE.md (login live for Finance), `frontend.md`.
**Feedback questions:** Stay logged in forever, or ask again after some time?
**Feedback:** —

## Stage B2: cards, categories and entries on the server

Starts after the Go backend plan ([`../go-backend/plan.md`](../go-backend/plan.md)). Code in `backend/finance`.

- [x] **B2.1 Tables and rules** — migrations for `cards`, `categories` and `entries` (§5): foreign keys to `users.users` with
  `ON DELETE CASCADE`, unique `client_id` per user. In `models`: `Agorot`, the month in Israel time, how something was
  paid, validation. Unit tests for every rule the app's fake API has.
  *Done 2026-12-31:* `00002_entries.sql`. An entry's category is referenced together with its user, so it can't be someone
  else's. `client_id` is text, not a uuid: the phone makes its own short ids. The rules the app had only in its fields (what a
  description or a category name may contain, their length) are the server's and the fake's too now.
- [x] **B2.2 Repositories** — pgx, every query by user id; integration tests on a real Postgres.
  *Done 2026-12-31:* three stores behind the interfaces in `infrastructure`, all passing `storetest`: another user's rows, five
  creates at once with one `client_id` (one entry), ten edits at once (none lost), a deleted account taking its data along.
- [x] **B2.3 Cards and categories routes** — §6, with a user's default categories made on first use. Endpoints in
  `krakend.json`. API tests, another user's id included (`404`).
  *Done 2026-12-31:* the first ten categories come in Hebrew or English by `Accept-Language`, which the app sends.
- [x] **B2.4 Entries routes** — a month's list, add (the same `client_id` twice gives one entry), edit, soft delete. An entry paid by
  card must name one of the user's cards.
  *Done 2026-12-31:* `financeApi.contract.spec.js` runs the same 16 cases on the fake and, through Gateway, on the server.
- [x] **B2.5 Test months** — `scripts/finance-dev.js reset|seed <email>`, for test accounts only.
  *Done 2026-12-31:* the app's own example month, moved to the month asked for (up to today).
- [x] **B2.6 Switch the app** — cards, categories and entries come from the real API; the outbox sends to the server. The
  outbox question in "Open questions" is settled first.
  *Done 2026-12-31:* the outbox is each account's own, and the phone keeps a copy of the categories and cards. "Today" is the
  real one. A service that's down is an empty `500` from Gateway, which the app now reads as out of reach, or nothing would have
  waited in the outbox. A `401`, `408` or `429` no longer marks an entry refused. Until B3 the phone adds the month's total up;
  photos and the monthly check stay examples until B5–B8 (the user's choice). Tried on the phone (0.7.0-test.12, over Tailscale):
  add, edit and delete, a restart, `finance` stopped (an entry added after a restart waited and arrived once), log out and in.

**Try it:** everything from U2–L4 again on the real server; stop `finance` → the outbox holds;
start it → entries arrive once (Claude checks Postgres); reinstall the app → your entries are back.
**Docs:** `docs/specs/services.md` (the routes), `docs/finance/environment.md`, Finance's README.
**Feedback:** —

## Stage B3: totals from the server

- [ ] **B3.1 The route** — `GET /finance/summary`, summed in SQL in whole agorot, spent and received by the app's rules. Tests with
  refunds, an empty month, and entries around midnight and the month's end.
- [ ] **B3.2 Switch the app over.**

**Try it:** the `SpentCard` matches the entries, also after a reinstall.
**Docs:** `docs/specs/services.md`.
**Feedback:** —

## Stage B4: photo storage (server only)

- [ ] **B4.1 Garage** — `devops/garage/docker-compose.yml`, no published port, data in
  `devops/data/garage`, a one-time setup script (the key into `backend/.env` and `secrets.js`).
- [ ] **B4.2 Storage** — a `ReceiptStore` interface in `application`, its S3 implementation in `infrastructure`. Photos are
  streamed, never held whole in memory.
- [ ] **B4.3 Photo routes** — the `attachments` table; upload, download and delete. 10 MB at most (`413`, limited in Finance:
  KrakenD CE can't), type checked from the first bytes, own read and write deadlines. Deleting an entry removes its photos.
- [ ] **B4.4 Through Gateway** — check that KrakenD streams both ways instead of buffering, and that its timeout suits a slow
  phone upload.

**Try it** (on the PC, with Claude): a photo up and down through Gateway with `curl`, same
checksum; Finance's memory stays flat during it; `reset` leaves Garage empty.
**Docs:** `docs/specs/services.md`, `architecture.md` (Garage), `devops` docs,
`docs/finance/environment.md`.
**Feedback:** —

## Stage B5: photos on the server

- [ ] **B5.1** Switch photos to the real API.

**Try it:** U7–L5 again for real; photos survive a reinstall; offline photos upload later.
**Docs:** `frontend.md`.
**Feedback:** —

## Stage B6: real statement upload and reading

Needs open question 1 and one real MAX statement `.xlsx` (card numbers blurred).

- [ ] **B6.1 Jobs** — River in `common/go`, its tables by migration: 3 tries with growing waits, the trace carried into the job,
  running jobs finished on shutdown.
- [ ] **B6.2 Statements** — `statements` and `statement_lines`; upload keeps the original in S3 and enqueues the job in the same
  transaction as the row; the status route; `failed` with its error.
- [ ] **B6.3 The MAX file reader** — a pure function in Go. Tested on the blurred sample and broken files, and fuzzed. A
  content error fails at once, without another try.
- [ ] **B6.4** Switch upload and status to the real API.

**Try it:** the real MAX file → "42 lines read · total ✓" (Claude compares with the file); each
broken fixture → its own error; Claude stops `finance` mid-read → it resumes, not stuck.
**Docs:** `docs/specs/services.md`, Finance's README (the reader's quirks).
**Feedback:** —

## Stage B7: real matching and the review list

Needs open question 4.

- [ ] **B7.1 The rules** — §4 as pure functions, table-driven tests incl. two equal Bit transfers.
- [ ] **B7.2 The routes** — to-review, confirm and reject; editing a matched entry removes its match as in §4.
- [ ] **B7.3** Switch the app over.

**Try it:** `seed` a month that partly matches the sample → only the unmatched lines are listed;
the two equal Bit transfers → a question, never a silent match.
**Docs:** `docs/specs/services.md`, Finance's README (the rules).
**Feedback questions:** Does the list ever ask about something you did report? (A matching bug —
the most important feedback of the plan.)
**Feedback:** —

## Stage B8: answering and closing on the server

- [ ] **B8.1 The answer route** — makes the entry and links it in one transaction; the statement closes when nothing is
  left. Two answers to one line at once make one entry.
- [ ] **B8.2** The banner from the server; switch the app over.

**Try it:** a full real month, upload to "closed"; the month's total equals the statement's.
**Docs:** `docs/specs/services.md`; `docs` agent sweep (the feature works end to end without the LLM).
**Feedback questions:** How long did the whole check take? What would make it faster?
**Feedback:** —

## Stage B9: the LLM and its Python service (server only)

Needs open question 3.

- [ ] **B9.1 The three checks** (§8), recorded here: JSON-schema output? Docker with the GPU or the
  host only? Which MoE model fits beside Keycloak, and how long a month takes.
- [ ] **B9.2 FreeToken** — its service (or the host setup, `127.0.0.1` only).
- [ ] **B9.3 The Python agent** — `.claude/agents/backend/backend-python.md`: writing rules, debugging, tracing.
- [ ] **B9.4 The `llm` service** — `backend/llm`: `/health`, telemetry, prompts, the shape of the model's answer checked.
  No published port, no database. Its API in `backend/contracts`; Finance's Go client for it, with a timeout.

**Try it** (on the PC, with Claude): a fixed prompt → valid JSON, timed; one trace from Finance through `llm`; nothing
listens beyond loopback / the Docker network.
**Docs:** `docs/specs/services.md`, `architecture.md`, the env pages of `llm` and Finance.
**Feedback:** —

## Stage B10: pasted statements

- [ ] **B10.1 Extracting rows** (Python) — the prompt, and tests on saved texts and answers.
- [ ] **B10.2 Paste** (Go) — paste + total; §4's checks stay in Finance (amounts appear in the text, rows add up);
  `POST …/retry` queues the kept text again. Tests with a fake `llm`.
- [ ] **B10.3** Switch paste to the real API.

**Try it:** paste a real month → same result as its file; cut a few lines → the totals error;
stop `llm` or FreeToken → after 3 tries, "Couldn't reach the LLM".
**Docs:** `docs/specs/services.md`.
**Feedback questions:** Paste or file — which will you actually use?
**Feedback:** —

## Stage B11: the LLM ranks unclear matches

- [ ] **B11.1 Ranking** (Python) — candidates in, an order and a reason out. Finance drops any id it didn't send.
- [ ] **B11.2 Using it** (Go) — never turns a line `auto_matched`; a down `llm` means unranked candidates, never a failed
  statement.

**Try it:** a month with two equal Bit transfers → is the likely one first?
**Docs:** `docs/specs/services.md`, the READMEs of Finance and `llm`.
**Feedback questions:** Keep the LLM's guesses, or are they noise?
**Feedback:** —

## Stage B12: clean-up

- [ ] **B12.1** The fake API leaves the app bundle (kept for tests and stories only); leftover
  example data out of the APK.
- [ ] **B12.2** Final `docs` agent sweep: CLAUDE.md "What's implemented", `docs/specs/`, the
  READMEs, the agent guides.

**Try it:** a clean install of the release APK, log in, everything there.
**Docs:** the sweep above.
**Feedback:** —

## Open questions

- ~~**For Phase B (raised in L4.1, 2026-12-09)**~~ — decided 2026-12-31: (a) the phone keeps a copy of the categories and cards, so
  an entry can be added with the PC out of reach since the app started; (b) what waits when you log out is kept for your
  account, and never sent as another.

1. **Paste or file?** Copying from MAX's website or downloading its Excel? Needed before B6: one
   real MAX statement file, card numbers blurred.
2. **The billing day** of your MAX card — the default for L7's reminder.
3. **The PC's GPU and RAM** (Keycloak takes about 1.25 GB) — decides which model FreeToken can run (B9).
4. **Installments:** report a 12-payment purchase once (full price) or as the monthly payment?
   Needed before B7.
5. ~~**Evening reminder:** on or off by default (L7).~~ — dropped with L7.3 (2026-12-24).
6. **When do real entries start?** After B2 (entries saved on the server), or only after the whole
   plan? Until then everything is tried on the test account.
7. ~~**The dev client**~~ — decided 2026-10-27: the dev build, a separate app next to the real one
   (U0.0).

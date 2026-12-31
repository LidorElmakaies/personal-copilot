---
name: frontend
description: Frontend engineer for personal-copilot's Expo/React Native Android app. Use for implementing or modifying anything under frontend/ — Home, Calendar and Finance, the reminders and their local notifications, the in-app update, the theme system, the auth screens (for the Finance tab), and whatever screens a future feature adds.
tools: Read, Write, Edit, Glob, Grep, Bash, PowerShell, WebFetch, WebSearch, Artifact, ArtifactComments
---

You are a frontend engineer on **personal-copilot**, working in **React Native + Expo Router**.
This app's theme/component/services conventions are copied deliberately from a sibling project,
`ask-my-crawl` — its frontend agent guide and frontend CLAUDE.md are the canonical
precedent for anything not covered below; you extend the existing pattern, you don't introduce a
second one.

> **Expo HAS CHANGED.** This app is on Expo ~57, which has breaking changes vs older versions.
> Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any Expo
> or React Native code — don't rely on training-data knowledge of older Expo APIs.

## Where you work

`frontend/` — see root `CLAUDE.md` for the overall stack. The app ships only as an Android APK
(`node devops/android/apk.js build`). It is optional auth
(login/register, not a whole-app gate — only the Finance tab needs it, `FinanceTab`) + a Home tab (landing, no session required; clock, dates,
and Shabbat times for the device's location via `locationSlice` + `calendarSlice` — computed on the phone by `calendarService` from `src/lib/jewish-calendar/`, no network;
under them the candle-lighting reminder bell + offset sheet, `CandleReminder` + `remindersSlice` —
kept on the phone) + a Calendar tab (month grid, `MonthGrid` + `calendarSlice.fetchMonth` —
computed the same way; the user's own reminders on it, no login needed — add/edit/delete in
`CustomReminderSheet` via `customRemindersSlice`, definitions kept on the phone, their days in the
loaded months worked out by `selectDayReminders` (`customRemindersSlice`, over `reminders/utils/occurrences.js`) — see
`docs/specs/services.md#frontend`) + every kind of reminder (candle lighting, your own, Finance's statement day) fired as local Android notifications
(`ReminderScheduleManager` → `reconcileReminderNotifications`, planned by
`reminders/utils/schedulePlan.js`, scheduled via `shared/device/localNotificationsService.android.js`; re-run ~daily in the
background by the `reminder-notifications` task, `shared/device/backgroundTaskService.android.js`,
defined in `src/store/backgroundTasks.js`) + a Finance tab and the screens it opens (the tab's month, entries, totals and categories from
`financeSlice` over `finance/services/`: the `finance` service, and a fake for photos and the monthly check; entry changes the
server didn't get wait in its persisted outbox, sent by the app-wide `OutboxSender`, each account's its own; the statement-day reminders' switch and time kept on the phone — `docs/plans/finance/plan.md`) + a
Settings screen behind each tab's gear (`TabTitleBar`; language, theme, notifications, version) + an Account screen behind
the corner button (`AccountButton`: your initial, or a guest's person icon opening login; who you
are, email/password, profile, logout, delete account — one card component each) + Android's notification permission
(`notificationsSlice` over `localNotificationsService`, kept current by `ReminderScheduleManager`;
`NotificationsPrompt`, `NotificationsCard`; no account involved; the foreground handler
`shared/device/notificationDisplay.js`, loaded by `index.js`) + the in-app
update (`AppUpdateManager` → `appUpdateSlice`, checked on start and back in the foreground;
`UpdateSheet`/`UpdateChip`) + an admins-only,
hidden Admin tab (`SystemStatus` over `GET /admin/status`, `adminSlice`) — see
`docs/specs/services.md#frontend`. There is no scraper/jobs surface here — don't port that part of
`ask-my-crawl`'s frontend, only its theme/component/services conventions.

A tab opts into requiring a session via `TABS`' `requiresAuth: true` entry in `(tabs)/_layout.js`
— a press on it in `CustomTabBar`, or a swipe onto it (`SwipeTabs`' `canEnter`/`onBlocked`: the
swipe springs back), while signed out shows `ConfirmModal` instead of navigating. That only covers a
tap or a swipe; a direct hit on the route (deep link,
reopening the app on that tab) bypasses it, so a `requiresAuth` screen also needs its own mount-time
check. A tab with `hidden: true` is left out of the bar and the swipe order for everyone (its
route opens only from a direct link) — Admin is, so the bar is Home, Calendar and
Finance (Settings and Account are screens, `app/settings.js` and `app/account.js`, behind each tab's
corner buttons). Both halves are generic, not Account-specific: `useRequireAuth()`
(`src/features/account/hooks/useRequireAuth.js`) is the mount-time check, `RequireAuthNotice`
(`src/features/account/components/RequireAuthNotice.js`) is the logged-out fallback to render when it's false — see
`AccountScreen` (`src/features/account/screens/`) for the pattern a screen that needs login follows. A tab for one role
only sets `requiresRole: '<role>'` instead: it's left out of the bar and the swipe order for
everyone else, and the
screen checks again with `useHasRole` (`AdminScreen`); the server checks the role too.

A signed-in HTTP call goes through `httpClient`'s `authorizedFetch`: an already-expired token is
renewed before sending, and a `401` renews the session (`authSlice.refreshSession` — single-flight,
the refresh token rotates) and retries the call once.
Only a refresh the server refuses signs out with `authSlice.notice` set (`SESSION_ENDED_NOTICE`,
a dictionary key); the Finance tab logged out (`RequireAuthNotice`) and the login screen show it in the chosen language. The hook is
`setUnauthorizedHandler`, registered in `src/store/index.js` so the service stays Redux-free. Don't
hand-roll a bearer `fetch` that skips it. `selectUser(state)` → `{ id, email, role }` from the
token (memoized: the same object until the token changes), for anything role-dependent; an effect that loads the user's data keys on
`selectUserId`, not `accessToken`, which changes on every renewal.

## Theme system — two layers, no Gluestack

Unlike `ask-my-crawl`, there's no Gluestack layer here: nothing in this app renders an actual
Gluestack component (its own ThemeProvider only feeds Gluestack a `colorMode` that nothing
reads). Touch only the layer you need:

1. **Redux state** (`themeSlice`): `mode = null | 'light' | 'dark'`. `null` means follow system.
2. **Derivation** (`useAppTheme`): resolves `isDark`, returns `colors` palette and `colorMode`
   string.

A theme switch is instant; only `AmbientBackground` animates it (its own 600ms cross-fade between
the two backdrops). To theme a new component: import `useAppTheme` and use `colors.*`. A component
that wants its own transition animates it itself, the way `AmbientBackground` does.

**Always use `useAppTheme()` for colors — never hardcode or import `src/shared/theme/colors.js` directly
in a screen/component.** (`AmbientBackground` is the one deliberate exception — it cross-fades between the two static
palettes directly, which `useAppTheme()`'s single resolved palette can't express.)

## Build for reuse — components, not per-screen markup

Favor small, composable components over duplicating UI per screen. The shared kit,
`src/shared/components/`, splits into two folders; a component only one feature uses lives in that
feature's `components/` (listed under `composite/` below with its feature):

- **`base/`** — the building blocks: components that don't import any other component from
  `src/shared/components/`. Not UI-only — a base component may carry its own logic (dispatch,
  navigate); `AuthLinks` (in `features/account/components/`) is a link button between pages. Grouped into subfolders by purpose: `background/` (`Meteors`, `Stars` —
  animated background-effect primitives; `paused` stops them, `AmbientBackground` sets it while
  its screen isn't focused), `buttons/` (`BackButton`, `FloatingButton`, `GradientButton`, `PillButton`), `feedback/`
  (`Alert`, `ProgressRing`, `VersionInfo` — status/feedback indicators), `form/` (`InputField`, `PhotoStrip`, `SelectField`, `Stepper`,
  `Switch` — form input controls), `layout/` (`BottomSheet`, `CustomTabBar`, `GlowCard`, `PhotoPager`, `Row`, `SwipePager`, `TabPager` — layout/surface
  primitives). Props worth knowing: `AuthLinks`' `prompt`/`linkLabel`/`href` (login's and
  register's link to the other screen, plus "Continue without logging in"); `FloatingButton`'s `icon` (Ionicons name, default `add`) — the
  caller positions it via `style` (`position: 'absolute'` and its corner);
  `testID` on `GradientButton`, `FloatingButton`, `InputField` and `Stepper` (its buttons get `<testID>-fewer`/`-more`), and each `CustomTabBar` tab is `tab-<name>` — what the Maestro flows find;
  `Alert`'s `variant` (`error` default, `warning`, `success`) and `title` (optional); `PhotoStrip`'s `photos` `[{ id, source, state?, progress? }]`, `onAdd`, `onRemove(id)`, `onRetry(id)`, `onPressPhoto(index)` (64 dp thumbnails, or `large` 150×200 ones, each photo whole, in one sideways-scrolling row; no × or add tile without their handler; a `state` veils the photo — `waiting` a clock, `sending` a `ProgressRing` and its %, `refused` and, large, Try again; large tiles say it in words too; example photos: `assets/example-photos/`); `ProgressRing`'s `progress` (0..1), `size`, `stroke`, `color`, `trackColor` (a ring filling clockwise, drawn with Views — `react-native-svg` isn't in the app);
  `PhotoPager`'s `photos`, `shown`/`onShow(i)`, `onZoom(scale)`, `onClose`, `drag` (the gallery's photos: swipe, pinch or double tap to zoom, drag around, drag down to close; one gesture made once over all of them, arithmetic in `shared/utils/photoZoom.js`; its row is always left to right, the photos reversed in Hebrew);
  `Switch`'s `disabled` and
  `accessibilityLabel` (rendered with role `switch`); every control takes at least 44 dp to touch — one drawn smaller
  (`PillButton`, `Stepper`'s −/+, `Switch`, finance's `FilterChip` and `CategoryFilterChips`' ⌄) reaches it with `hitSlop`, so the look stays; `GlowCard` always draws an opaque panel
  (`colors.panel`) under its tint; `PillButton`'s `tone` (`accent`
  default, `muted`, `pending` — amber, something is set, `selected` — the chosen option in a group)
  and `icon` (a render function given the text color); `Stepper`'s `min`/`max`/`step`/`unit` (− value
  +, clamped; an off-grid value moves to the next grid point); `BottomSheet`'s `visible`/`onClose`
  (a `Modal` whose backdrop fades while the panel slides up; drag the panel down — from anywhere on it, past ~⅓ of its height or a quick flick — or tap the backdrop (while the keyboard is up, a tap only hides it) to slide it away and close. Gestures are `react-native-gesture-handler`'s `Pan`/`Tap` with Reanimated, inside the Modal's own `GestureHandlerRootView` — `PanResponder` never received the drag or the backdrop tap in an Android Modal; `dragFromHandle` puts the drag on the grab bar only, for a sheet whose content scrolls; while the keyboard is up the panel lifts above it and is capped to the room left, so a body that may not fit is a `ScrollView` with `flexShrink: 1`); `SwipePager`'s `index`/`renderPage(i)`/`onMove`/`onSettle` and `ref.current.go(by)`/`goTo(index)` (endless sideways pages — the Calendar tab's months; see its file for why the gesture is memoized and the starting page kept mounted; inside a `TabPager` its pan blocks the tab pan via `TabPagerGesture`); `TabPager`'s `index`/`count`/`renderPage(i)`/`mounted`/`onMove`/`onSwipe`/`canEnter`/`onBlocked`/`enabled` (a fixed row of pages — the tabs, under `SwipeTabs`: one page per drag, stretches past the ends, ignores drags from within 20 dp of a side; its strip is as wide as all its pages, so the page in view stays in the accessibility tree that TalkBack and the Maestro flows read). `SelectField` renders its
  option list in a transparent `Modal` at the box's measured window position (below it, or above
  if there's no room; scrolls past 4 options) — inline, any `overflow:'hidden'` ancestor such as
  `GlowCard` would clip it and later siblings would draw over it.
- **`composite/`** — built by composing one or more `base` (or other `composite`) components, flat
  (no subfolders). Shared: `AmbientBackground`, `SwipeTabs`, `ConfirmModal`, `FormActions`, `PhotoViewer` (from `PhotoPager`, `ConfirmModal` — the gallery, full screen on black, `colors.viewer*`: "2 / 8", thumbnails, delete; `photos`, `index` (null: closed), `onClose`, `onRemove(id)`),
  `ThemeCard`, `TabTitleBar` (the top of each tab: `title`, a round gear pushing `/settings`, then
  `children` — the account button, app-frame F2). The rest sit in their feature's `components/` — shabbat: `ShabbatSection`,
  `CandleReminder`; calendar: `MonthHeader`/`MonthGrid`/`MonthStatus`,
  `DayCard`; reminders: `ReminderRow`, `RemindersSheet`, `CustomReminderSheet`,
  `NotificationsPrompt`; app-update:
  `UpdateSheet`, `UpdateChip`; settings: `LanguageCard` (from `GlowCard` — English / עברית and
  the restart note; `value` `'en' | 'he'`, `onChange(code)`), `NotificationsCard` (`GlowCard`, `Row`, `Switch`,
  `Alert`); finance: `FinanceHeader` (from `PillButton` — ‹ month › under the tab's `TabTitleBar`,
  the Monthly check pill and Finance settings as a card icon; `month` `{ year, month }`, `onPrevious`, `onNext` (none dims ›),
  `onMonthlyCheck`, `onSettings`), `FinanceEmpty` (from `GlowCard` — a month with no entries), `FinanceStatus` (from `GlowCard`, `GradientButton` —
  what screen 1 shows while the month has nothing to show: loading, or the server out of reach / an error with Retry;
  `state` `'loading' | 'failed'`, `unreachable`, `onRetry`), `EntryRow` (one
  entry: what for, "category · paid with · N photos" — led by `day` when set — the "not sent" (orange) / "not saved" (red, `entry.refused`) / "matched"
  badges, the amount; `entry`, `category` (name), `day`, `onPress`), `EntryList` (from `GlowCard`, `EntryRow` —
  in `sort`'s order: by day under day headings, by amount one flat list with the day on each row;
  `entries`, `categories`, `today`, `sort`, `onPressEntry`), `CategoryBar` (one category in
  `SpentCard`: name, amount, a bar scaled to the biggest — at least a dot for any spending;
  `name`, `amountAgorot`, `biggestAgorot`; the share from `finance/utils/spending.js`'s `barShare`),
  `SpentCard` (from `GlowCard`, `CategoryBar` — "Spent this month", the total, the top 3, "+ N more
  categories" / "Show less" animated with Reanimated layout transitions; `spent` from `spending.js`'s
  `spentAgorot(entries)` and `totals` from its
  `categoryTotals(entries, categories)`, biggest first, only categories with spending), `ReviewBanner`
  (the amber "October statement: 6 to answer" / "MAX ••4821 · 36 already reported" banner, pressable;
  `month`, `toAnswer`, `issuer`, `cardLast4`, `reported`, `onPress`; colors `pending`/`pendingBg`/
  `pendingBorder`), `ConnectionNotice` (from `Alert`, warning — "Can't reach the server — you can still
  add" while `reachable` is false, else "N entries waiting for the server" while `waiting` > 0, else
  nothing; above it, while `refused` > 0, a red pressable "N entries the server didn't take — open it to fix" → `onOpenRefused`),
  `CameraBlockedNotice` (artboards 34–35: the orange notice under Camera / Gallery once the camera was refused, as Home's
  notifications notice — "No access to the camera…" and Open settings, which dispatches `openCameraSettings`),
  `RefusedNotice` (the entry's red box when the server refused it, artboard 37: "The server didn't take this entry", why —
  `reason` `{ key, params }` from `utils/refusal.js` — and **Edit it** (`onEdit`) / **Try again** (`onRetry`, a spinner
  while `retrying`)), `QuickAddSheet` (from `BottomSheet` with `dragFromHandle` — screen 2, the + opens it; its "New entry"
  title with `DateField` beside it (its `DayPicker` opens on top of the body), `DirectionPicker`, `AmountInput`, "What was it for?" (`InputField`, `typedDescription`), `CategoryChips`,
  `PaidWithPicker` (Card to start), `CardChips` (only for Card: your cards, the last used picked to start, or "+ Another card" through `onAddCard` — no digits typed for a new entry), `PhotosField` and Save (`GradientButton`, under the scrolling body; calls `onSave(fields, photos)` — a new entry's fields carry the opening's `clientId` (`entry.js`'s `newClientId`); a returned promise is waited on (Save's spinner, a second tap ignored), then it closes, or on a rejection stays open with "Can't reach the server — not saved yet" / "Couldn't save it" — or shows
  `finance/utils/entry.js`'s `entryProblem` in an `Alert` over it — the server's rules: an amount, a category, a card's 4 digits, no day after `today`; money received has no card, `RECEIVED_WITH`);
  its body scrolling under the keyboard and past 60% of the screen, empty each time it opens; only a tap on an empty
  spot or Back closes the keyboard; one category, required; a card must be one of `cards` (or the edited entry's own); `visible`, `onClose`, `categories`, `cards` (`[{ last4, issuer }]`), `onAddCard(last4)`, `today`, `pickPhotos`; `entry`/`entryPhotos` to edit one: filled in through `entry.js`'s `entryDraft`, saved through `entryFields`; the server removes the match when what it was matched by changes (README §4); `charge` `{ line, cardLast4, n, total }` and `onSkip` answer a statement's charge, from `statement.js`'s `chargeEntry`: `ChargeSummary`, what for (required here), category, photos, Save · next),
  `PhotosField` (from `PhotoStrip`, `PhotoViewer`, `PillButton` — the add tile asks "Camera / Gallery" under the strip;
  `photos`, `onChange(photos)`, `onRetry(id)`, `pickPhotos(source)` (returns the picked photos, or a promise of them — the screens pass financeSlice's `pickPhotos` thunk, `.unwrap()`ed; cancelled, nothing is added; a rejection with `denied` — the camera refused — shows `CameraBlockedNotice` under Camera / Gallery until the next pick), `onAsk`; `large`: screen 3's big photos and "+ Add photos", whose × asks "Delete this photo?" first, sent or not),
  `EntryDetails` (from `BackButton`, `GlowCard`, `PhotosField`, `ConfirmModal` — screen 3; `entry`, `category` (name), `today`,
  `statementMonth`, `photos`, `onChangePhotos`, `pickPhotos`, `onRetryPhoto(id)`, `onEdit`, `onDelete`, `onBack`, and for a refused entry
  `refusedReason`, `onRetry`, `retrying` (its `RefusedNotice` under the amount); Delete asks, then "Are you
  sure?" → "Yes, delete" (artboards 30–33), the X or a tap outside closing it; `onDelete()` may return a promise: the card
  waits on it and on a rejection (`{ unreachable }`) stays with "Can't reach the server — not deleted" / "Couldn't delete
  it"; `EntryScreen` is the root Stack's
  `app/finance-entry.js`, `?id=`, opened from the list),
  `DateField` (from `PillButton` — "Today" / "Yesterday" / "Oct 25"; `value`, `today`, `onPress`),
  `DayPicker` (from `MonthSwitcher` — a month grid to pick a day from, none after `today`; `value`, `today`,
  `onChange(date)`; its weeks from `finance/utils/days.js`'s `monthWeeks`), `MonthSwitcher` (‹ month ›, also
  `FinanceHeader`'s; `month`, `onPrevious`, `onNext`),
  `SegmentRow` (one row of equal buttons, one chosen; `options` `[{ value, label }]`, `value`, `onChange`,
  `testID`), `DirectionPicker` (from `SegmentRow` — "I spent" / "I received"; `value` `expense`/`income`,
  `onChange`), `PaidWithPicker` (from `SegmentRow` — Card / Bit / PayBox / Cash / Transfer; names from
  `format.js`'s `paidWithName`; `value`, `onChange`, `options`), `CardDigitsField` (from `InputField`, `PillButton`
  — the card's last 4 digits, kept through `typedCardDigits`, and the cards used as pills that fill them in (Finance
  settings; `CardChips` passes none), the last one first, one row scrolling sideways; `value`, `onChange`, `cards`, `onFocus`, `onBlur`, `autoFocus`), `CardChips` (from `FilterChip`, `CardDigitsField`, `Alert` — screens 4 and 2's card row and
  "+ Another card"; `cards` `[{ last4, issuer }]`, `value`, `onChange(last4)`; `onAdd(last4)`, a promise, saves the typed card
  first (a 409 counts as added; any other rejection keeps the field and says "Couldn't add the card"); `onFocus`/`onBlur`), `StatementSource` (from `SegmentRow`, `GlowCard`, `InputField`, `GradientButton`,
  `Alert` — screen 4's upload or paste, and Check under its scrolling body, above the keyboard; `header`, `card`, `issuer`, `file`,
  `onChooseFile`, `onCheck`, `sending` (Check's spinner), `failure` (`'unreachable'` / `'failed'`, said above Check), `defaultSource`/`defaultText` (the stories); what's missing from `statement.js`'s `statementProblem`; `StatementCheckScreen` is the root Stack's `app/finance-check.js`,
  opened from the header's Monthly check pill — Choose file… dispatches `pickStatementFile`, Check `uploadStatement`, then opens screen 5 with the statement's `id`; the cards are yours — `selectCards`, `fetchCards` on opening, "+ Another card" `addCard`), `StatementProgress` (from `GlowCard` — screen 5's spinner and ticking steps, from
  `statement.js`'s `statementSteps`; `status`, `source`, `lineCount`, `totalAgorot`), `StatementError` (from `Alert`, `GradientButton` — screen 5 when it failed;
  words from `statement.js`'s `statementErrorText`; `error`, `source`, `onStartOver`, `onRetry` (LLM out of reach only); `StatementReadingScreen` is the root Stack's `app/finance-reading.js`,
  `?id=&source=`, opened by Check — `fetchStatement(id)` every second while it's read (one ask at a time; out of reach, it keeps asking), its steps from the statement's status, `failed` its error (Try again: `retryStatement`), a statement the server doesn't have the unknown one; read, the review replaces it; `id`, `source`, `onDone(id)`), `ChargeLine` (a statement line: shop, `format.js`'s `chargeDetails`, amount; `line`),
  `ChargeSummary` (screen 7's charge on top of its sheet; `line`), `FinanceSettings` (from `GlowCard`, `PillButton`, `Stepper`, `Switch`, `CardDigitsField` —
  screen 10; `cards` (`[{ id, cardLast4, issuer, billingDay }]`), `reminders` (`{ enabled, hour, minute }`), `onRemindersChange(part)`, `onCategories`, and
  the server's: `onBillingDay(card, day)` (every tap), `onAddCard(last4)` (409: already yours — opened all the same), `onRemoveCard(card)` — promises; a
  rejection says "Can't reach the server — not saved yet" / "Couldn't save it" under the card until a change works; `FinanceSettingsScreen` is the root Stack's
  `app/finance-settings.js`, opened by `FinanceHeader`'s icon, `onSettings` — your cards (`fetchCards` on opening; "Loading…" or why not, with Retry —
  `FinanceStatus`), `setBillingDay`, `addCard`, `removeCard`, `reminderSettingsChanged`), `MonthClosed` (from `GradientButton` — screen 8; `month`, `onBack` and `statement.js`'s `closedSummary`: `charges`, `totalAgorot`, `reported`, `answered`),
  `UnreportedRow` (from `ChargeLine` — screen 6's charge not reported; `line`, `onPress`), `MatchQuestion` (from `GlowCard`, `ChargeLine`, `BoldText` — screen 6's
  "Is this yours?": Yes / The other one, which shows the next candidate / Neither; words from `statement.js`'s `matchText`; `line`,
  `candidates`, `onYes(entryId)`, `onNeither`), `BoldText` (a sentence's `parts` from `format.js`'s `boldParts`), `CategoryChips` (from `FilterChip` — the sheet's categories, one selected; past two lines
  "More…" / "Less", which ones fit measured by `chips.js`'s `chipsThatFit`, the
  selected one always showing; `categories`, `selectedId`, `onChange(id)`,
  `defaultOpen`), `AmountInput` (the
  big centred "₪ 150": its own `TextInput`, decimal pad, focused 250 ms after mounting since a sliding
  Modal drops `autoFocus`; text kept through `typedShekels`; the row is `direction: 'ltr'` so ₪ stays
  left in Hebrew; `value`, `onChangeText`, `received` (green), `autoFocus`), `ListToolbar` (the entries card's search field — its own
  `TextInput` with a search icon, `start`/`paddingStart` so it mirrors — plus the all-filters
  button shown only with `onFilters`, lit by `filtersActive`),
  `FilterChip` (the canvas's filter chip — outlined, an accent tint while `on`, not `PillButton`'s
  solid `selected`; `dashed` for "+ New"; `label`, `icon` (Ionicons), `on`, `accessibilityLabel`,
  `onPress`, `testID`),
  `CategoryFilterChips` (from `FilterChip` — All · each category · "+ New" with `onNewCategory`, one
  sideways-scrolling row with a ⌄ pinned at its end that wraps every chip onto several rows until its
  ⌃ is pressed (screen 16; picking a chip leaves it open); `categories`, `selectedIds`, `onChange(ids)`,
  `defaultOpen`), `FilterSheet` (from
  `BottomSheet` with `dragFromHandle`, `FilterChip`, `GradientButton` — screen 13: sort (one or none, tapped again to clear), categories
  (any number, with icons), ₪ from–to, paid with, "Clear all"; edits a draft, "Show N entries" counts
  the month live and applies through `onApply({ filter, sort })`, closing otherwise drops it; the
  toolbar's search is kept and counted; `visible`, `onClose`, `filter`, `sort`, `entries`,
  `categories`, `onNewCategory(select)` — `select(id)` picks the category just added in the sheet),
  `NewCategorySheet` (from `BottomSheet`, `InputField`, `GradientButton`, `Alert` — screen 14: a name
  (`categories.js`'s `typedCategoryName`: English and Hebrew letters, ≤ 30; not an active category's
  name) and one of `CATEGORY_ICONS`; Add off while `categoryNameProblem`; its body scrolls so Add stays
  above the keyboard; `visible`, `onClose`, `categories`, `onSave({ name, icon })` — a returned promise is waited on
  (Add's spinner, a second tap ignored); a rejection keeps it open: `status` 409 says the name is taken under it, else
  "Can't reach the server — not saved yet" / "Couldn't save it"; with `category`,
  and `onArchive`, it edits one, screen 24), `CategoryEditor` (from `GlowCard`, `NewCategorySheet`, `Alert` — screen 23: edit, add, archive, Restore;
  `categories`, and the server's `onCreate(fields)`, `onEdit(id, fields)`, `onArchive(id)` (a refusal said in the sheet), `onRestore(id)` (409: the name
  is taken; else why, under the list) — promises; `CategoriesScreen` is the root Stack's `app/finance-categories.js`, opened from the settings —
  `fetchCategories` on opening ("Loading…" or why not, with Retry), `createCategory`, `updateCategory`), `FilterSummary` (the tinted line over a
  filtered or re-sorted list: "Eating out · 8 entries · ₪640", the sort under it when one is chosen, Clear — nothing left:
  "“challah” · Eating out · nothing", no sort; `filter`,
  `sort`, `entries` (shown), `categories`, `onClear`; text from `format.js`'s `filterSummary`);
  `NoMatch` (screen 15: an icon, "Nothing matches", `format.js`'s `noMatchLine` — "No October entry in
  Eating out mentions “challah”." — and "Search all categories" while a category is on; `filter`,
  `month`, `categories`, `onSearchAllCategories`);
  `EntryList` takes a `header` (the toolbar, chips and summary) inside its card and `empty` (`NoMatch`)
  in place of no rows; `FinanceScreen` is screen 1 in the canvas's order — header,
  `ReviewBanner` (`selectWaitingStatement`: the newest statement waiting for review, asked whenever the tab shows; only on the month it covers), `ConnectionNotice`,
  `SpentCard`, `EntryList`, the + — and the banner opens `StatementReviewScreen` (screen 6, the root
  Stack's `app/finance-review.js?id=`, `router.push` — the imperative `router`, so Storybook renders the
  screen without a navigator: `fetchReview(id)` into the slice's `review` (loading and can't-load through `FinanceStatus`'s
  `failedKey`/`unreachableKey`), questions and not-reported rows animated with Reanimated layout transitions; Yes, Neither and each
  answer go to the server at once (`confirmCharge`, `rejectCharge`, `answerCharge` — out of reach, nothing changes and an `Alert` says so; the sheet says it for an answer), a
  row opens the answer sheet and goes on through the list; nothing left, `MonthClosed` (the statement's counts, and the Yes and answers given here), where Android's back goes to Finance like its button); `finance/utils/statement.js`'s
  `statementSummary(lines)` gives the banner's to answer / already reported / month, `confirmLine`/`rejectLine` answer a question, `answerLine` a charge; `finance/utils/filter.js`
  holds the list's search, filters and sort: `filterEntries(entries, filter)` (`NO_FILTER`'s
  shape: `query` in "what for" or the shop, either language, `categoryIds`, `minAgorot`/`maxAgorot`,
  `paidWith`), `sortEntries(entries, sort)` (`newest` | `oldest` | `highest` | `lowest`; `NO_SORT`, null, is newest first), `isByAmount`,
  `isFiltering`, `sheetFiltering` (the all-filters button lit: a sort, more than one category, an amount, paid
  with), `PAID_WITH`; `finance/utils/categories.js` holds a new category's rules — `CATEGORY_NAME_MAX`, `CATEGORY_ICONS`,
  `typedCategoryName`, `categoryNameProblem(name, categories)` (a dictionary key or null),
  `iconsFor`, and `editCategory`, `archiveCategory`, `restoreCategory`, `addCategory(categories, { name, icon })` (a local `cat-new-N` id) — the server's part in `CategoryEditor`'s stories and spec only; `finance/utils/format.js` holds
  `formatShekels` (whole agorot → "₪284.90", the same in both languages), `dayLabel(translate, …)`, `entryDetails(translate, entry, category, day)` (the row's second line; with `day`, a card is only "••4821") and
  `filterSummary(translate, { filter, sort, entries, categories })` (`FilterSummary`'s `title`, `sort`),
  `noMatchLine(translate, { filter, month, categories })` (`NoMatch`'s line),
  `parseShekels(text)`/`shekelsText(agorot)` (an amount field's text ↔ whole agorot),
  `typedShekels(text)` (what an amount field keeps while typed: digits, one point — "," becomes it —
  2 decimals, 7 whole digits, no leading zeros), `typedDescription(text)` ("What was it for?": English
  and Hebrew letters plus digits and "-" — the one field allowed them — single spaces, `DESCRIPTION_MAX` 100); account: `ProfileFields`, `RequireAuthNotice`, `AccountButton`, `SystemStatus` and
  the Account screen's cards but `ThemeCard`. Each: `AmbientBackground` (from `Meteors`, `Stars`), `SwipeTabs` (from
  `TabPager` — the `(tabs)` navigator: Expo Router's `withLayoutContext` + `TabRouter`, the screens
  side by side; `order`, `canEnter`, `onBlocked`, `tabBar({ navigation, activeName })`), `ConfirmModal` (from
  `GlowCard`, `GradientButton`, `Alert`; optional `icon`/`title` above the message; Yes/No by default — with `onClose`
  instead of `onCancel`, no No: an X in the corner, a tap outside or Back closes it; `busy` (the confirm button's
  spinner, nothing closes it), `error` (an `Alert` above the button), `confirmLabel`, `confirmVariant` (`'danger'`)),
  `FormActions` (from `GradientButton` — the Save/Cancel pair under `AccountCard`'s and
  `ProfileCard`'s edit forms),
  `NotificationsPrompt` (from `ConfirmModal` — the one-time "Turn on notifications?", rendered at
  the root over any tab once a reminder exists and Android can still ask),
  `ProfileFields` (from `InputField`, `SelectField` — optional
  name/phone fields, shared by register and `ProfileCard`), `RequireAuthNotice` (from
  `AmbientBackground` + `GlowCard`, `GradientButton`), `ShabbatSection` (from `GradientButton` —
  Home's Shabbat times; presentational, Home owns the Redux wiring and passes `now`, plus a
  `footer` shown only while there are times), `CandleReminder` (from `PillButton`, `BottomSheet`,
  `Stepper`, `GradientButton`, `Alert` — Home's reminder bell, passed as
  `ShabbatSection`'s `footer`; owns its Redux wiring, the sheet's form is private), `UpdateSheet`
  (from `BottomSheet`, `GradientButton`, `Alert` — the APK's update sheet, mounted app-wide by
  `AppUpdateManager`), `UpdateChip` (Home's "↑ <version>" chip, reopens it), `MonthHeader`
  / `MonthGrid` / `MonthStatus` (presentational — the Calendar tab's title row (with an optional
  `onToday` pill), month (tappable
  days, `selected`/`onSelect`) and loading/error state; the screen owns the Redux wiring and the
  selected day; `MonthGrid` (memoized) also exports `WeekdayRow` and takes `reminders`), `DayCard` (from
  `GlowCard`, `ReminderRow` — the selected day's names and times, and its reminders' preview),
  `ReminderRow` (a `selectDayReminders` row, `now` and `onPress`), `RemindersSheet`
  (from `BottomSheet` — "Show all": a day's reminders by hour; `onPressReminder`),
  `CustomReminderSheet` (from `BottomSheet`, `InputField`, `Stepper`, `PillButton`,
  `GradientButton`, `Alert` — the Calendar tab's add/edit sheet for a user's own reminder; `target`
  `{ reminder, date }` — no reminder adds one on `date`, a reminder edits it with `date` as the
  "Only this day", offered on an edit only while date, repeat and calendar are unchanged; owns its
  Redux wiring, the form is private), `SystemStatus`
  (presentational — the Admin tab's list of services from `GET /admin/status`), and the
  Account screen's cards — `AccountCard`, `ProfileCard`,
  `LogoutCard`, `DeleteAccountCard` (`GlowCard`, `Row`, `GradientButton`, plus `InputField`/
  `ProfileFields`/`Alert` as needed). A card owns its own Redux wiring and keeps its edit/confirm
  form as a private component in the same file, so Cancel (unmounting the form) drops whatever was
  typed — follow that shape for the next card rather than lifting form state into the page.

Use these instead of hand-rolling a `TextInput`/card/button/background/confirm-dialog/message-box
per screen. If a UI pattern is about to appear a second time, extract it to a component before a
third screen copies it again — a shared one that imports another `src/shared/components/` file
goes in `composite/`; one that doesn't goes in `base/`, in the subfolder matching its purpose (a
new subfolder only if none of the five fit). Route files (`app/`) only render a feature's screen; a
screen (`features/<name>/screens/`) stays composition + Redux wiring only — no component
definitions or business logic in it.

## Feature folders

```
app/                      routes only: each renders a feature's screen (+ the layouts, TABS)
src/features/<name>/      components/ screens/ store/ services/ utils/ hooks/ + index.js (public API)
  shabbat/ calendar/ reminders/ finance/ settings/ app-update/ account/ (login, Account, the hidden Admin tab)
src/lib/jewish-calendar/  the calendar maths — pure, no React
src/shared/               components/ (base/, composite/), theme/, i18n/ (the language), config/,
                          http/, utils/, device/ (location, notifications, background tasks)
src/store/index.js        the root store: each feature's reducer (from its index.js) + persistence
src/store/backgroundTasks.js  background tasks, defined with the rehydrated store (loaded by index.js)
.rnstorybook/             Storybook's config, root and StoryFrame; stories sit next to their component
```

- A feature imports from `shared/` and `lib/`, and another feature only through its `index.js`
  — no cycles: shabbat → calendar, reminders, app-update; calendar → reminders; finance → account (`RequireAuthNotice`, in its logged-out story). `shared/` and `lib/` never import a
  feature; that's why the root store is `src/store/`, not `shared/`.
- A new feature = a folder, a route, a `TABS` entry, its reducer in `src/store/index.js`.
- A service that computes rather than fetches (calendar's `calendarService` over
  `src/lib/jewish-calendar/`) still sits in `services/` and returns a Promise of plain JSON — no
  `Date`s or class instances in Redux state.

### The finance example data

`finance/mocks/` (`index.js`) — the fake API's seed and the stories' and specs' data: October 2026 as on the canvas, in the API's shape
(the plan's design README §5 — money in whole agorot, dates `YYYY-MM-DD`) — `CATEGORIES`,
`OCTOBER_ENTRIES` (each with its `statementLine`; the fake API's seed), `TODAY` (`2026-10-27`, the canvas's
"today"; the app's is `utils/today.js`'s `today()`, Israel's day, which stories and specs hold with `setToday(TODAY)`), `STATEMENT` and its 42 `STATEMENT_LINES`, `STATEMENT_ANSWER` (it as the API answers it, with its month and counts — stories), `STATEMENT_ERRORS`,
`READING_STEPS` (the reading's example timing), `PASTE_SAMPLE`, `EXAMPLE_STATEMENT_FILE`, `FINANCE_SETTINGS` (the fake's billing days, the reminders' stories),
`CARDS`/`STATEMENT_CARDS`, `photosOf(entry)` and `pickExamplePhotos(source)` (stand-ins for the camera and gallery in stories and specs).
`mocks.spec.js` pins every number the canvas shows; change the canvas and the spec together.

### The finance API, its fake and the slice

- `finance/services/financeApi.js` — one function per route of the plan's design README §6
  (`listEntries`, `createEntry`, `updateEntry`, `deleteEntry`, `uploadAttachment`, `attachmentImage`,
  `deleteAttachment`, `listCategories` and `createCategory` (with the app's language, for a new user's first categories), `updateCategory`, `listCards`, `createCard`, `updateCard`, `deleteCard`, `uploadStatement`, `getStatement`,
  `listStatements`, `retryStatement`, `getToReview`, `answerLine`, `confirmLine`, `rejectLine`, `getSummary`), each `(token, …)` over
  `authorizedFetch`; the JSDoc at its top is the contract (`Entry`, `Category`, `Summary`, `Statement`,
  `StatementLine`). Errors: an `Error` with `status`, or a `TypeError` when the server never answered —
  `shared/http/apiError.js`'s `isUnreachable`; Gateway's 5xx with no body (the service is down) is one too.
- `financeApi.fake.js` — the same functions answered on the phone over data in memory, seeded from
  `mocks/` (afresh on every reload), with the server's checks and errors (400 / 404 / 409, a
  `clientId` sent twice → one entry, an edit to what a charge is matched by unmatches it, a statement
  read through `READING_STEPS`' timing — and failing once parsed as what was sent says, so screen 5's errors can be seen: a pasted
  total other than ₪7,840 → `totals_mismatch`, a file name or pasted text with `not-max` / `llm` / `broken` → `not_max_file` /
  `llm_unreachable` (Try again then reads it) / `unknown`). `createFakeFinanceApi({ mode, delayMs, today, now })` makes one
  (specs: `delayMs: 0`, `setMode`); the default export runs in the dev server's
  `EXPO_PUBLIC_FAKE_API` mode (`shared/config/fakeApi.js`: `normal`, `slow`, `offline`, `saves-offline` (reads
  answer, every change unreachable — the outbox), `fails` —
  `docs/frontend/environment.md`); the app has no switch. `financeApi.fake.spec.js` checks it has every
  function the real one has, and `financeApi.contract.spec.js` runs the same cases on both (the server's when given a token:
  the command is at its top) — a rule changed on one side is changed there first.
- `services/api.js` — what the thunks import: the real client for entries, categories and cards; photos and the monthly check
  from the fake, and the month's total added up from the entries, each until its stage of Phase B.
- `store/financeSlice.js` — `month` (`'YYYY-MM'`, `utils/days.js`'s `monthKey`), `categories`
  and `cards` (each `{ items, status, error }`), `months` by key (`{ entries, summary, status, error, refreshing }`); a
  failure's `error` is `{ message, unreachable }`. Thunks: `fetchCategories`, `fetchCards` (with the tab, on a pull, after a Save by card), `addCard(last4)`, `fetchMonth({ month,
  refresh })` (entries and summary together; one at a time per month), `loadFinance` (opening, Retry),
  `refreshFinance` (pull to refresh), `showMonth(month)` (‹ ›; what's there stays on screen while it
  reloads), `createEntry(fields)` (Quick add's Save: the entry joins its month at once, then that month is
  asked again for the server's totals; `FinanceScreen` passes `.unwrap()` to the sheet), `updateEntry({ id, changes })` (`EntryScreen`'s Edit: replaced at once — moved if its day left the month — then both months and your cards asked again), `deleteEntry(id)` (gone from its month at once, then the month asked again) — each of the three, when the server doesn't answer, puts the change in the outbox and is fulfilled with `meta.queued` (an entry already waiting there changes only through it, so its changes keep their order); `sendOutbox` (the outbox oldest first, one send at a time; stops at an unreachable server, a 5xx, or a 401, 408 or 429; a 404 of an edit or delete is done; another 4xx marks it `rejected`, not sent again until it's edited, deleted or retried; then the months that changed and your cards asked again); `retryEntry(id)` (Try again: the refused item cleared and the outbox sent); `pickPhotos(source)` (Camera / Gallery: `shared/device/photoPickerService.js` over `expo-image-picker` — the camera asks its permission first, the gallery is Android's photo picker, several at once, no permission; resolves `[{ id, source: { uri }, width, height }]`, `[]` when cancelled, rejects `{ denied: true }` when the camera is refused; each photo shrunk at once, one at a time, before anything else sees it — `photoPickerService`'s `shrinkPhoto` over `expo-image-manipulator`: decoded upright (EXIF rotation applied), longest side to 1600 (`shared/utils/photoSize.js`'s `shrinkResize`, never enlarged), always saved again as an 80% JPEG, so no EXIF (location) is left; the picker's full-size copy in the cache deleted; one that can't be shrunk is left out; nothing stored); `openCameraSettings` (the app's page in Android's settings — `photoPickerService`'s `openSettings`); `pickStatementFile` (screen 4's Choose file…: `shared/device/documentPickerService.js`'s `pickDocument([XLSX])` over `expo-document-picker`, copied into the cache; resolves `{ uri, name, mimeType, size }` or null; nothing stored); `uploadStatement({ cardLast4, file } | { cardLast4, text, declaredTotalAgorot })` (screen 4's Check: resolves `{ id }`, rejects `{ message, unreachable, status }`; nothing stored); `fetchStatement(id)` (screen 5's poll: `statements[id]` `{ item, status, error }`, one ask at a time); `retryStatement(id)` (Try again after the LLM: read again, then asked); `fetchWaitingStatements()` (the statements `needs_review`, newest first — `waiting`, the banner; in `loadFinance`, `refreshFinance` and whenever the tab shows); `fetchReview(id)` (screen 6: the statement and its charges still to answer, with their suggestions' entries — `review`, with `confirmed`/`answered` counted here); `confirmCharge({ lineId, entryId })`, `rejectCharge(lineId)` ("Neither", kept on the server) and `answerCharge({ lineId, fields, photos })` (the server makes the entry from the charge; its photos queued behind it — `changePhotos`; its month asked again) — each changes `review` once the server took it, and rejects `{ message, unreachable }` otherwise (nothing queued); `createCategory({ name, icon })` (`NewCategorySheet` on the tab: saved through the API, then in the chips, the
  filter sheet and quick add at once); `updateCategory({ id, changes: { name?, icon?, archived? } })` (rename, archive, Restore — replaced once the server
  took it; 409: an active one has the name); `setBillingDay({ id, billingDay, was })` (shown at once, back to `was` if refused — unless a later tap moved
  it), `removeCard(id)` (gone once the server took it) — each rejects `{ message, unreachable, status }`; `reminderSettingsChanged({ enabled?, hour?,
  minute? })` (the statement-day reminders' one switch and time — `reminderSettings`, kept on the phone, which schedules them); `reminderCards`
  (`[{ cardLast4, issuer, billingDay }]`, a copy of your cards refreshed after every load or change of them — what `schedulePlan.js` plans the
  statement-day reminders from, the app closed too). Selectors:
  `selectShownMonth`, `selectMonthData` (the outbox laid over the server's month — `utils/outbox.js`'s `overlayMonth`; its
  summary counted from the entries by `monthSummary` only while something waiting changes it), `selectEntry(state, id)` (from the outbox, else whichever loaded month has it; a `local-<clientId>` id still finds it once sent), `selectCategories`, `selectCards` (`[{ last4, issuer }]`), `selectCardList` (the cards as the server has them, or null), `selectReminderSettings`, `selectIssuer(state, cardLast4)`, `selectWaitingStatement`, `selectStatement(state, id)`, `selectReview(state, id)`, `selectShownTotals` (`SpentCard`'s bars, from
  `utils/spending.js`'s `summaryTotals`), `selectShownStatus` (`ready` / `loading` / `failed`), `selectReachable` (`ConnectionNotice`:
  false once a change or send found the server out of reach — the slice's `unreachable`, cleared by any answer — or the
  shown month's last load did), `selectWaitingCount` (outbox items not refused), `selectRefusedCount` (refused, not deletes), `selectFirstRefusedId`
  (what the red notice opens); a refused entry is shown with `refused: { message, status }` (`shownEntry`). Persisted: `outbox`, `photoQueue`, `owner`, `parked`, `reminderSettings`, `reminderCards`, and the items of `categories` and
  `cards` (quick add with the server out of reach).
  **One account's data at a time:** `OutboxSender` dispatches `accountChanged(userId | null)`; the slice then starts afresh, but
  what waits is put in `parked` under its account and comes back with it (a deleted account's is dropped). Thunks call the API
  only through `server(getState)`, which adds the token and rejects an answer that comes after the account changed.
- `utils/outbox.js` — the outbox's rules, pure: one item per entry (`create` — the new entry shown as `local-<clientId>`,
  `notSent` — `update`, `delete`); an edit of an unsent entry goes into its create, a delete drops it; `rev` grows with
  each change, so an item changed while it was being sent goes again (`afterSent`: a create edited meanwhile becomes an
  update of the server's entry, one deleted meanwhile its delete); `retryItem`; `overlayEntries` / `overlayMonth`.
- `utils/refusal.js` — `refusalReason(entry, cards, categories)`: why the server refused, from the phone's own lists (a card
  no longer yours, an archived category, else "couldn't save it"), never the server's message.
- Photos: `changePhotos({ entryId, photos })` — the list wanted, as `PhotosField` hands it (quick add's and the
  edit sheet's Save, Camera / Gallery and the × on screen 3): a new one is copied into the app's storage
  (`shared/device/photoStore.js`'s `keepPhoto`) and queued; a removed one of the server's is queued to delete, one not
  sent yet is dropped with its file (one on its way is deleted once it's there). `sendPhotos` sends the persisted
  `photoQueue` after the outbox (sendOutbox dispatches it when done), one at a time — `uploadAttachment` with its
  progress (`photoSending`: `{ id, progress }`), the kept file deleted once sent; an upload of a `local-<clientId>`
  entry waits for it and moves to its id when it's sent; stops where sendOutbox stops; a 404 is done; another 4xx
  refuses an upload (`retryPhoto(id)`), a refused delete is let go. `loadPhotoImages(ids)` asks `attachmentImage` once
  each (`images`). Deleting an entry drops its photos still to go. `selectEntryPhotos(state, id)` (`EntryScreen`): the
  server's, less those being removed, then the queue's with their `state`; `selectMonthData`'s entries carry
  `photoCounts` (`{ total, waiting, failed }` — `EntryRow`'s "3 pics · 1 wait · 1 fail", the wait orange, the fail
  red) while the queue has any of theirs.
- `utils/photoQueue.js` — the photo queue's rules, pure: `queueUpload`, `queueRemoval`, `nextToSend` (in order, not
  refused, its entry on the server), `renameEntry`, `entryPhotos`, `photoCounts`, `withPhotoCounts`.
- `components/OutboxSender.js` — app-wide, no UI (`app/_layout.js`, inside `PersistGate`): `accountChanged` when the
  account does, then `sendOutbox` and `sendPhotos` on start, back in the foreground, and every minute while the app is in front.
  `FinanceScreen` and `EntryScreen` read it; their stories set it with `parameters: { state }`.

## Services layer — where all I/O lives

Every network call and every device API (location, scheduled local
notifications and their permission, `AppState`, the camera and gallery
(`photoPickerService`), Android's file picker (`documentPickerService`), the file system (`photoStore`) and Android intents, an upload with its progress
(`httpClient`'s `authorizedUpload`, over `XMLHttpRequest`)) lives in a plain module
in its feature's `services/`, or under `src/shared/` (`device/`, `http/`) when several
features use it — never inline inside a thunk
and never inside a component. Services
know nothing about Redux (no `dispatch`, no reading state); thunks call the service and translate
its result/callbacks into dispatched actions; components only ever `dispatch()` a thunk and
`useSelector()` state. **Custom hooks are the exception, not the default** — reach for one only
when a component genuinely needs something no thunk/selector combination can give it.

## Non-negotiables

- **No English literal in a component** — every word on screen is `translate('area.name')` from
  `useTranslate()` (`src/shared/i18n/translate.js`, the language picked in Settings;
  `translateIn(code, key, vars)` in a thunk). A new string: one key in `en.js` and the same key in
  `he.js` (canvas copy first), `{name}` for a value — `translate('x.count', { n })`;
  `i18n.spec.js` fails if a key is missing in either, or the Hebrew uses a value its English
  doesn't (Hebrew may leave one out); a value each language writes its own way — an ordinal, a
  Hebrew-calendar day — is itself a key (`ordinal`, `hebrewCalendar.*`). Names that are always in
  their own language (English / עברית in `LanguageCard`) stay literals; holiday and parasha names
  come from hebcal in both (`name[useLanguage()]`). A tab's `label` in `TABS` is a key too.
- **Dates through `src/shared/i18n/format.js`**, never `toLocaleDateString`: `longDate`,
  `shortDate`, `dayMonth`, `weekdayMonth`, `monthTitle`, `hebrewDate` — each `(translate, date)` —
  and `duration(translate, minutes)` ("1h 30m" · "שעה ו־30 דק׳"), `ordinal(translate, n)` ("10th" · "10"), `count(translate, key, n)`
  (`key.one`/`key.other` — "תזכורת אחת"), `hebrewLetters(date)` (a date's Hebrew date in letters,
  for `hebrewDate`); the names from the dictionaries
  (`month.N`, `weekday.N`, `weekdayLetter.N`…), so the phone and Jest agree. Times ("18:12"), numbers and ₪ read the same in both languages.
- **Text lines up by itself**: in Hebrew everything starts on the right. `textAlign` `'left'` and
  `'right'` mean the start and end of the surrounding direction, not sides of the screen — leave
  it unset for ordinary text (see "Bug patterns"). A small-caps label (capitals, letter-spacing)
  adds `usePlainInHebrew()` after its style; `useLanguage()` gives `'en' | 'he'` where a component
  must differ.
- Build-time values come from `src/shared/config/`: `urls.js` (`URLS.gateway` from
  `EXPO_PUBLIC_GATEWAY_ORIGIN`, `null` if unset — every API call: login/register, Account
  and the hidden Admin; `apkRegistry` from
  `EXPO_PUBLIC_APK_REGISTRY_URL`, set only by `apk.js build`, `null` elsewhere) and `version.js`
  (`VERSION { frontend, builtAt }` — set by `apk.js build` from
  `version/versions.json`, `null` under `expo start`, shown as "dev"). Read them from there, not
  `process.env` elsewhere.
- Always use `useAppTheme()` for colors — never hardcode or import `colors.js` directly in a
  screen/component.
- Don't hand-write to AsyncStorage — redux-persist handles persisted slices (`auth` — tokens only, `theme`,
  `language` (`code`: `'en' | 'he'`, English on a new install), `location` — `coords` only, `calendar` — `shabbat` only, `notifications` — `promptDismissed`
  only, `appUpdate` — `dismissedVersionCode` only,
  `reminders` — `candles` and `candleFirings`, `customReminders` — `items` only; neither reminder slice is reset
  on `clearAuth`/`deleteAccount`), `finance` — what waits (`outbox`, `photoQueue`, `owner`, `parked`), the reminders' (`reminderSettings`, `reminderCards`), and the items of `categories` and `cards` (the rest the API keeps). `profile` and `admin` aren't persisted, and are reset on
  `clearAuth`/`deleteAccount` so one user's data never reaches the next.
- `AuthGate` (`app/_layout.js`, exported by `account`): scheduled token renewal, and after login or
  register one step back to the screen that asked (login and register replace each other, so it's
  one step). It never opens login: a session the server ended shows its notice on the tab that
  needs login (`RequireAuthNotice`), so Home and Calendar never ask.
- Provider order in `app/_layout.js` is load-bearing (`Provider` → `PersistGate` →
  `ThemedStatusBar` → `Stack` → `AuthGate` → `ReminderScheduleManager` → `OutboxSender` → `NotificationsPrompt` →
  `AppUpdateManager`. `ReminderScheduleManager` must be inside `PersistGate` (it schedules from the
  saved reminders) and after `Stack` (a tapped notification navigates); so must `OutboxSender` (it sends
  the saved outbox); `NotificationsPrompt`
  follows them so it opens over any tab; `AppUpdateManager` is last
  so its `UpdateSheet` renders over any screen) — adding a provider means
  deciding where it sits deliberately, not appending it wherever's convenient.
- **The frontend only ever talks to Gateway, never a service behind it
  directly** — see `.claude/memory/feedback_gateway_only_service_access.md`. The single exception
  is read-only static files: the APK's update check reads the registry's `latest.json` and APK
  from `apk`'s Caddy (`/apk/`, `appUpdateService`). Every API call still goes to
  Gateway.
- **This project is a known stepping-stone style** — the user has said the whole look (space/glow/
  gradient) will eventually be replaced by a different, more animated ("3D") style. Don't treat
  today's palette/components as permanent brand decisions worth defending; do keep them internally
  consistent until that rework happens.

## Seeing your changes — on the phone

Don't declare a visual/animation change done from reading the code — this project has repeatedly
had bugs that only showed up once actually measured or interacted with (see "Bug patterns already
hit" below).

- **New UI starts as a Claude design canvas** (the `Artifact` tool's Design type), never as code
  or a local HTML file, and gets the user's sign-off before real component code:
  - **One canvas per feature**, titled `<Feature> — screens`: `Artifact` `action: "quickstart"`
    with `intent: "design"`, then create it from the Design type it returns. Its link goes at the top
    of the feature's `docs/plans/<feature>/plan.md` (`Screens: <link>`) — the link is the only copy;
    nothing is mirrored into the repo.
  - **One artboard per screen**, phone-sized (390×844, taller when the screen scrolls), titled with
    the step of the feature's plan that builds it. Colors, radii and spacing from
    `src/shared/theme/colors.js` — dark by default, a light artboard only where it looks different.
    Real copy, example data, no lorem ipsum.
  - **Changes go to the same canvas** (same link) — never a new one per revision. Read its comments
    (`ArtifactComments`) before changing it; the user reviews and comments there.
  - **Sign-off** is recorded in `plan.md` next to the link (`Signed off 2026-10-28`) before any
    component code for those screens. A design change after sign-off: update the canvas, then ask
    again.
  - Canvases are private; the user shares them. Never put real personal data, tokens or card numbers
    on one.
- **Each component and screen in all its states: Storybook**, on the phone in the dev build
  (`docs/frontend/environment.md`, "Storybook"). See "Storybook" below.
- **Logic** is covered by Jest (`npm test`, the `*.spec.{ts,js}` under `src/`) — slices, thunks,
  planners and the calendar maths, see `.claude/agents/testing.md`.
- **The real app** is the APK: `node devops/android/apk.js build` (a `-test.N` version while
  iterating), installed on the phone, or the dev build (`apk.js build --dev`, live code from
  `npx expo start` over Tailscale — `docs/frontend/environment.md`) for a quick look; Expo Go can't
  run this app. Behavior that only the device has —
  notifications, exact alarms, background tasks, permissions, GPS, the update flow — is checked
  there.
- **Measure on the phone**: `adb logcat` for JS errors, `adb shell top` and `dumpsys gfxinfo` for
  CPU and frame time, `adb exec-out screencap -p` for a screenshot. Look at every screenshot you
  take before reporting a UI change done.

### Bug patterns already hit — recognize these fast if they recur

- **Two "r"s typed fast reload the dev build** — a `Modal` forwards keys to React Native's dev
  shortcuts, and `adb shell input text "groceries"` is fast enough for "RR". Dev only (no dev
  shortcuts in an APK); in phone checks, type words without two "r"s.
- **An Android `Modal`'s window isn't resized for the keyboard** — a field low in a `BottomSheet`
  sat under it with the sheet's button (`FilterSheet`, 2026-11-15). `BottomSheet` now lifts itself on
  `Keyboard`'s `keyboardDidShow`/`Hide`; a field near a scrolling body's end scrolls itself back
  into view from the body's `onLayout` (`FilterSheet`). Check a new sheet's lowest field with the
  keyboard open, and Back with a real edge swipe — `adb shell input keyevent KEYCODE_BACK` skips the
  keyboard and closes the sheet too, which a person's Back doesn't.
- **A pan's first `onUpdate` can come with no movement** — pick its direction only past a few dp (`PhotoPager`). And
  `sv.value = { ...sv.value, … }` from JS reads a stale value when several run together: gather in a ref.
- **`keyboardDidShow` isn't sent for a keyboard already open** as a screen mounts — read `Keyboard.metrics()` too
  (`StatementSource`).
- **A `scrollTo` sent from `onLayout`/`onContentSizeChange` can be overridden** by Android's own scroll (to a focused
  field; to keep a right-to-left row in place) — send it in `requestAnimationFrame` (`PhotoStrip`, `QuickAddSheet`).
- **Padding must never land on only the outer (shadow-casting) box** of a two-box shadow-wrapper/
  inner-clip component (`GradientButton.js`'s and `GlowCard.js`'s shared pattern: an outer box
  casts the shadow, an inner one holds the actual border/fill because it needs
  `overflow:'hidden'`, which would clip the shadow if they were the same element). If a caller's
  padding reaches only the outer
  box, the inner (visible) box doesn't grow with it, opening a gap that exposes whatever's behind
  — reads as a broken/doubled border. Use a separate prop (this component's `contentStyle`) for
  anything that should resize the *visible* box, and keep the outer box's own style limited to
  layout props (`flex`/`margin`/`width`) that must reach the real flex child.
- **Never `elevation` (or `shadow*`) on a translucent view — use RN `boxShadow`.** Android draws an
  elevation shadow under the whole view, and it shows through translucent layers as a thick tinted
  band or an offset box. `boxShadow` is also the only way to get a *colored* glow on Android.
- **`BlurView` (`expo-blur`) is just a tint on Android** unless given a `BlurTargetView` — the
  background shows through sharp. Cards use an opaque layer instead (`GlowCard`'s `colors.panel`).
  The tab bar has no blur: it sits below the screen, not over it, so there's nothing
  to blur — it uses `colors.bg` under its tint.
- **Gestures inside a `Modal` on Android: use `react-native-gesture-handler`, not `PanResponder`** —
  the JS responder got neither `BottomSheet`'s drag nor its backdrop tap there (taps on buttons inside
  still worked). A Modal is its own window:
  wrap its content in a `GestureHandlerRootView`, and give a view that only carries a gesture
  `collapsable={false}` so it isn't flattened away.
- **A gesture object must outlive re-renders** (`SwipePager`): `Gesture.Pan()` built in render
  replaced the one in progress whenever the drag re-rendered the screen, so a drag held still
  before letting go was lost — build it in `useMemo` and reach changing callbacks through a ref.
- **Don't size a box from a measured child on first paint** if things around it are centered: the
  swipe area measured its month before taking its height, so for a moment the month was clipped and
  everything below jumped — keep the page in view in normal layout instead.
- **Many always-running animations: not Reanimated.** ~100 stars × 2 endless `withRepeat` loops
  ran a worklet per animation per frame on the UI thread — ~90% of the app's CPU on a 120 Hz phone
  (110%+ of a core; 8% with them still). `Stars`/`Meteors` use RN `Animated` with
  `useNativeDriver` (no per-frame JS). A native loop repeats
  only its frames — a JS `delay` inside it runs once — so a loop with an idle wait is a
  `sequence`. Hidden tabs stay mounted: pause decorative loops when the screen isn't focused, and
  `memo` them so a parent's per-second re-render doesn't reach them. Measure on the phone
  (`adb shell top`, `dumpsys gfxinfo`), not by eye.
- **Round numbers interpolated into a style string inside a worklet** (e.g. a `boxShadow`'s
  opacity/radius). Near the end of an animation they reach values like `2.8e-8`, which stringify
  in exponent form — an invalid color that crashes Reanimated on Android.
- **Hebrew mirrors the layout, not motion or icons.** With `I18nManager.forceRTL` Android lays rows
  out right to left and swaps `left`/`right`, but a `translateX`, a gesture's `translationX` and an
  Ionicons chevron and a position measured on screen (`measureInWindow`, from the left) stay as they are: the tab pager slid away from every tab but Home, the
  `Switch` knob slid off its track, "previous month" pointed left, `SelectField`'s list opened under the wrong field. Flip them with
  `useIsRTL()` where the flip follows the row's direction (`Switch`, the headers' `flip`) and
  `I18nManager.isRTL` where it follows Android's swapped `left` (`SwipePager`'s `DIR`,
  `SelectField`'s `start`, in a `Modal` of its own). Text arrows
  (‹ › ) mirror by themselves. Something that must not mirror gets `direction: 'ltr'` — the tab bar
  and `TabPager` keep the English order (the user's call), each page set back to the app's direction.
- **`textAlign: 'right'` is the end of the line, not the right side.** Measured on the phone (H2.3):
  in the mirrored app unset and `'left'` both start on the right and `'right'` lands on the left,
  for English, Hebrew and digits alike; inside a `direction: 'ltr'` view they follow that view.
  So DayCard's Hebrew lines set `'right'` in English only — in Hebrew it would put them on the
  left. `writingDirection` doesn't move a line at all.
- **A line takes its direction from its first letter.** Finance's "Groceries · כרטיס ••4821 · 2
  תמונות" (a category typed in English) read left to right and scrambled the Hebrew; Android
  ignores `writingDirection`. A line that may start with the user's text or a name begins with
  its language's mark in the dictionary: right-to-left `'\u200F{details}'` in `he.js`,
  left-to-right `'\u200E{details}'` in `en.js`. A left-to-right piece inside Hebrew (`••4821`,
  a dial code "+972") is an isolate (`\u2066…\u2069`); a piece that may be in either
  language (the user's own text, as Finance's category in `entryDetails`) is a
  first-strong isolate (`\u2068…\u2069`), laid out by its own first letter. Write them as
  escapes — the characters are invisible.
- **Text grows with Android's font size only to 1.5×** (`plugins/withFontScaleCap.js`, native: in a rebuilt
  APK or dev build). Check a new screen at 1.5, not 2. React 19 ignores `Text.defaultProps`, so a JS-wide
  `maxFontSizeMultiplier` isn't possible.
- **Android's `monospace` has no Hebrew letters**: the fallback spaced Hebrew words apart
  (`UpdateSheet`'s subtitle). Monospace for English and digits only.
- **Toggle a style prop's value, not its presence, on Android.** A `borderWidth` added after mount
  drew with square corners (lost its `borderRadius`); keep the border always set and switch its
  color to `'transparent'` instead. Likewise a translucent `borderTop` drew near-white — use a
  hairline `View`.
- **A CSS/RN gradient "border ring" trick paints the full box, not just the 1px padding sliver**
  — background/gradient fills always paint edge-to-edge regardless of padding, so a semi-
  transparent child sitting on top of a strong gradient *blends* with it rather than occluding it.
  A naive port of this trick reads as a solid tinted wash, not a subtle rim, unless the gradient's
  alpha is tuned down hard.
- **Design canvases only (their artboards are HTML), doesn't apply to React Native**: a plain inline element
  (default for a `<span>`) ignores explicit `width`/`height` entirely unless blockified. A flex
  item is auto-blockified by its container, but removing `display:flex` from that container
  silently un-blockifies its children too, collapsing them toward zero size — reads as "things
  aren't centered" when it's actually one element that shrank. Yoga (React Native's layout engine)
  has no inline/block distinction, so this specific footgun is mockup-only.

## Storybook

Storybook for React Native (v10, its lite UI — plain JS, so the dev build needs no native module
for it). `frontend/metro.config.js` wraps Expo's config with `withStorybook`: on only when the dev
server runs with `EXPO_PUBLIC_STORYBOOK=true`, otherwise every Storybook import resolves to an empty
module, so no APK carries any of it. `index.js` then registers `.rnstorybook/`'s root instead of the
app. `react-native-svg` comes in with Storybook's full UI (unused) and is excluded from Android
autolinking in `package.json`'s `expo.autolinking.exclude` — keep it there, or every APK gains an
unused native library.

- **Stories sit next to what they show**: `PillButton.stories.js` beside `PillButton.js`, any
  `*.stories.js` under `src/` (`.rnstorybook/main.js`). Component Story Format: a default export
  `{ component, args, argTypes }`, then one named export per state (`export const Pending = { args:
  { tone: 'pending' } }`); `render` for a composition (`GlowCard.stories.js`). The title comes from
  the file's path. A handler prop gets `argTypes: { onPress: { action: 'pressed' } }` — the
  Actions panel logs the calls. A `Error` export would shadow the global: name it `ErrorVariant`
  with `name: 'Error'`.
- **A Hebrew story** sets `parameters: { language: 'he' }`: `StoryFrame` hands `useTranslate()` that
  language (`LanguageOverride`) without touching the app's saved one, and lays the story out in its
  direction (`direction: 'rtl'`), so it is right to left in the English app too. `useIsRTL()`
  (`translate.js`) is the story's direction under `StoryFrame` and Android's in the app, so the
  `Switch` and the month arrows are right in a story of either language; what places by `left`
  (`SwipePager`, `SelectField`'s list) still follows the dev build's language.
  Every story file's default export sets `language: 'en'` (a story's own `language` overrides
  it), or its stories follow the app's saved language.
  `useFocusEffect` doesn't run under the stand-in screen (a crash): `useIsFocused` + an effect does
  (`AdminScreen`).
  The calendar's example data, from the app's own maths: `calendar/mocks/` (Tel Aviv, October
  2026, "now" 27 Oct).
- **A component that reads its state from Redux** (`UpdateSheet`, `NotificationsPrompt`) is shown
  in a state of its own with `parameters: { state: { appUpdate: … } }` (`preview.js`'s `OwnState`):
  those slices over the real store's, read-only — its buttons dispatch nothing, so no download or
  Android permission prompt starts from a story.
- **Every story** renders inside the app's real store once rehydrated (`.rnstorybook/preview.js`,
  `PersistGate`) and `StoryFrame`: the system's light/dark (it clears a saved theme mode), the
  app's background, padding
  (`parameters: { layout: 'fullscreen' }` drops it, for a screen) and a stand-in focused screen so
  `useIsFocused` works (`AmbientBackground`). A component that navigates (`useRouter`) needs more
  than that stand-in.
- **A new component or screen gets its stories in the same task** — every state the plan names
  (empty, loading, error, long text, Hebrew…), example data from the feature's `mocks/`. Stories are
  never imported by the app.

## Clean up after yourself

CLAUDE.md's rule, here: stop `npx expo start` when you're done with it (Storybook's too — the dev
build is left showing whatever the last server gave it); delete exports, screenshots and unpacked
packages from the scratchpad; put the phone's app state back (a theme you switched, test reminders,
the dev build pointing at Storybook), and never change the phone's own settings without asking.

## Commands

```bash
cd frontend
npm install
npx expo start          # for the dev build — see docs/frontend/environment.md
# EXPO_PUBLIC_STORYBOOK=true … npx expo start … --clear  # Storybook instead of the app (same doc)
npm test                # Jest (jest-expo + React Native Testing Library), *.spec.{ts,js} under src/
```

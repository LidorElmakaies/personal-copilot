# Plan: the app's frame — Settings and Account as corner buttons

Screens: https://claude.ai/artifact/VsW4rKtr8Si7BNDj1ABLo7 — **Look B (corner buttons)** chosen, with the
Settings and Account artboards. Signed off 2026-12-25 ("Go with option b").

Asked 2026-12-25, between Finance B1 and B2. Only the frame changes: each tab's content, the space
background and every feature's logic stay as they are (the canvas's Home is a stand-in).

## What changes

- **The tab bar and the swipe:** Home, Calendar, Finance. Settings and Account leave them.
- **Corner buttons** at the top of each of those tabs, beside a large title (the tab's name): Settings
  (a gear), then Account (your initial when logged in; a person icon when not).
- **Settings** opens as its own screen with a back arrow: language, theme, notifications (the switch
  over Android's permission, from Account) and the app's version (from Account). No login.
- **Account** opens as its own screen with a back arrow: who you are (initial, name, email), profile,
  email and password, Log out, Delete account. Logged out, the button opens login instead (B1's
  `AuthGate` brings you back).
- Admin stays as it is (hidden).
- **Finance's own gear** (cards, statement-day reminders) becomes a card icon beside Monthly check, so
  the only gear is the app's (the canvas's "Finance's own gear" row, option 1 — the user, 2026-12-25).

## Stage F1: Settings behind the gear

- [x] **F1.1** `TabTitleBar` (shared composite: the tab's title + the corner buttons) at the top of
  Home, Calendar and Finance, the gear only for now. Settings becomes `app/settings.js` (a screen over
  the tabs, `BackButton`), out of `TABS`; Notifications (`NotificationsCard`, moved to `settings`) and
  `VersionInfo` move there from Account. The language restart (`reopenSettings`) still lands on
  Settings. Stories and specs.
  *Done (2026-12-25), not yet seen on the phone (none connected):*
  - `TabTitleBar` (`src/shared/components/composite/`) above each tab's scroll view on Home,
    Calendar and Finance (and the Finance tab logged out: `RequireAuthNotice asTab`); the gear
    pushes `/settings`. Finance's own `FinanceHeader` loses its "Finance" title (the bar has it) and
    its gear becomes a card icon in a rounded square.
  - Settings: `app/settings.js` (from `(tabs)`), out of `TABS`; `BackButton`, then language, theme,
    `NotificationsCard` (moved from `account` to `settings`; its keys `settings.notif*`) and
    `VersionInfo`. Account drops both.
  - Specs: `TabTitleBar`; frontend 87 suites, 869 tests. Stories: `TabTitleBar` (Home, Hebrew Finance).

**Try it:** the bar shows Home, Calendar, Finance only; the gear on each opens Settings, back returns
to the same tab; switch the language → the restart lands on Settings; the notifications switch works
there; both themes, both languages.
**Docs:** CLAUDE.md (What's implemented: frontend), `services.md#frontend`, `frontend.md`,
`frontend/README.md`.
**Feedback:** —

## Stage F2: Account behind your initial

- [x] **F2.1** The Account button in `TabTitleBar`: your initial (from the token's email) when logged
  in, a person icon when not. Account becomes `app/account.js` (a screen, `BackButton`), out of `TABS`:
  a header with your initial, name and email, then the cards it keeps (account, profile, Log out,
  Delete account). Logged out, the button opens login. Stories and specs.
  *Done (2026-12-25):*
  - `AccountButton` (`account`, exported) beside the gear on Home, Calendar, Finance and the Finance
    tab logged out: a guest's person icon ("Log In") pushing `/login`; logged in, your initial (the
    token's email) in the accent ring, pushing `/account`.
  - Account: `app/account.js` (from `(tabs)`), out of `TABS`; `BackButton`, your initial, name (the
    profile, once loaded) and email, then `AccountCard`, `ProfileCard`, `LogoutCard`,
    `DeleteAccountCard`. Signing out there (Log out, Delete) goes back to the tab.
  - Specs: `AccountButton` (guest, logged in, Hebrew); frontend 88 suites, 872 tests.

**Try it:** logged out, the person icon opens login and logging in comes back to the tab; logged in,
your initial opens Account; Log out returns to the tab with the person icon; both languages.
**Docs:** the same as F1, and `docs/specs/architecture.md` if a route list mentions the tabs.
**Feedback:** —

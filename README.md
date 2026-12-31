# personal-copilot

A personal Android app (Expo/React Native), installed from and updated by a home PC over
Tailscale. It shows Shabbat times (candle lighting, Havdalah, countdown) for the phone's location on
the Home screen and a Jewish-calendar month (both dates, holidays and fasts) on the Calendar tab,
all computed on the phone. With no login needed, you can set a weekly candle-lighting reminder and
add your own reminders on the calendar (once, daily, monthly or yearly, by the Gregorian or Hebrew
date), kept on the phone and fired as local notifications (exact alarms, no server). The app is in
English or Hebrew (right to left), picked in Settings. A Finance tab (daily spending entries, a
monthly check of the card statement and a reminder on each card's statement day) keeps its entries, categories and cards on
the PC; its photos and the monthly check are still examples in the app ([docs/plans/finance/](docs/plans/finance/)).

Login, which the Finance tab asks for, is served by the PC: Gateway (KrakenD) in front of a `users` service in Go, with
Keycloak keeping the accounts. A `finance` service in Go keeps the Finance tab's data.
Everything else in the app works without a backend.

See [CLAUDE.md](CLAUDE.md) for architecture, setup, and how this repo is organized —
[docs/specs/](docs/specs/) for the service contracts. To start the stack, follow CLAUDE.md's
"First run": it needs `devops/.env`, and `devops/observability` up first.

## Phone access (Tailscale HTTPS)

The phone reaches the PC over [Tailscale](https://tailscale.com), on HTTPS — Android blocks plain
HTTP, so the APK download page, the app's update check and Gateway all go through
`tailscale serve`.

One-time setup on this PC:

```bash
curl -fsSL https://tailscale.com/install.sh | sh     # install
sudo tailscale up                                      # log in (opens a browser link)
sudo tailscale set --operator=$USER                    # lets serve.js run without sudo
```

In the Tailscale admin console (DNS page), turn on **MagicDNS** and **HTTPS Certificates**. Install
Tailscale on your phone and log in with the same account.

Then:

```bash
node devops/tailscale/serve.js     # prints https://<pc>.ts.net/apk/ and the Gateway URL (:8443)
cd devops/observability && docker compose up -d   # first: Gateway joins its network
cd devops && docker compose up -d                  # the APK registry, Gateway, Users, Keycloak and Postgres
```

Set the printed registry URL as `APK_REGISTRY_URL` in `devops/.env` (or the Gateway URL as
`GATEWAY_PUBLIC_URL`, whose host it defaults to) before building the APK, and open
`https://<pc>.ts.net/apk/` on your phone to install it. `tailscale serve` settings survive reboots;
`tailscale serve reset` removes them.

## Android app (APK)

One Node script, same on Linux and Windows; the build runs in
Docker (nothing else to install):

```bash
node devops/android/apk.js build     # → devops/data/android/apk/personal-copilot-<version>.apk
node devops/android/apk.js build --dev  # → personal-copilot-dev.apk, the dev build (see below)
node devops/android/apk.js publish "Release note" "Another note"   # → https://<pc>.ts.net/apk/
node --test devops/android/apk.test.js          # the publisher's tests, on the host
```

The build reads `devops/.env` for where it checks for updates
(`APK_REGISTRY_URL`, or else derived from `GATEWAY_PUBLIC_URL`; see Updates below) and refuses when
neither is set; `GATEWAY_PUBLIC_URL` is optional, needed only for logging in (the Finance tab, Account, hidden Admin),
and must be the HTTPS tailnet URL (see above) when set. The first build downloads the Android SDK and Gradle into
Docker volumes and takes a while; later ones are faster. `ANDROID_ABIS=arm64-v8a,x86_64` builds
`personal-copilot-<version>-emulator.apk` for an x86_64 emulator instead.

`build --dev` makes the **dev build**, "Personal Copilot Dev" (`com.lidor.personalcopilot.dev`):
a debug APK that installs next to the real app and loads the app's code from `npx expo start` on
the PC, so a change shows on the phone in seconds. Expo Go can't run this app (it lacks
`expo-notifications`). How to run it: `docs/frontend/environment.md`.

The first run also creates the release signing key in `devops/data/android/` (git-ignored).
**Back up `release.keystore` and `keystore.properties` from there.** Every later APK must be signed
with the same key to update the installed app; with a new key you'd have to uninstall it first. The
APK shows its reminders once Android's notification permission is allowed (it asks once, when a
reminder exists).

`publish` puts the built APK (the `frontend` version, or `--version X`) on the download
page at `https://<pc>.ts.net/apk/`, each argument one bullet of its release notes. Every published
version stays downloadable; the newest release is highlighted, and `-test.N` builds are listed as
test builds. Publishing the same version and file again replaces its notes (no notes: just
regenerates the page, and puts back a published APK that went missing); a different file under a
published version is refused — bump the version. On the phone, the first install asks to allow
installs from Chrome, and Google Play Protect may block the app as from an unknown developer:
More details → Install anyway (the page says so too). `publish` writes `devops/data/apk/` directly, or through a `node:22-alpine`
container when that folder isn't writable (root-owned on Linux, since Docker created it). The
`apk` container (`devops/apk/`) serves it.

**Updates.** Once installed, the app checks the registry's `latest.json` at start and whenever it
comes back to the foreground (the phone needs Tailscale on to reach it). When a newer version is published, a
sheet with its release notes opens by itself (once per version; after Later, an "↑ <version>" chip on Home reopens it). Update
downloads the APK inside the app and opens Android's installer — the first time, Android asks to
allow installs from Personal Copilot. Only releases count: `-test.N` builds never reach
`latest.json`. The registry address is baked in at build time: `APK_REGISTRY_URL` (env or
`devops/.env`), else `https://<GATEWAY_PUBLIC_URL's host>/apk/` — the registry's HTTPS address as
`devops/tailscale/serve.js` publishes it.

**Smoke test on the phone** (opt-in, before a release): with the APK installed, the phone unlocked
and on USB with USB debugging allowed, `node devops/maestro/smoke.js` checks Home's Shabbat times,
adds a reminder and waits for its notification, then deletes it (`--quick` checks the alarm is set
instead of waiting; `--device <ip:port>` uses wireless debugging, the only way on Windows). Maestro
and adb run in Docker; screenshots land in `devops/data/maestro/`.

## Secrets between PCs

The secrets — `devops/.env`, `backend/.env` (old values, no longer read by anything), and in `devops/data/android/` the signing key
(`release.keystore`) and its passwords (`keystore.properties`) — never go in git. `scripts/secrets.js` packs them into one encrypted file. It works with two files,
both in the repo's `secrets/` folder (gitignored, so they never reach git either):

| File | What it is |
| --- | --- |
| `secrets/secrets.enc` | every secret above, encrypted (AES-256-GCM) |
| `secrets/secrets-key.json` | the key that opens it — without it secrets.enc can't be read |

**Where they're kept:** both in your Google Drive, uploaded and downloaded by hand. Drive is the
only copy off the PCs, so don't lose access to it. Anyone who gets both files can read every
secret; keeping secrets-key.json in a password manager instead of next to secrets.enc is safer.

**Decrypt on a PC** (a new one, or after another PC changed a secret):

1. Download `secrets.enc` and `secrets-key.json` from Google Drive into the repo's `secrets/` folder
   (create it if it's missing).
2. `node scripts/secrets.js pull` — writes each secret into place; any file it replaces is kept as
   `<file>.bak` (gitignored).

**Change a secret:** edit it on this PC, `node scripts/secrets.js push` (rewrites
`secrets/secrets.enc`), then upload it to Google Drive over the old one — Drive keeps the earlier
versions. `node scripts/secrets.js status` shows what differs between secrets.enc and this PC.

Each PC keeps its own `GATEWAY_PUBLIC_URL`/`APK_REGISTRY_URL` (stored blank, filled from the PC's
own `devops/.env`). `pull` refuses, unless you add `--force`, to replace this PC's signing key or to
change `KEYCLOAK_USERS_SECRET` in `devops/.env` (this PC's Keycloak keeps the one it was first started with, so login
would stop working). A damaged secrets.enc, or
the wrong key, is refused instead of written out. `node scripts/secrets.js init` made the key once;
run it again only to start over with a new key (then push and upload both files).

## Versions

Every component's version is in `version/versions.json`; `node scripts/version.js` shows and bumps them
(rules in CLAUDE.md's "Versions"). The Settings screen (the gear on each tab) shows the
frontend's version. Gateway reports its own in the status the hidden Admin tab shows (admins only).

## Commit hook

Commits are checked by a git hook, set up once per PC with `npm install --no-package-lock` at the repo root. It runs
`gofmt` on the staged Go files, in Docker, so Docker must be running to commit Go. Other commits aren't affected.

## Docs drift check

`node scripts/docs-check.js` checks the docs against the code (paths they name, `devops/.env`'s and
the Go services' variables, services, version components, no plan references) and exits
1 on drift; `--changed` first lists the docs your uncommitted changes should update.

## Git rule for Claude and every agent

**Never stage or commit anything unless the user explicitly says so** ("stage this", "commit
this"). Finishing a task, ticking a plan box, or being told "ok, go ahead" is *not* permission.
Leave all changes unstaged in the working tree so the user can review the diff first.

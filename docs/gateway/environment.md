# Gateway environment

Gateway is KrakenD (`devops/krakend/`). It reads only what `devops/krakend/docker-compose.yml`'s `environment:`
gives it: no `backend/.env` (`env_file: !reset []`) and no `docker.env`. Its routes, rate limits, timeouts and
trusted proxies are settings in `krakend.json`, not variables.

- **`JWT_SECRET`** — the key Gateway checks access tokens with. It must be byte-identical to the Users Service's
  copy: Users signs, Gateway checks.
  - It comes from `devops/.env`, via an explicit `${JWT_SECRET}`.
  - It must be **at least 32 bytes**, because KrakenD's JWT library refuses a shorter HS256 key. `entrypoint.sh`
    exits with a message rather than start with a short one.
  - Make one with `openssl rand -base64 48`. On Windows, check that no carriage return comes with it.
  - `entrypoint.sh` writes it into a JWK file (`/tmp/jwk.json`) at start; KrakenD reads the key only from a file.
- **`FC_ENABLE=1`, `FC_SETTINGS=/etc/krakend/settings`** — KrakenD's flexible config. `krakend.json` is read as a
  template, and `version/versions.json` is mounted as a settings file, so `/admin/status` reports Gateway's version
  from it.
- **`USAGE_DISABLE=1`** — turns off the anonymous usage stats KrakenD sends to its makers by default.

The port is not a variable: KrakenD listens on `8080` (`krakend.json`'s `port`), which compose publishes on
`127.0.0.1:8000`. See [docs/users/environment.md](../users/environment.md) for the Users side of `JWT_SECRET`, and
`docs/specs/architecture.md` for how the `127.0.0.1`-only port, `tailscale serve` and `trusted_proxies` make the
per-IP rate limit safe.

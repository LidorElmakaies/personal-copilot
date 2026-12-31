# Gateway environment

Gateway is KrakenD (`devops/krakend/`). It reads only what `devops/krakend/docker-compose.yml`'s `environment:`
gives it: no `backend/.env` (`env_file: !reset []`) and no `docker.env`. Its routes, rate limits, timeouts and
trusted proxies are settings in `krakend.json`, not variables. None of them is a secret: it checks tokens with the public
keys it fetches from Keycloak.

- **`FC_ENABLE=1`, `FC_SETTINGS=/etc/krakend/settings`** — KrakenD's flexible config. `krakend.json` is read as a
  template, and `version/versions.json` is mounted as a settings file, so `/admin/status` reports Gateway's version
  from it.
- **`USAGE_DISABLE=1`** — turns off the anonymous usage stats KrakenD sends to its makers by default.

The port is not a variable: KrakenD listens on `8080` (`krakend.json`'s `port`), which compose publishes on
`127.0.0.1:8000`. See `docs/specs/architecture.md` for how the `127.0.0.1`-only port, `tailscale serve` and `trusted_proxies` make the
per-IP rate limit safe.

# Finance environment

What the `finance` service reads (`backend/finance/config.go`). It listens on 8002, which isn't a variable. In Docker, the
values come from its compose file, `devops/finance/docker-compose.yml`; see
[docs/devops/environment.md](../devops/environment.md).

- **`DATABASE_URL`** — Postgres; required. Its compose file sets it, over `devops/docker.env`'s, to connect as the database
  user `finance`, which reaches only the schema `finance`.
- **`OTEL_EXPORTER_OTLP_ENDPOINT`** — the Collector. In Docker, from `devops/docker.env`; without it, logs go to stdout
  only.

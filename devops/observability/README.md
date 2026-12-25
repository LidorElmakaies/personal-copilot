# Observability stack

OTel Collector -> fans out to Loki (logs), Prometheus (metrics), Tempo (traces) -> all viewable in
Grafana. Every backend app (`users`, `finance`) sends
telemetry here via `backend/libs/otel`; Gateway (KrakenD) sends traces and metrics as `gateway`.

```bash
docker compose up -d      # or: make up (same thing, nicer aliases — see Makefile)
```

Grafana: http://localhost:3001, on this PC only (admin/admin — every port here is on `127.0.0.1`; change the
password before it's ever reachable from elsewhere). No dashboards are
provisioned yet — `grafana/provisioning/dashboards/json/` is where they go; see
`.claude/agents/devops.md`'s "Grafana dashboards" section for the pattern to follow (one dashboard
per service, verified against real running-stack data before it's considered done — not screenshots
of a plausible-looking panel).

Must be started before `devops/`'s app stack (`docker compose up`), whose backend services join this
stack's `observability` Docker network (declared `external: true`) — see root CLAUDE.md's "First
run".

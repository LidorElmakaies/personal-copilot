# Backend conventions — every language

The rules every backend service follows, whatever it's written in. What's specific to Go is in its agent guide,
[`backend-go.md`](../../.claude/agents/backend/backend-go.md). No service exists yet: only Gateway, Keycloak and Postgres run, and
[the Go backend plan](../plans/go-backend/plan.md) builds the rest.

## Boundaries

- **Gateway is the only backend service reachable from outside the Docker network.** An internal service never gets a
  published port, and the app never calls one directly. If a design needs either, stop and ask. See
  `.claude/memory/feedback_gateway_only_service_access.md`.
- **Gateway is KrakenD, a config file** (`devops/krakend/krakend.json`), not code. A new route on a service needs an
  endpoint there: copy one with the same auth and rate tier, then run `node --test scripts/krakend.test.js`. Every route
  outside `/auth/` checks the token; an unlisted route is a `404`.
- **Internal services never verify tokens.** Gateway checks the token and sets `X-User-Id` from its `sub`, replacing any
  the client sent. A service reads that header, and answers `401` when a user's route comes without it.
- **Every query on a user's data filters by that user id.** Someone else's row is a `404`, never a `403`.
- **The access token is the source of truth for who the client is** (`{ sub, role, email }`). No `/me`-style identity
  endpoint, and no `user` object in a login response. A claim that changes is handled by issuing a fresh token pair.

## Layers

`api` (HTTP, jobs: any entry point) → `application` (use cases, and the interfaces they need) → `infrastructure`
(Postgres, HTTP clients: what implements those interfaces). `models` holds the domain types and imports nothing of ours.

- Application code depends on interfaces, never on a concrete adapter, a framework or SQL.
- Table mappings stay in infrastructure; the application works with `models`.
- Look for an existing helper before writing a check again. Changing one that other callers use is a cross-cutting
  change: propose it first.

## Data

- **One Postgres, one database (`personal_copilot`), a schema per service.** A service writes only its own schema. Add a
  new schema to `postgres-init` in `devops/postgres/docker-compose.yml`.
- A user's tables reference `users.users(id)` with `ON DELETE CASCADE`, so deleting an account deletes its data.
- **Migrations only**, run when the service starts, never edited once committed.
- **Money is whole agorot in an integer**, never a float. A day of spending is a `date` in Israel time.
- A create that the phone may send twice is idempotent on its `client_id`.

## Running and watching

- `GET /health` answers `{ status, service, version, builtAt, startedAt }`; Gateway's `/admin/status` reads it. The
  version comes from `version/versions.json`, baked in by the Dockerfile. See `docs/specs/services.md#versions`.
- Traces, metrics and logs go to the OTel Collector over OTLP/gRPC (`OTEL_EXPORTER_OTLP_ENDPOINT`), under the service's
  own name. An unreachable collector loses telemetry without failing the service.
- Trace context (`traceparent`) is passed on every call to another service, and into every background job.
- Never put these in a log, a span or an error the client sees: passwords, tokens, card numbers, statement text, what an
  entry was for.
- Logs are structured, one event a line, with ids rather than contents.

## Finding a bug

1. Reproduce it with one request: `node scripts/test-accounts.js token <n>` gives a Bearer token for
   `127.0.0.1:8000`, once there is a `users` service to log in to.
2. Find that request's trace in Grafana (`127.0.0.1:3001`, Tempo). The first failed or slow span says which service and
   which call.
3. Read that trace's logs in Loki by its trace id.
4. Write the failing test, then fix the cause, not the place where it showed.
5. A trace that stops at a service means its context wasn't passed on, or its telemetry never started. Fix that first.

## Comments

One line at most, and only for what the code can't say. More than a line is for a real footgun. Explanations go in
`docs/specs/`.

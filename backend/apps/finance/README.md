# Finance Service — implementation notes

The contract lives in [`docs/specs/services.md`](../../../docs/specs/services.md#finance); the feature's design
and stages in [`docs/plans/finance/`](../../../docs/plans/finance/). This file is the "why" behind decisions
here that aren't obvious from the code or from those docs.

## Migrations only, never `synchronize` (`finance.module.ts`)

Unlike Users, Finance never lets TypeORM sync its tables, in any `NODE_ENV`: it holds the user's money
records, so every change to its tables is a migration in `infrastructure/postgres/migrations/`, listed
in that folder's `index.ts` (`FINANCE_MIGRATIONS`, oldest first), applied on boot (`migrationsRun`,
recorded in `finance.migrations`). The schema itself is created by `devops/postgres`'s `postgres-init`.

## Layering

Users' clean/hexagonal layering (`.claude/agents/backend/backend-js.md`): `api/` → `application/` →
`infrastructure/`, plus `models/` and `entities/`. The skeleton has only `api/` (`/health`) and the
migrations; the rest arrives with the first tables (Finance plan B2).

# backend

There is no service here yet: they are built in Go, by
[docs/plans/go-backend/plan.md](../docs/plans/go-backend/plan.md), which also shows the folders they go in. Until its stage G4
there is no login. What the services must answer is in [contract.md](../docs/plans/go-backend/contract.md), and the rules
they follow in [docs/backend/conventions.md](../docs/backend/conventions.md).

- `go/` — the Go module (`go.mod`), with the linter's settings (`.golangci.yml`), one `Dockerfile` for every service, and
  the code services share, `internal/platform/`. `node devops/go/go.js check` runs every
  check on it in Docker, so Go needn't be installed; the other commands are at the top of
  [go.js](../devops/go/go.js).
- `.env.example` — copy it to `.env`. Compose needs that file to start the stack (`devops/common.yml`), though nothing
  reads its values; see [docs/devops/environment.md](../docs/devops/environment.md).

Gateway, the one backend service that runs, is KrakenD: [devops/krakend/](../devops/krakend/README.md).

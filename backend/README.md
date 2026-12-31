# backend

There is no service code here yet: the services are built in Go, by
[docs/plans/go-backend/plan.md](../docs/plans/go-backend/plan.md), which also shows the folders they go in. Until its stage G4
there is no login. What the services must answer is in [contract.md](../docs/plans/go-backend/contract.md), and the rules
they follow in [docs/backend/conventions.md](../docs/backend/conventions.md).

- `.env.example` — copy it to `.env`. Compose needs that file to start the stack (`devops/common.yml`), though nothing
  reads its values; see [docs/devops/environment.md](../docs/devops/environment.md).

Gateway, the one backend service that runs, is KrakenD: [devops/krakend/](../devops/krakend/README.md).

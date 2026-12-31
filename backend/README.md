# backend

The services behind Gateway. What each one answers is in [docs/specs/services.md](../docs/specs/services.md), what's built
next in [docs/plans/finance/plan.md](../docs/plans/finance/plan.md), and the rules they follow in [docs/backend/conventions.md](../docs/backend/conventions.md).

Each service gets one folder here, named for what it does, whatever its language:

| Folder | Language | |
|---|---|---|
| `users/` | Go | login, accounts and profiles, in front of Keycloak |
| `finance/` | Go | the Finance tab's cards, categories and entries |
| `common/go/` | Go | the code Go services share |

- `go.mod`, `.golangci.yml`, `Dockerfile`, `.dockerignore` — one of each for every Go service: the module, the linter's
  settings, the image and what may go into it. `node devops/go/go.js check` runs every
  check on it in Docker, so Go needn't be installed; the other commands are at the top of
  [go.js](../devops/go/go.js).

Gateway and Keycloak run too, with no code of ours: [devops/krakend/](../devops/krakend/README.md) and
[devops/keycloak/](../devops/keycloak/README.md).

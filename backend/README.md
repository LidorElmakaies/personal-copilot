# backend

The services behind Gateway. What each one answers is in [docs/specs/services.md](../docs/specs/services.md), what's built
next in [docs/plans/go-backend/plan.md](../docs/plans/go-backend/plan.md), and the rules they follow in [docs/backend/conventions.md](../docs/backend/conventions.md).

Each service gets one folder here, named for what it does, whatever its language:

| Folder | Language | |
|---|---|---|
| `users/` | Go | login, accounts and profiles, in front of Keycloak |
| `common/go/` | Go | the code Go services share |

- `go.mod`, `.golangci.yml`, `Dockerfile`, `.dockerignore` — one of each for every Go service: the module, the linter's
  settings, the image and what may go into it. `node devops/go/go.js check` runs every
  check on it in Docker, so Go needn't be installed; the other commands are at the top of
  [go.js](../devops/go/go.js).
- `.env.example` — copy it to `.env`. Compose needs that file to start the stack (`devops/common.yml`); set the
  admin account in it. See [docs/devops/environment.md](../docs/devops/environment.md).

Gateway and Keycloak run too, with no code of ours: [devops/krakend/](../devops/krakend/README.md) and
[devops/keycloak/](../devops/keycloak/README.md).

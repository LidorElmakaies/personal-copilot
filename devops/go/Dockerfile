# Go and its checkers, so nothing is installed on the host. Run through `node devops/go/go.js`.
# The Go version is go.mod's too (go.test.js compares them). Debian, not alpine: -race needs cgo.
FROM golangci/golangci-lint:v2.16.0 AS lint

FROM golang:1.27.5-trixie
RUN GOBIN=/usr/local/bin go install golang.org/x/vuln/cmd/govulncheck@v1.11.0 && rm -rf /go/pkg /root/.cache
COPY --from=lint /usr/bin/golangci-lint /usr/local/bin/

# One volume for every cache (go.js), writable by whichever user runs the container.
RUN mkdir -m 777 /cache
ENV HOME=/tmp GOTOOLCHAIN=local GOMODCACHE=/cache/mod GOCACHE=/cache/build GOLANGCI_LINT_CACHE=/cache/lint
WORKDIR /src

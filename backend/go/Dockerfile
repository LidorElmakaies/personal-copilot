# One Dockerfile for every Go service: SERVICE names its folder in cmd/ and its entry in version/versions.json.
# The compose file gives it the build context `version` (the repo's version/ folder); see .claude/agents/devops.md.
FROM golang:1.27.5-trixie AS source
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .

# Only this service's version, so bumping another one doesn't rebuild this image.
FROM golang:1.27.5-trixie AS own-version
ARG SERVICE
COPY --from=version versions.json /versions.json
RUN sed -n "s/^ *\"$SERVICE\": *\"\([^\"]*\)\".*/\1/p" /versions.json > /own-version && test -s /own-version

FROM source AS build
ARG SERVICE
COPY --from=own-version /own-version /own-version
RUN info=personal-copilot/internal/platform/buildinfo \
 && go build -trimpath -o /service \
    -ldflags "-s -w -X $info.version=$(cat /own-version) -X $info.builtAt=$(date -u +%Y-%m-%dT%H:%M:%SZ)" "./cmd/$SERVICE"

# Nothing but the program and the certificates it needs to call an https address.
FROM scratch
COPY --from=source /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /service /service
USER 65532:65532
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s --start-interval=1s CMD ["/service", "healthcheck"]
ENTRYPOINT ["/service"]

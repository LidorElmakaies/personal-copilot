#!/bin/sh
# KrakenD reads the HS256 key only from a JWK file: build it from JWT_SECRET at start, never in git or the image.
set -eu
: "${JWT_SECRET:?JWT_SECRET is required}"
k=$(printf %s "$JWT_SECRET" | base64 | tr -d '\n=' | tr '+/' '-_')
umask 077
printf '{"keys":[{"kty":"oct","alg":"HS256","k":"%s"}]}' "$k" > /tmp/jwk.json
chown krakend /tmp/jwk.json
exec docker-entrypoint.sh "$@"

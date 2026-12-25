#!/bin/sh
# KrakenD reads the HS256 key only from a JWK file: build it from JWT_SECRET at start, never in git or the image.
set -eu
: "${JWT_SECRET:?JWT_SECRET is required}"
# KrakenD's JWT library refuses an HS256 key under 32 bytes: every token would be a 401. Fail loudly instead.
if [ "$(printf %s "$JWT_SECRET" | wc -c)" -lt 32 ]; then
  echo "JWT_SECRET must be at least 32 bytes for KrakenD's HS256 check" >&2
  exit 1
fi
k=$(printf %s "$JWT_SECRET" | base64 | tr -d '\n=' | tr '+/' '-_')
umask 077
# On a restart the last start's file is still here, owned by krakend: /tmp's sticky bit stops even root from
# overwriting it (protected_regular), so remove it first.
rm -f /tmp/jwk.json
printf '{"keys":[{"kty":"oct","alg":"HS256","k":"%s"}]}' "$k" > /tmp/jwk.json
chown krakend /tmp/jwk.json
exec docker-entrypoint.sh "$@"

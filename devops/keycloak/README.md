# Keycloak

Keeps the accounts, passwords and sessions, and signs the access tokens. The `users` service stands in
front of it, and Gateway checks tokens with its public keys. No published port: only the Docker network reaches it, and
the phone never does. Its contract is in
[docs/specs/services.md](../../docs/specs/services.md#keycloak).

- `docker-compose.yml` — the pinned image, its settings and its memory limit.
- `personal-copilot-realm.json` — the realm: token lifetimes, the `users` client and what a user has. No secrets:
  `${KEYCLOAK_USERS_SECRET}` comes from `devops/.env`. `node --test scripts/keycloak.test.js` checks its rules.

## Changing the realm

**Keycloak reads the file only when the realm doesn't exist yet.** Editing it changes nothing on a running stack.

While no account matters, make the realm again. This deletes every account,
and its data:

```bash
cd devops
docker compose stop keycloak
docker compose exec postgres psql -U postgres -d personal_copilot -c "DROP SCHEMA keycloak CASCADE" -c "TRUNCATE users.users CASCADE"
docker compose up -d
```

Once accounts matter, make the change in the file, then the same one in the running realm. There is no admin login to do
it with, so this makes a temporary one inside the container, changes one setting, shows it, and deletes the login again. No
account is touched and nothing restarts. From `devops/`, in PowerShell or bash, with your setting in the `update` line:

```bash
docker compose exec keycloak bash -c '
cd /opt/keycloak/bin; K=/tmp/kcadm.config; export TMP_SECRET=$(cat /proc/sys/kernel/random/uuid)
./kc.sh bootstrap-admin service --client-id tmp-admin --client-secret:env=TMP_SECRET --http-management-port 9100
./kcadm.sh config credentials --config $K --server http://localhost:8080 --realm master --client tmp-admin --secret $TMP_SECRET
./kcadm.sh update realms/personal-copilot --config $K -s refreshTokenMaxReuse=1
./kcadm.sh get realms/personal-copilot --config $K --fields refreshTokenMaxReuse
./kcadm.sh delete clients/$(./kcadm.sh get clients -r master -q clientId=tmp-admin --fields id --format csv --noquotes --config $K) -r master --config $K
rm $K'
```

If it stops halfway, `tmp-admin` may be left. This must print 0:

```bash
docker compose exec postgres psql -U postgres -d personal_copilot -Atc "SELECT count(*) FROM keycloak.client WHERE client_id = 'tmp-admin'"
```

## There is no admin account

Keycloak starts without one, and says so in its log. The admin and account pages are off (`KC_FEATURES_DISABLED`). The
`users` client manages accounts with its own secret and can do nothing else: no realm settings, no clients.

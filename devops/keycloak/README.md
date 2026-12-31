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
docker compose up -d && docker compose restart users   # the restart makes the admin account again
```

Once accounts matter, make the same change in the file and, through the admin API, in the running realm.

## There is no admin account

Keycloak starts without one, and says so in its log. The admin and account pages are off (`KC_FEATURES_DISABLED`). The
`users` client manages accounts with its own secret and can do nothing else: no realm settings, no clients.

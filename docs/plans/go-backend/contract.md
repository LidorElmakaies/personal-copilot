# What the Go services must answer

The contract of the TypeScript services, written down before their code is deleted (it stays in git at `c673503`, under
`backend/apps`). The app and Gateway depend on it, so the Go services answer the same. Where Keycloak changes something,
the last section says so.

## `users` (port 8001, Docker network only)

| Route | Body | Answers |
|---|---|---|
| `POST /auth/register` | `email`, `password` (8 or more), `firstName?`, `lastName?`, `phone?` | `201` tokens · `409` email taken |
| `POST /auth/login` | `email`, `password` | `200` tokens · `401` |
| `POST /auth/refresh` | `refresh_token` | `200` tokens · `401` used, expired or unknown |
| `POST /auth/logout` | `refresh_token` | `204`, also for an unknown one |
| `POST /auth/account` | `email`, `currentPassword`, `newEmail?`, `newPassword?` (8 or more) | `200` tokens · `400` neither sent · `401` · `409` |
| `DELETE /auth/account` | `email`, `currentPassword` | `204` · `401` |
| `GET /users/me` | — | `200` profile · `404` no such user |
| `PATCH /users/me` | any of `firstName`, `lastName`, `phone` | `200` profile · `400` nothing sent · `404` |
| `PUT /users/me/location` | `lat`, `lon` | `200` profile · `404` |
| `GET /health` | — | `200` `{ status: "ok", service, version, builtAt, startedAt }` |

A body that breaks a rule is a `400`. Fields that aren't listed are ignored. `lat` is a number from -90 to 90, `lon` from
-180 to 180. A JSON body can be up to 100 kB.

**Tokens:** `{ "access_token", "refresh_token" }`, and nothing else.
- The access token is a JWT that lasts 15 minutes and carries `sub` (the user id), `role` (`"user"` or `"admin"`, one
  string), `email`, `iat` and `exp`. The app reads the first three from it, and renews a minute before `exp`; without an
  `exp` it takes the token as expired.
- The refresh token lasts 30 days and works once. Of two refreshes with the same one at once, only one gets a pair. A used
  one stays used even when making the new pair fails.
- The app signs out when `/auth/refresh` answers `400` or `401`, and keeps the session on anything else. So those two mean
  only "this token is no good"; when Postgres or Keycloak can't be reached, answer a `5xx`.

**Profile:** `{ firstName, lastName, phone, location: { lat, lon, updatedAt } | null }`; a detail not set is `null`.
`updatedAt` is an ISO time in UTC, set by the server. Every account has a profile from the moment it's made, the admin too.

**Health:** `version` is the service's own entry in `version/versions.json`, `null` if not found; `builtAt` is when the image
was built, `null` outside Docker. Gateway's `/admin/status` waits 3 seconds for it, and the app shows a service as up only when
`status` is `ok`.

**Errors:** `{ "statusCode", "message", "error" }`. `message` is a string or a list of strings. The app never shows it: it
finds its own words (English or Hebrew) by the exact text of the ones marked *, in `errorKey.js`, so keep those word for word:
- `Invalid email or password` *: the same for an unknown email and a wrong password.
- `Invalid or expired refresh token`
- `At least one of newEmail or newPassword is required`
- `Nothing to update`
- `Email is already registered` *: the `409`.
- `Account not found` *: the `404`s of `/users/me*`.
- `Missing forwarded user id`: the `401` of a user's route called without `X-User-Id`.
- A field that breaks a rule: a list with one sentence for each problem. Their wording is free.

**Rules**
- An email is stored in lower case and is unique. Two registers at the same moment can't both pass.
- Names: trimmed, 1–100 characters, English or Hebrew letters with single spaces
  (`^[A-Za-zא-ת]+(?: [A-Za-zא-ת]+)*$`). Phone: `^\+[1-9]\d{6,14}$`.
- In `PATCH`, a field not sent stays as it is, and `null` clears it.
- `/auth/account` asks for the current password and needs no token. It always gives a new pair. A new email and a new
  password sent together are saved together or not at all. Sending the account's own email isn't a conflict.
- A new password ends every other session at its next refresh. A new email alone ends none.
- Deleting an account is immediate and deletes its profile, sessions and data. An access token issued before still passes
  Gateway until it expires, so `/users/me*` answers it with `404`, and a write makes nothing.
- An email ending in `.test` is a test account (`is_test`), also after an email change. The service accepts one; Gateway
  and the app refuse it.
- `register` always makes a `user`. The one admin is made at start from `ADMIN_EMAIL` and `ADMIN_PASSWORD`, only if no
  account has that email; without both variables, none is made. An existing account is never changed, so a password
  changed in the app survives a restart.
- `/users/me*` takes the user from `X-User-Id`, set by Gateway; without it, `401`.

## `finance` (port 8002, Docker network only)

| Route | Answers |
|---|---|
| `GET /finance/ping` | `200` `{ ok: true, userId }`, from `X-User-Id` |
| `GET /health` | as above |

## Who relies on it

- **The app**: `authService.js`, `usersService.js`, `adminService.js`, `errorKey.js` and `systemStatus.js` in
  `frontend/src/features/account/`, and `frontend/src/shared/` (`utils/jwt.js`, `utils/validation.js`, which has the same
  name rule, and `http/`).
- **Gateway**: `krakend.json` calls `http://users:8001` and `http://finance:8002`, each route with the same method and path.
- **`scripts/test-accounts.js`**: register (`201`, `409`), login and delete (`204`) on `http://users:8001`, from the stack's
  network. Its `list` and `delete all` read `email`, `created_at` and `is_test` from `users.users`.

## What changes with Keycloak

- User ids are Keycloak's. No existing account or session carries over.
- Passwords, sessions, roles and emails are in Keycloak. `users.users` keeps only the id and `is_test`, so
  `test-accounts.js` has to get the emails some other way.
- Tokens are signed with Keycloak's key (RS256). `JWT_SECRET` and `PASSWORD_PEPPER` go away.
- Sending a used refresh token again also ends its session, so the pair that replaced it stops working too: whoever
  holds a stolen token can't go on using it. The app sends one refresh at a time, so it doesn't meet this.

What Keycloak answers, tried in G3 (`devops/keycloak/`), for whoever writes `users`:
- **Managing accounts** needs a token asked for with `grant_type=client_credentials` and `scope=kc-admin-api`; without the
  scope every admin call is a `401`.
- A wrong password and an unknown email are both a `400` `invalid_grant`, and so is a refused refresh token. `users` turns
  them into the `401`s above. Anything else from Keycloak is a `5xx`.
- **A password under 8 characters is a `500`** from the admin API, though nothing is made: check the length first.
- An email already taken, in any case, is a `409`. Keycloak stores emails in lower case.
- `role` is a user attribute, `user` unless set. Only the admin API can set it, to `user` or `admin`.
- Changing a password ends no session: `users` has to end them.

The settings of KrakenD's token check that accepted Keycloak's tokens, for G4.6: `"alg": "RS256"`,
`"jwk_url": "http://keycloak:8080/realms/personal-copilot/protocol/openid-connect/certs"`, `"disable_jwk_security": true`
(the address is HTTP, inside the Docker network), `"cache": true` and
`"issuer": "http://keycloak:8080/realms/personal-copilot"`; `propagate_claims`, `roles_key` and `roles` stay as they are.

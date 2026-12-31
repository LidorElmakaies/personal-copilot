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

A body that breaks a rule is a `400`. Fields that aren't listed are ignored; a listed one written in another case (`Email`)
is a `400`, because Gateway's rules mind the case. `lat` is a number from -90 to 90, `lon` from
-180 to 180. A JSON body can be up to 100 kB.

**Tokens:** `{ "access_token", "refresh_token" }`, and nothing else.
- The access token is a JWT that lasts 15 minutes and carries `sub` (the user id), `role` (`"user"` or `"admin"`, one
  string), `email`, `iat` and `exp`. The app reads the first three from it, and renews a minute before `exp`; without an
  `exp` it takes the token as expired.
- The refresh token lasts 30 days and is replaced at each use. If the answer was lost on the way, the same one works once
  more, until its replacement is used.
- The app signs out when `/auth/refresh` answers `400` or `401`, and keeps the session on anything else. So those two mean
  only "this token is no good"; when Postgres or Keycloak can't be reached, answer a `5xx`.

**Profile:** `{ firstName, lastName, phone, location: { lat, lon, updatedAt } | null }`; a detail not set is `null`.
`updatedAt` is an ISO time in UTC, set by the server. Every account has a profile from the moment it's made.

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
- An email is at most 254 characters, stored in lower case, and unique. Two registers at the same moment can't both pass.
- Names: trimmed, 1–100 characters, English or Hebrew letters with single spaces
  (`^[A-Za-zא-ת]+(?: [A-Za-zא-ת]+)*$`). Phone: `^\+[1-9]\d{6,14}$`.
- In `PATCH`, a field not sent stays as it is, and `null` clears it.
- `/auth/account` asks for the current password and needs no token. It always gives a new pair. A new email and a new
  password sent together are saved together or not at all. Sending the account's own email isn't a conflict.
- A new password ends every other session at its next refresh, also when it's then refused because the new email is taken. A
  new email alone ends none.
- Two changes of one account at the same moment take turns. The second gets the `401` of a wrong password.
- Deleting an account is immediate and deletes its profile, sessions and data. An access token issued before still passes
  Gateway until it expires, so `/users/me*` answers it with `404`, and a write makes nothing.
- An email ending in `.test` is a test account (`is_test`), also after an email change. The service accepts one; Gateway
  and the app refuse it.
- `register` always makes a `user`. An existing account is made an admin only on the PC, with
  `node scripts/admin.js add <email>`; no route does it.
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
- Sending a refresh token whose replacement was already used, or the same one a third time, ends its session: whoever
  holds a stolen token loses it at the owner's next refresh.

What Keycloak answers, tried in G3 (`devops/keycloak/`), for whoever writes `users`:
- **Managing accounts** needs a token asked for with `grant_type=client_credentials` and `scope=kc-admin-api`; without the
  scope every admin call is a `401`.
- A wrong password and an unknown email are both a `400` `invalid_grant`, and so is a refused refresh token. `users` turns
  them into the `401`s above. Anything else from Keycloak is a `5xx`.
- **A password under 8 characters is a `500`** from the admin API, though nothing is made: check the length first.
- An email already taken, in any case, is a `409`. Keycloak stores emails in lower case.
- `role` is a user attribute, `user` unless set. Only the admin API can set it, to `user` or `admin`.
- Changing a password ends no session: `users` has to end them.

`users` is built to this contract; what it answers today is in [services.md](../../specs/services.md#users).

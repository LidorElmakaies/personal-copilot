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

A body that breaks a rule is a `400`. Fields that aren't listed are ignored.

**Tokens:** `{ "access_token", "refresh_token" }`, and nothing else.
- The access token lasts 15 minutes and carries `sub` (the user id), `role` (`"user"` or `"admin"`, one string) and
  `email`. The app reads all three from it.
- The refresh token lasts 30 days and works once. Of two refreshes with the same one at once, only one gets a pair.

**Profile:** `{ firstName, lastName, phone, location: { lat, lon, updatedAt } | null }`; a detail not set is `null`.

**Errors:** `{ "statusCode", "message", "error" }`. `message` is a string or a list of strings. The app never shows it: it
finds its own words (English or Hebrew) by the exact text of the ones marked *, in `errorKey.js`, so keep those word for word:
- `Invalid email or password` *: the same for an unknown email and a wrong password.
- `Invalid or expired refresh token`
- `At least one of newEmail or newPassword is required`
- `Nothing to update`
- `Email is already registered` *: the `409`.
- `Account not found` *

**Rules**
- An email is stored in lower case and is unique. Two registers at the same moment can't both pass.
- Names: trimmed, 1–100 characters, English or Hebrew letters with single spaces
  (`^[A-Za-zא-ת]+(?: [A-Za-zא-ת]+)*$`). Phone: `^\+[1-9]\d{6,14}$`.
- In `PATCH`, a field not sent stays as it is, and `null` clears it.
- `/auth/account` asks for the current password and needs no token. It always gives a new pair.
- A new password ends every other session at its next refresh.
- Deleting an account is immediate and deletes its profile and data.
- An email ending in `.test` is a test account (`is_test`), also after an email change. The service accepts one; Gateway
  and the app refuse it.
- The one admin is made at start from `ADMIN_EMAIL` and `ADMIN_PASSWORD`, only if no account has that email. An existing
  account is never changed.
- `/users/me*` takes the user from `X-User-Id`, set by Gateway; without it, `401`.

## `finance` (port 8002, Docker network only)

| Route | Answers |
|---|---|
| `GET /finance/ping` | `200` `{ ok: true, userId }`, from `X-User-Id` |
| `GET /health` | as above |

## What changes with Keycloak

- User ids are Keycloak's. No existing account or session carries over.
- Passwords, sessions, roles and emails are in Keycloak. `users.users` keeps only the id and `is_test`.
- Tokens are signed with Keycloak's key (RS256). `JWT_SECRET` and `PASSWORD_PEPPER` go away.

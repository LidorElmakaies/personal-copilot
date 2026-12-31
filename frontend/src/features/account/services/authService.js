import { URLS } from '../../../shared/config/urls';
import { parseErrorMessage } from '../../../shared/http/apiError';

// As authorizedFetch's errors: the server's message, with its `status` (utils/errorKey.js gives the words).
const failure = async (response) =>
  Object.assign(new Error(await parseErrorMessage(response)), {
    status: response.status,
  });

// No Redux knowledge — calls Gateway only. The user comes from the access token itself (utils/jwt).
// firstName/lastName/phone are optional — undefined ones are left out of the body.
export async function register({
  email,
  password,
  firstName,
  lastName,
  phone,
}) {
  const response = await fetch(`${URLS.gateway}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, firstName, lastName, phone }),
  });
  if (!response.ok) throw await failure(response);
  return response.json(); // { access_token, refresh_token }
}

export async function login({ email, password }) {
  const response = await fetch(`${URLS.gateway}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw await failure(response);
  return response.json(); // { access_token, refresh_token }
}

// A new pair for the refresh token, which stops working (rotate-on-use). null when the server
// refuses it (revoked, expired, unknown); throws when it can't answer (offline, 5xx, rate limit).
export async function refresh(refreshToken) {
  const response = await fetch(`${URLS.gateway}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (response.status === 401 || response.status === 400) return null;
  if (!response.ok) throw await failure(response);
  return response.json(); // { access_token, refresh_token }
}

// Revokes the refresh token on the server, so it can't mint new sessions after log-out.
export async function logout(refreshToken) {
  const response = await fetch(`${URLS.gateway}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!response.ok) throw await failure(response);
}

// Authenticated by the current password in the body. A new password signs out every other session.
export async function updateAccount({
  email,
  currentPassword,
  newEmail,
  newPassword,
}) {
  const response = await fetch(`${URLS.gateway}/auth/account`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, currentPassword, newEmail, newPassword }),
  });
  if (!response.ok) throw await failure(response);
  return response.json(); // { access_token, refresh_token }
}

// Immediate and permanent.
export async function deleteAccount({ email, currentPassword }) {
  const response = await fetch(`${URLS.gateway}/auth/account`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, currentPassword }),
  });
  if (!response.ok) throw await failure(response);
}

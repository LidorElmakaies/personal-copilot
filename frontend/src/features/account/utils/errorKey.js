import { isUnreachable } from '../../../shared/http/apiError';

// The Users Service's messages the screens can meet, word for word (docs/plans/go-backend/contract.md).
const KEY_OF_MESSAGE = new Map([
  ['Invalid email or password', 'auth.wrongLogin'],
  ['Email is already registered', 'auth.emailTaken'],
  ['Account not found', 'account.notFound'],
]);

// A failed call's dictionary key, so no server or network English reaches the screen. Gateway's own
// 429 (rate limit) has no body, only the status.
export function errorKey(error) {
  if (isUnreachable(error)) return 'error.offline';
  if (error.status === 429) return 'auth.tooManyAttempts';
  return KEY_OF_MESSAGE.get(error.message) ?? 'error.unexpected';
}

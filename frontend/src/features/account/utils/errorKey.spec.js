import en from '../../../shared/i18n/en';
import { errorKey } from './errorKey';

const failed = (status, message) =>
  Object.assign(new Error(message), { status });

it.each([
  [new TypeError('Network request failed'), 'error.offline'],
  [failed(429, 'HTTP 429'), 'auth.tooManyAttempts'],
  [failed(401, 'Invalid email or password'), 'auth.wrongLogin'],
  [failed(409, 'Email is already registered'), 'auth.emailTaken'],
  [failed(404, 'Account not found'), 'account.notFound'],
  [failed(500, 'Internal server error'), 'error.unexpected'],
  [failed(502, 'HTTP 502'), 'error.unexpected'],
  [failed(400, 'toString'), 'error.unexpected'],
])('%s is %s', (error, key) => {
  expect(errorKey(error)).toBe(key);
  expect(en[key]).toBeTruthy();
});

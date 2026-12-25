const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email) {
  return EMAIL_RE.test(email.trim());
}

// Test accounts' emails end in .test: only scripts/test-accounts.js makes one, never the app
// (Gateway refuses it too). Logging in with one still works.
export function isTestEmail(email) {
  return /\.test$/i.test(email.trim());
}

// What's wrong with an email a user sets (register, change email): null, 'invalid' or 'test'.
export function newEmailProblem(email) {
  if (!isValidEmail(email)) return 'invalid';
  return isTestEmail(email) ? 'test' : null;
}

export const EMAIL_PROBLEM_TEXT = { invalid: 'auth.invalidEmail', test: 'auth.testEmail' };

// Same rules as the Users Service (NAME_MAX_LENGTH, NAME_PATTERN in backend/apps/users/src/models/profile.ts).
export const NAME_MAX_LENGTH = 100;

// English (A-Z, a-z) and Hebrew (U+05D0–U+05EA, incl. final forms) letters only — no niqqud,
// digits or punctuation. Anything else is dropped as it's typed; spaces collapse to one.
const NOT_NAME_CHAR = /[^A-Za-zא-ת ]/g;

export function sanitizeName(text) {
  return text
    .replace(NOT_NAME_CHAR, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^ /, '');
}

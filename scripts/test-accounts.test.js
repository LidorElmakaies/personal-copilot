'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { passwordFor, emailOf, createCount, envValue, checkSecret, UsageError } = require('./test-accounts');

const SECRET = 'x'.repeat(40);

test('the password is the same every time, per email and secret, in any case', () => {
  const p = passwordFor(SECRET, 'tester-1@personal-copilot.test');
  assert.equal(p.length, 24);
  assert.equal(passwordFor(SECRET, 'Tester-1@Personal-Copilot.TEST'), p);
  assert.notEqual(passwordFor(SECRET, 'tester-2@personal-copilot.test'), p);
  assert.notEqual(passwordFor('y'.repeat(40), 'tester-1@personal-copilot.test'), p);
});

test('a number is tester-<n>; an email must end in .test', () => {
  assert.equal(emailOf('3'), 'tester-3@personal-copilot.test');
  assert.equal(emailOf(' Load-7@X.Test '), 'load-7@x.test');
  for (const who of ['0', '-1', 'a@example.com', 'a@test.com', 'a@b.tests', '', undefined]) {
    assert.throws(() => emailOf(who), UsageError, String(who));
  }
});

test('create takes 1 to 1000 accounts, 1 by default', () => {
  assert.equal(createCount(undefined), 1);
  assert.equal(createCount('250'), 250);
  for (const n of ['0', '1001', '2.5', 'many']) assert.throws(() => createCount(n), UsageError, n);
});

test("the secret is devops/.env's line (a base64 value keeps its =), at least 32 characters", () => {
  const env = `A=1\r\nTEST_ACCOUNTS_SECRET=${SECRET}==\r\n# B=2\n`;
  assert.equal(envValue(env, 'TEST_ACCOUNTS_SECRET'), `${SECRET}==`);
  assert.equal(envValue(env, 'B'), '');
  assert.equal(checkSecret(SECRET), SECRET);
  for (const s of ['', 'short']) assert.throws(() => checkSecret(s), UsageError);
});

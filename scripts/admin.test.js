'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse, UsageError } = require('./admin');

test('add makes an admin, remove a user, and the email is lower case as Keycloak keeps it', () => {
  assert.deepEqual(parse(['add', ' Dana@X.com ']), { command: 'add', email: 'dana@x.com', role: 'admin' });
  assert.deepEqual(parse(['remove', 'dana@x.com']), { command: 'remove', email: 'dana@x.com', role: 'user' });
  assert.deepEqual(parse(['list']), { command: 'list' });
});

test('anything else is refused', () => {
  for (const argv of [[], ['add'], ['remove'], ['list', 'a@x.com'], ['add', 'dana'], ['add', 'a@x.com', 'b@x.com'], ['constructor', 'a@x.com']]) {
    assert.throws(() => parse(argv), UsageError, argv.join(' '));
  }
});

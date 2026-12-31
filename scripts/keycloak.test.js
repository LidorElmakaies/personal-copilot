// Safety rules of the Keycloak realm (devops/keycloak/personal-copilot-realm.json): node --test scripts/keycloak.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '../devops/keycloak');
const realm = JSON.parse(fs.readFileSync(path.join(dir, 'personal-copilot-realm.json'), 'utf8'));
const compose = fs.readFileSync(path.join(dir, 'docker-compose.yml'), 'utf8');
const users = realm.clients.find((c) => c.clientId === 'users');
const profile = JSON.parse(realm.components['org.keycloak.userprofile.UserProfileProvider'][0].config['kc.user.profile.config'][0]);

test('no secret is in the file, and no account but the service account', () => {
  assert.deepStrictEqual(realm.clients.map((c) => c.secret), ['${KEYCLOAK_USERS_SECRET}']);
  assert.deepStrictEqual(realm.users.map((u) => [u.username, u.credentials]), [['service-account-users', undefined]]);
});

test('an access token lasts 15 minutes; a refresh token 30 days, and works once more if its answer was lost', () => {
  assert.strictEqual(realm.accessTokenLifespan, 15 * 60);
  assert.strictEqual(realm.ssoSessionIdleTimeout, 30 * 24 * 60 * 60);
  assert.deepStrictEqual([realm.revokeRefreshToken, realm.refreshTokenMaxReuse], [true, 1]);
});

test('the token carries sub, email and role, each one string', () => {
  const claims = users.protocolMappers.map((m) => [m.config['claim.name'] ?? 'sub', m.config['access.token.claim'], m.config.multivalued ?? 'false']);
  assert.deepStrictEqual(claims, [['sub', 'true', 'false'], ['email', 'true', 'false'], ['role', 'true', 'false']]);
});

test('only an admin may set a role, to user or admin; no attribute is editable by the user', () => {
  for (const a of profile.attributes) assert.deepStrictEqual(a.permissions.edit, ['admin'], a.name);
  assert.strictEqual(profile.unmanagedAttributePolicy, undefined); // attributes not listed are refused
  const role = profile.attributes.find((a) => a.name === 'role');
  assert.deepStrictEqual([role.defaultValue, role.validations.options.options], ['user', ['user', 'admin']]);
});

test('the users client needs its secret and may only manage users', () => {
  assert.strictEqual(users.publicClient, false);
  assert.deepStrictEqual([users.standardFlowEnabled, users.implicitFlowEnabled, users.fullScopeAllowed], [false, false, false]);
  assert.deepStrictEqual(realm.users[0].clientRoles, { 'realm-management': ['manage-users'] });
  assert.deepStrictEqual(realm.clientScopeMappings, { 'realm-management': [{ client: 'users', roles: ['manage-users'] }] });
  assert.strictEqual(realm.registrationAllowed, false);
});

test('Keycloak has a memory limit, no published port and no web pages', () => {
  assert.match(compose, /^ {4}mem_limit: /m);
  assert.doesNotMatch(compose, /^ {4}ports:/m);
  assert.match(compose, /KC_FEATURES_DISABLED=account,account-api,admin$/m);
});

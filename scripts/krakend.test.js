// Safety rules for krakend.json, checked on every route it has — a new route needs no change here:
//   node --test scripts/krakend.test.js   (also run by node --test "scripts/*.test.js")
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'devops', 'krakend', f), 'utf8');
const config = JSON.parse(read('krakend.json'));
const id = (e) => `${e.method} ${e.endpoint}`;
const validatorOf = (e) => e.extra_config?.['auth/validator'];
const lists = (e, header) => (e.input_headers ?? []).some((h) => h.toLowerCase() === header.toLowerCase());
const ADMIN = '/admin/status';
const REALM = 'http://keycloak:8080/realms/personal-copilot';
// /auth/* carry their own credentials (a password or a refresh token); every other route needs a login.
const isOpen = (e) => e.endpoint.startsWith('/auth/');
// The credential routes: 5 a minute per client IP. Logout only ends a session.
const isStrict = (e) => isOpen(e) && e.endpoint !== '/auth/logout';

test('config format 4 (KrakenD 3.x)', () => {
  assert.equal(config.version, 4);
});

for (const e of config.endpoints) {
  test(`${id(e)}: login, headers, rate limit`, () => {
    const v = validatorOf(e);
    if (isOpen(e)) {
      assert.equal(v, undefined);
      // Over the 15 s `users` gives a change: KrakenD's default is 2 s, and a password takes Keycloak a while.
      assert.equal(e.timeout, '20s');
      // Without the token check, a listed X-User-Id would be the client's own.
      assert.ok(!lists(e, 'X-User-Id'), 'an open route must not pass X-User-Id on');
    } else {
      assert.ok(v, 'not under /auth/, so it must check the token');
      // Only Keycloak's own signature, with its public keys, on a token of our realm.
      assert.equal(v.alg, 'RS256');
      assert.equal(v.issuer, REALM);
      assert.equal(v.jwk_url, `${REALM}/protocol/openid-connect/certs`);
      assert.equal(v.cache, true);
      if (e.endpoint === ADMIN) {
        assert.equal(v.roles_key, 'role');
        assert.deepEqual(v.roles, ['admin']);
      } else {
        // KrakenD sets X-User-Id from the token, replacing any the client sent; it must be listed to be set.
        assert.deepEqual(v.propagate_claims, [['sub', 'X-User-Id']]);
        assert.ok(lists(e, 'X-User-Id'));
      }
    }
    assert.ok(!lists(e, 'Authorization'), 'services never see the token');

    const rate = isStrict(e) ? 5 : 100;
    // Without client_capacity KrakenD lets a client one request at a time.
    assert.deepEqual(e.extra_config['qos/ratelimit/router'], {
      client_max_rate: rate, client_capacity: rate, every: '1m', strategy: 'ip',
    });

    if (e.endpoint !== ADMIN) {
      // The service's status and body come back unchanged.
      assert.equal(e.output_encoding, 'no-op');
      for (const b of e.backend) assert.equal(b.encoding, 'no-op');
    }
  });
}

// Test accounts (an email ending in .test) are made only by scripts/test-accounts.js, straight to
// Users on the Docker network: Gateway refuses one wherever a client sets an email.
const SETS_EMAIL = { 'POST /auth/register': 'email', 'POST /auth/account': 'newEmail' };
for (const [route, field] of Object.entries(SETS_EMAIL)) {
  test(`${route}: refuses a .test ${field}`, () => {
    const e = config.endpoints.find((x) => id(x) === route);
    const rule = e.extra_config['validation/json-schema'].properties[field];
    assert.equal(rule.type, 'string');
    const refused = new RegExp(rule.not.pattern);
    for (const email of ['t@personal-copilot.test', 'T@X.TEST', 'a@b.Test ']) assert.ok(refused.test(email), email);
    for (const email of ['a@example.com', 'test@test.com', 'a@b.tests', 'a@test.co']) assert.ok(!refused.test(email), email);
  });
}

test(`${ADMIN}: one /health per service, the same names in "expected"`, () => {
  const e = config.endpoints.find((x) => x.endpoint === ADMIN);
  for (const b of e.backend) assert.equal(b.url_pattern, '/health', b.group);
  const { data } = e.extra_config.proxy.static;
  // The app lists Gateway, then `expected`, and shows one missing from the answer as down.
  assert.deepEqual(data.expected, e.backend.map((b) => b.group));
  assert.equal(data.gateway.version, '{{ .versions.gateway }}');
});

test('the client IP comes from X-Forwarded-For only through loopback and private networks', () => {
  const { router } = config.extra_config;
  assert.equal(router.forwarded_by_client_ip, true);
  assert.deepEqual(router.remote_ip_headers, ['X-Forwarded-For']);
  // tailscale serve and Docker's bridge; never the internet, or a caller could pick its own IP.
  assert.deepEqual(router.trusted_proxies, ['127.0.0.0/8', '::1/128', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7']);
});

test("usage stats to KrakenD's makers are off", () => {
  assert.match(read('docker-compose.yml'), /- USAGE_DISABLE=1/);
});

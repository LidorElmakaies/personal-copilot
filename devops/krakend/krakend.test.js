// Checks krakend.json's safety rules without Docker: node --test devops/krakend/krakend.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'krakend.json'), 'utf8'));
const entrypoint = fs.readFileSync(path.join(__dirname, 'entrypoint.sh'), 'utf8');
const validatorOf = (e) => e.extra_config?.['auth/validator'];
const listsUserId = (e) => (e.input_headers ?? []).some((h) => h.toLowerCase() === 'x-user-id');

test('the config is format 4 (KrakenD 3.x)', () => {
  assert.equal(config.version, 4);
});

test('every /finance/* route checks the token and sets X-User-Id from its sub', () => {
  const finance = config.endpoints.filter((e) => e.endpoint.startsWith('/finance/'));
  assert.ok(finance.length > 0);
  for (const e of finance) {
    const v = validatorOf(e);
    assert.ok(v, `${e.method} ${e.endpoint} has no auth/validator`);
    assert.equal(v.alg, 'HS256', e.endpoint);
    assert.deepEqual(v.propagate_claims, [['sub', 'X-User-Id']], e.endpoint);
    assert.ok(listsUserId(e), `${e.endpoint}: X-User-Id must be in input_headers for propagate_claims`);
  }
});

test('a route without the token check never passes a client X-User-Id on', () => {
  for (const e of config.endpoints.filter((x) => !validatorOf(x))) {
    assert.ok(!listsUserId(e), `${e.method} ${e.endpoint} would forward a client-sent X-User-Id`);
  }
});

test('every validator reads the key file entrypoint.sh writes', () => {
  for (const e of config.endpoints.filter(validatorOf)) {
    const keyPath = validatorOf(e).jwk_local_path;
    assert.ok(entrypoint.includes(`> ${keyPath}`), `${e.endpoint}: ${keyPath} is not what entrypoint.sh writes`);
  }
});

test('services answer unchanged: no-op encoding both ways', () => {
  for (const e of config.endpoints) {
    assert.equal(e.output_encoding, 'no-op', e.endpoint);
    for (const b of e.backend) assert.equal(b.encoding, 'no-op', e.endpoint);
  }
});

// Today's Gateway tiers: 5 a minute per client IP on the credential routes, 100 on the rest.
const STRICT = ['POST /auth/register', 'POST /auth/login', 'POST /auth/refresh', 'POST /auth/account', 'DELETE /auth/account'];

test('every route is rate-limited per client IP, strict on the credential routes', () => {
  for (const e of config.endpoints) {
    const id = `${e.method} ${e.endpoint}`;
    const limit = e.extra_config?.['qos/ratelimit/router'];
    assert.ok(limit, `${id} has no rate limit`);
    assert.equal(limit.strategy, 'ip', id);
    assert.equal(limit.every, '1m', id);
    assert.equal(limit.client_max_rate, STRICT.includes(id) ? 5 : 100, id);
    // Without capacity KrakenD lets a client one request at a time: the 2nd login in a minute was a 429.
    assert.equal(limit.client_capacity, limit.client_max_rate, id);
  }
});

test('the client IP comes from X-Forwarded-For only through loopback and private networks', () => {
  const router = config.extra_config.router;
  assert.equal(router.forwarded_by_client_ip, true);
  assert.deepEqual(router.remote_ip_headers, ['X-Forwarded-For']);
  // tailscale serve (on the host) and Docker's bridge; never the internet, or a caller could pick its own IP.
  assert.deepEqual(router.trusted_proxies, ['127.0.0.0/8', '::1/128', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', 'fc00::/7']);
});

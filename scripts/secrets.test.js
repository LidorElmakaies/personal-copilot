// node --test scripts/secrets.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { encrypt, decrypt, readKey, maskEnv, fillEnv, checkKeystore, collect, planPull, Refusal } = require('./secrets');

const key = crypto.randomBytes(32);
const KS = Buffer.from([0x30, 0x82, 0x10, 0xb8, 1, 2, 3]); // looks like PKCS12
const PROPS = Buffer.from('PC_KEYSTORE_PASSWORD=pw\nPC_KEY_ALIAS=personal-copilot\n');
const keytool = () => 'AA:BB';

function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-secrets-'));
  for (const [p, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true });
    fs.writeFileSync(path.join(root, p), data);
  }
  return root;
}
const bundleOf = (files) => ({
  files: Object.fromEntries(Object.entries(files).map(([p, d]) => [p, Buffer.from(d).toString('base64')])),
});

test('encrypts and decrypts; a damaged, tampered or wrong-key bundle is refused', () => {
  const blob = encrypt(Buffer.from('hello'), key);
  assert.strictEqual(decrypt(blob, key).toString(), 'hello');
  const flipped = Buffer.from(blob);
  flipped[flipped.length - 1] ^= 1;
  assert.throws(() => decrypt(flipped, key), Refusal);
  assert.throws(() => decrypt(blob, crypto.randomBytes(32)), Refusal);
  assert.throws(() => decrypt(Buffer.alloc(blob.length), key), /isn't a secrets.js file/);
  assert.notDeepStrictEqual(encrypt(Buffer.from('hello'), key), blob); // fresh IV each time
});

test('the key is read from its JSON file; anything else is refused', () => {
  const root = tree({
    'good.json': JSON.stringify({ key: key.toString('base64'), createdAt: 'x' }),
    'short.json': JSON.stringify({ key: 'AAAA' }),
    'plain.key': key.toString('base64'),
  });
  assert.deepStrictEqual(readKey(path.join(root, 'good.json')), key);
  assert.throws(() => readKey(path.join(root, 'short.json')), Refusal);
  assert.throws(() => readKey(path.join(root, 'plain.key')), Refusal);
  assert.throws(() => readKey(path.join(root, 'missing.json')), /No key at/);
});

test('per-PC .env keys are stored blank and filled back from this PC', () => {
  const env = '# c\nGATEWAY_PUBLIC_URL=https://a.ts.net:8443\r\nTEST_ACCOUNTS_SECRET=s\n';
  const masked = maskEnv(env, ['GATEWAY_PUBLIC_URL']);
  assert.strictEqual(masked, '# c\nGATEWAY_PUBLIC_URL=\r\nTEST_ACCOUNTS_SECRET=s\n');
  assert.strictEqual(fillEnv(masked, 'GATEWAY_PUBLIC_URL=https://b.ts.net:8443\n', ['GATEWAY_PUBLIC_URL']),
    '# c\nGATEWAY_PUBLIC_URL=https://b.ts.net:8443\r\nTEST_ACCOUNTS_SECRET=s\n');
  assert.strictEqual(fillEnv(masked, undefined, ['GATEWAY_PUBLIC_URL']), masked); // a new PC: left blank
  assert.strictEqual(fillEnv('A=1\n', 'APK_REGISTRY_URL=x', ['APK_REGISTRY_URL']), 'A=1\nAPK_REGISTRY_URL=x\n');
});

test('a keystore that is not one, or has no password, is refused before it goes anywhere', () => {
  assert.strictEqual(checkKeystore(KS, PROPS, keytool), 'AA:BB');
  const broken = Buffer.from([0x05, 0x02, 0x55, 0x44]); // the zero-filled copy from a pulled USB stick
  assert.throws(() => checkKeystore(broken, PROPS, keytool), /isn't a keystore/);
  assert.throws(() => checkKeystore(KS, Buffer.from('PC_KEY_ALIAS=x\n'), keytool), /no PC_KEYSTORE_PASSWORD/);
  assert.throws(() => checkKeystore(KS, PROPS, () => { throw new Refusal('wrong password'); }), /wrong password/);
});

test('push collects this PC\'s files over the bundle\'s, keeps what this PC lacks, drops what\'s no longer shared', () => {
  const root = tree({
    'devops/.env': 'GATEWAY_PUBLIC_URL=https://me.ts.net:8443\nTEST_ACCOUNTS_SECRET=s\n',
    'devops/data/android/release.keystore': KS,
    'devops/data/android/keystore.properties': PROPS,
  });
  const previous = bundleOf({
    'devops/data/android/google-services.json': '{"x":1}',
    'backend/.env': 'A=0\n',
    'devops/.env': 'GATEWAY_PUBLIC_URL=\nTEST_ACCOUNTS_SECRET=old\n',
  });
  const { files, done, fingerprint } = collect({ root, previous, keytool });
  assert.strictEqual(Buffer.from(files['backend/.env'], 'base64').toString(), 'A=0\n');
  assert.strictEqual(Buffer.from(files['devops/.env'], 'base64').toString(), 'GATEWAY_PUBLIC_URL=\nTEST_ACCOUNTS_SECRET=s\n');
  assert.strictEqual(files['devops/data/android/google-services.json'], undefined);
  assert.deepStrictEqual(done.length, 3);
  assert.strictEqual(fingerprint, 'AA:BB');
});

test('pull: same files are left, new ones created, a different signing key or Keycloak secret refused', () => {
  const root = tree({
    'backend/.env': 'ADMIN_EMAIL=a@x.com\n',
    'devops/.env': 'GATEWAY_PUBLIC_URL=https://me.ts.net:8443\nKEYCLOAK_USERS_SECRET=mine\n',
    'devops/data/android/release.keystore': Buffer.from([0x30, 0x82, 9]),
  });
  const bundle = bundleOf({
    'backend/.env': 'ADMIN_EMAIL=a@x.com\n',
    'devops/.env': 'GATEWAY_PUBLIC_URL=\nKEYCLOAK_USERS_SECRET=theirs\n',
    'devops/data/android/release.keystore': KS,
    'devops/data/android/keystore.properties': PROPS,
    'devops/data/android/google-services.json': '{}', // an older bundle's, no longer shared
  });
  const by = (plan) => Object.fromEntries(plan.map((p) => [p.path, p.action]));
  assert.deepStrictEqual(by(planPull(bundle, { root })), {
    'backend/.env': 'same',
    'devops/.env': 'refuse',
    'devops/data/android/release.keystore': 'refuse',
    'devops/data/android/keystore.properties': 'create',
  });
  const forced = by(planPull(bundle, { root, force: true }));
  assert.strictEqual(forced['devops/.env'], 'write');
  const sameSecret = planPull(bundleOf({ 'devops/.env': 'GATEWAY_PUBLIC_URL=\nKEYCLOAK_USERS_SECRET=mine\n' }), { root });
  assert.deepStrictEqual(by(sameSecret), { 'devops/.env': 'same' }); // its per-PC URL is kept
  assert.strictEqual(forced['devops/data/android/release.keystore'], 'write');
});

test('pull onto a PC without the files creates them all, no refusals', () => {
  const root = tree({});
  const bundle = bundleOf({ 'backend/.env': 'ADMIN_EMAIL=a@x.com\n', 'devops/data/android/release.keystore': KS });
  assert.deepStrictEqual(planPull(bundle, { root }).map((p) => p.action), ['create', 'create']);
});

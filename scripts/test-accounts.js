// Test accounts, for checking the backend by hand and for load tests. Their emails end in .test
// (tester-<n>@personal-copilot.test) and Users marks them in its table (is_test). Gateway and
// the app refuse a .test email, so this script makes them straight on Users (http://users:8001), from
// the stack's `test-accounts` compose service (devops/test-accounts/), a throwaway container on the
// stack's own network: Users keeps no published port, and a network change in compose reaches this
// script too. Plain Node on the PC (Linux or Windows) plus Docker; the stack must be up.
//
// No password is stored anywhere: each is HMAC-SHA256(TEST_ACCOUNTS_SECRET, email), worked out again
// whenever it's needed. TEST_ACCOUNTS_SECRET is in devops/.env (shared by scripts/secrets.js).
// Changing it locks out the testers made with the old one: delete them first.
//
//   node scripts/test-accounts.js create [N]         tester-1..N (default 1); ones that exist are kept
//   node scripts/test-accounts.js list               every test account (email, created), from the database
//   node scripts/test-accounts.js password <who>     its password; who = a number (3) or the .test email
//   node scripts/test-accounts.js token <who>        a fresh access token, for: curl -H "Authorization: Bearer …"
//   node scripts/test-accounts.js delete <who|all>   deletes the account(s) through Users
//
// Tests: node --test scripts/test-accounts.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DOMAIN = 'personal-copilot.test';
const COMPOSE = ['compose', '-f', path.join(ROOT, 'devops/docker-compose.yml')];
const USERS = 'http://users:8001';
const MAX_CREATE = 1000;

class UsageError extends Error {}

// ---- pure parts (tested) ----

function passwordFor(secret, email) {
  return crypto.createHmac('sha256', secret).update(email.toLowerCase()).digest('base64url').slice(0, 24);
}

// A number is tester-<n>; anything else must be a .test email — never a real account.
function emailOf(who) {
  if (/^[1-9]\d*$/.test(who ?? '')) return `tester-${who}@${DOMAIN}`;
  const email = (who ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.test$/.test(email)) {
    throw new UsageError(`"${who}" is not a test account: give a number or an email ending in .test`);
  }
  return email;
}

function createCount(arg) {
  if (arg === undefined) return 1;
  const n = Number(arg);
  if (!Number.isInteger(n) || n < 1 || n > MAX_CREATE) {
    throw new UsageError(`create takes a count from 1 to ${MAX_CREATE}`);
  }
  return n;
}

// A KEY=value line's value; '' when the file doesn't set it.
function envValue(envText, name) {
  const line = envText.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim() : '';
}

function checkSecret(secret) {
  if (secret.length < 32) {
    throw new UsageError(
      'TEST_ACCOUNTS_SECRET (devops/.env) is missing or under 32 characters: set one, e.g. openssl rand -base64 48',
    );
  }
  return secret;
}

// From the environment, else devops/.env (as devops/android/apk.js does).
function setting(name) {
  if (process.env[name]) return process.env[name];
  const file = path.join(ROOT, 'devops/.env');
  return fs.existsSync(file) ? envValue(fs.readFileSync(file, 'utf8'), name) : '';
}

// ---- inside the container: the calls to Users ----

async function runJobs(jobs) {
  const call = (method, route, body) =>
    fetch(`${USERS}${route}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const results = [];
  for (const { op, email, password } of jobs) {
    let res;
    if (op === 'create') res = await call('POST', '/auth/register', { email, password });
    else if (op === 'token') res = await call('POST', '/auth/login', { email, password });
    else res = await call('DELETE', '/auth/account', { email, currentPassword: password });
    const text = await res.text();
    results.push({
      email,
      status: res.status,
      token: op === 'token' && res.ok ? JSON.parse(text).access_token : undefined,
      error: res.ok ? undefined : text,
    });
  }
  return results;
}

// ---- on the PC ----

function docker(args, input) {
  const r = spawnSync('docker', args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new UsageError(`docker: ${r.error.message}`);
  if (r.status !== 0) throw new UsageError(`docker ${args[0]} failed:\n${r.stderr.trim()}`);
  return r.stdout;
}

// One container for the whole batch; the jobs (with their passwords) go in on stdin.
function onUsers(jobs) {
  return JSON.parse(docker([...COMPOSE, 'run', '--rm', '-T', '--quiet-pull', 'test-accounts'], JSON.stringify(jobs)));
}

// Emails are in Keycloak only, so this reads its table; everything else goes through Users.
function testAccounts() {
  const sql = "SELECT email, to_char(to_timestamp(created_timestamp / 1000), 'YYYY-MM-DD HH24:MI') FROM keycloak.user_entity WHERE email LIKE '%.test' ORDER BY created_timestamp, email";
  return docker([...COMPOSE, 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'personal_copilot', '-tA', '-F', '\t', '-c', sql])
    .split('\n').filter(Boolean).map((l) => { const [email, created] = l.split('\t'); return { email, created }; });
}

function main(argv) {
  const [cmd, arg] = argv;
  const secret = () => checkSecret(setting('TEST_ACCOUNTS_SECRET'));
  const jobsFor = (op, emails) => { const s = secret(); return emails.map((email) => ({ op, email, password: passwordFor(s, email) })); };
  const fail = (r) => `${r.email}: ${r.status} ${r.error ?? ''}`.trim();

  if (cmd === 'create') {
    const n = createCount(arg);
    const results = onUsers(jobsFor('create', Array.from({ length: n }, (_, i) => emailOf(String(i + 1)))));
    const made = results.filter((r) => r.status === 201).length;
    const kept = results.filter((r) => r.status === 409).length;
    const bad = results.filter((r) => r.status !== 201 && r.status !== 409);
    console.log(`${made} made, ${kept} already there (tester-1..${n}@${DOMAIN})`);
    if (bad.length) throw new UsageError(bad.map(fail).join('\n'));
  } else if (cmd === 'list') {
    const rows = testAccounts();
    for (const r of rows) console.log(`${r.email}\t${r.created}`);
    console.log(`${rows.length} test account${rows.length === 1 ? '' : 's'}`);
  } else if (cmd === 'password') {
    const email = emailOf(arg);
    console.log(passwordFor(secret(), email));
  } else if (cmd === 'token') {
    const [r] = onUsers(jobsFor('token', [emailOf(arg)]));
    if (!r.token) throw new UsageError(fail(r));
    console.log(r.token);
  } else if (cmd === 'delete') {
    if (!arg) throw new UsageError('delete takes a number, a .test email or all');
    const emails = arg === 'all' ? testAccounts().map((r) => r.email) : [emailOf(arg)];
    const results = emails.length ? onUsers(jobsFor('delete', emails)) : [];
    const bad = results.filter((r) => r.status !== 204);
    console.log(`${results.length - bad.length} deleted`);
    if (bad.length) throw new UsageError(`not deleted (401: made with another TEST_ACCOUNTS_SECRET):\n${bad.map(fail).join('\n')}`);
  } else {
    throw new UsageError('usage: node scripts/test-accounts.js create [N] | list | password <who> | token <who> | delete <who|all>');
  }
}

if (require.main === module) {
  if (process.argv[2] === '--inside') {
    let input = '';
    process.stdin.on('data', (d) => (input += d)).on('end', async () => {
      process.stdout.write(JSON.stringify(await runJobs(JSON.parse(input))));
    });
  } else {
    try {
      main(process.argv.slice(2));
    } catch (err) {
      if (!(err instanceof UsageError)) throw err;
      console.error(err.message);
      process.exit(1);
    }
  }
}

module.exports = { passwordFor, emailOf, createCount, envValue, checkSecret, UsageError };

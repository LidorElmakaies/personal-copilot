// Who is an admin. Nobody is made one automatically: register in the app like anyone, then run this on the PC. The
// role is set by a command inside the stack's `users` container, not by a route, so no phone or website can reach it.
// Plain Node plus Docker; the stack must be up.
//
//   node scripts/admin.js list             every admin's email
//   node scripts/admin.js add <email>      makes an existing account an admin
//   node scripts/admin.js remove <email>   makes it a user again; the account and its data stay
//
// The app has the new role after logging out and in, or by itself within 15 minutes (the access token's life).
//
// Tests: node --test scripts/admin.test.js
'use strict';
const path = require('path');
const { spawnSync } = require('child_process');

const COMPOSE = ['compose', '-f', path.resolve(__dirname, '../devops/docker-compose.yml')];
const ROLES = { add: 'admin', remove: 'user' };
const USAGE = 'usage: node scripts/admin.js list | add <email> | remove <email>';

class UsageError extends Error {}

function parse([command, email, ...rest]) {
  if (command === 'list' && email === undefined) return { command };
  if (!Object.hasOwn(ROLES, command ?? '') || !email || rest.length) throw new UsageError(USAGE);
  const clean = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new UsageError(`"${email}" is not an email`);
  return { command, email: clean, role: ROLES[command] };
}

function docker(args, input) {
  const r = spawnSync('docker', [...COMPOSE, 'exec', '-T', ...args], { input, encoding: 'utf8' });
  if (r.error) throw new UsageError(`docker: ${r.error.message}`);
  if (r.status !== 0) throw new UsageError(`failed:\n${(r.stderr + r.stdout).trim()}`);
  return r.stdout.split(/\r?\n/).filter(Boolean);
}

// Emails are in Keycloak only, so this reads its tables. psql quotes :'email' itself.
function query(sql, email = '') {
  return docker(['postgres', 'psql', '-U', 'postgres', '-d', 'personal_copilot', '-qtA', '-v', 'ON_ERROR_STOP=1', '-v', `email=${email}`], sql);
}

function main(argv) {
  const { command, email, role } = parse(argv);
  if (command === 'list') {
    const admins = query(`SELECT u.email FROM keycloak.user_entity u JOIN keycloak.user_attribute a ON a.user_id = u.id
      WHERE a.name = 'role' AND a.value = 'admin' ORDER BY u.created_timestamp;`);
    for (const admin of admins) console.log(admin);
    console.log(`${admins.length} admin${admins.length === 1 ? '' : 's'}`);
    return;
  }
  const [id] = query("SELECT id FROM keycloak.user_entity WHERE email = :'email';", email);
  if (!id) throw new UsageError(`no account has the email ${email}: register it in the app first`);
  docker(['users', '/service', 'set-role', id, role]);
  console.log(`${email} is now ${role === 'admin' ? 'an admin' : 'a user'}: log out and in to the app to see it now`);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    if (!(err instanceof UsageError)) throw err;
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { parse, UsageError };

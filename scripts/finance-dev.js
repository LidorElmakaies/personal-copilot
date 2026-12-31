// Example months for a test account, to try the Finance tab with. Only for test accounts (an email ending in .test, and
// marked is_test by `users`): a real account's data is never touched. Plain Node plus Docker; the stack must be up.
//
//   node scripts/finance-dev.js reset <who>             deletes all of its cards, categories and entries
//   node scripts/finance-dev.js seed <who> [YYYY-MM]    reset, then fills a month (default: this one, up to today)
//
// who = a number (tester-<n>) or a .test email. Make the account first: node scripts/test-accounts.js create.
// The month is the app's own example, frontend/src/features/finance/mocks/: its entries' days, in the month asked for.
//
// Tests: node --test scripts/finance-dev.test.js
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');
const { emailOf, UsageError } = require('./test-accounts');

const ROOT = path.resolve(__dirname, '..');
const COMPOSE = ['compose', '-f', path.join(ROOT, 'devops/docker-compose.yml')];
const MOCKS = path.join(ROOT, 'frontend/src/features/finance/mocks');
const USAGE = 'usage: node scripts/finance-dev.js reset <who> | seed <who> [YYYY-MM]';

const israelDay = (at) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(at);

function parse([command, who, month, ...rest], today) {
  if (!['reset', 'seed'].includes(command) || !who || rest.length || (command === 'reset' && month)) throw new UsageError(USAGE);
  const email = emailOf(who);
  if (command === 'reset') return { command, email };
  const wanted = month ?? today.slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(wanted)) throw new UsageError(`"${month}" is not a month like 2027-01`);
  if (wanted > today.slice(0, 7)) throw new UsageError(`${wanted} hasn't started`);
  return { command, email, month: wanted };
}

// The example's rows in `month`: a day the month doesn't have, or after today, is left out.
function exampleMonth({ CATEGORIES, ENTRIES }, month, today) {
  const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const entries = ENTRIES.map((e) => ({ ...e, occurredOn: `${month}-${e.occurredOn.slice(8)}` }))
    .filter((e) => Number(e.occurredOn.slice(8)) <= days && e.occurredOn <= today)
    .map((e) => ({
      client_id: `example-${month}-${e.id}`,
      occurred_on: e.occurredOn,
      amount_agorot: e.amountAgorot,
      direction: e.direction,
      category: CATEGORIES.find((c) => c.id === e.categoryId).name,
      paid_with: e.paidWith,
      card_last4: e.cardLast4,
      description: e.description,
    }));
  return {
    categories: CATEGORIES.map((c) => ({ name: c.name, icon: c.icon, kind: c.kind, sort_order: c.sortOrder })),
    cards: [...new Set(entries.map((e) => e.card_last4).filter(Boolean))].map((card_last4) => ({ card_last4 })),
    entries,
  };
}

// One transaction. The account is found by its email and is_test; without one, nothing runs (`\gset` stops).
const FIND = `BEGIN;
SELECT u.id AS "user" FROM keycloak.user_entity k JOIN users.users u ON u.id::text = k.id
WHERE k.email = :'email' AND u.is_test \\gset
`;
const RESET = `DELETE FROM finance.entries WHERE user_id = :'user';
DELETE FROM finance.categories WHERE user_id = :'user';
DELETE FROM finance.cards WHERE user_id = :'user';
`;
const SEED = `INSERT INTO finance.cards (user_id, card_last4, issuer, billing_day)
SELECT :'user', card_last4, 'MAX', 10 FROM jsonb_to_recordset(:'data'::jsonb->'cards') AS c (card_last4 text);
INSERT INTO finance.categories (user_id, name, icon, kind, sort_order)
SELECT :'user', name, icon, kind, sort_order
FROM jsonb_to_recordset(:'data'::jsonb->'categories') AS c (name text, icon text, kind text, sort_order int);
INSERT INTO finance.entries
  (user_id, client_id, category_id, occurred_on, amount_agorot, direction, paid_with, card_last4, description, source, created_at)
SELECT :'user', e.client_id, c.id, e.occurred_on, e.amount_agorot, e.direction, e.paid_with, e.card_last4, e.description,
  'manual', e.occurred_on + interval '12 hours' + e.client_id_order * interval '1 second'
FROM (
  SELECT *, row_number() OVER (ORDER BY client_id) AS client_id_order
  FROM jsonb_to_recordset(:'data'::jsonb->'entries') AS x (client_id text, category text, occurred_on date,
    amount_agorot int, direction text, paid_with text, card_last4 text, description text)
) AS e
JOIN finance.categories c ON c.user_id = :'user' AND c.name = e.category;
`;

const sqlFor = (command) => `${FIND}${RESET}${command === 'seed' ? SEED : ''}COMMIT;\n`;

function run(email, sql, data) {
  // psql quotes :'email' and :'data' itself.
  const variables = Object.entries({ ON_ERROR_STOP: 1, email, data: JSON.stringify(data ?? {}) }).flatMap(([k, v]) => ['-v', `${k}=${v}`]);
  const r = spawnSync('docker', [...COMPOSE, 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'personal_copilot', '-q', ...variables],
    { input: sql, encoding: 'utf8' });
  if (r.error) throw new UsageError(`docker: ${r.error.message}`);
  const problem = `${r.stderr}${r.stdout}`.trim();
  if (/no rows returned for \\gset/.test(problem)) {
    throw new UsageError(`no test account ${email}: node scripts/test-accounts.js create`);
  }
  if (r.status !== 0) throw new UsageError(`failed, nothing was changed:\n${problem}`);
}

async function example() {
  const read = (file) => import(pathToFileURL(path.join(MOCKS, file)).href);
  return { ...(await read('categories.js')), ...(await read('entries.js')) };
}

async function main(argv) {
  const today = israelDay(new Date());
  const { command, email, month } = parse(argv, today);
  const data = command === 'seed' ? exampleMonth(await example(), month, today) : undefined;
  run(email, sqlFor(command), data);
  console.log(data ? `${email}: ${data.entries.length} entries in ${month}, ${data.categories.length} categories, ${data.cards.length} card` : `${email}: empty`);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    if (!(err instanceof UsageError)) throw err;
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { parse, exampleMonth, example, sqlFor, israelDay, UsageError };

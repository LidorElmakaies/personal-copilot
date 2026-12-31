'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parse, exampleMonth, example, sqlFor, israelDay, UsageError } = require('./finance-dev');

const TODAY = '2027-02-10';

test('takes a test account and a month that has started', () => {
  assert.deepEqual(parse(['reset', '2'], TODAY), { command: 'reset', email: 'tester-2@personal-copilot.test' });
  assert.deepEqual(parse(['seed', 'A@b.test'], TODAY), { command: 'seed', email: 'a@b.test', month: '2027-02' });
  assert.equal(parse(['seed', '1', '2026-10'], TODAY).month, '2026-10');
  for (const args of [[], ['seed'], ['wipe', '1'], ['reset', '1', '2026-10'], ['seed', '1', '2026-10', 'x'],
    ['seed', 'me@example.com'], ['reset', 'me@example.com'], ['seed', '1', '2026-13'], ['seed', '1', '2027-03']]) {
    assert.throws(() => parse(args, TODAY), UsageError, args.join(' '));
  }
});

test('finds only an account marked as a test, before it deletes', () => {
  for (const command of ['reset', 'seed']) {
    const sql = sqlFor(command);
    assert.match(sql, /AND u\.is_test/);
    assert.ok(sql.indexOf('is_test') < sql.indexOf('DELETE'));
    for (const statement of sql.match(/DELETE[^;]*;/g)) assert.match(statement, /WHERE user_id = :'user';$/);
  }
});

test('the month: the app’s example, by the server’s rules', async () => {
  const mocks = await example();
  const full = exampleMonth(mocks, '2026-10', TODAY);
  assert.equal(full.entries.length, mocks.ENTRIES.length);
  assert.equal(new Set(full.entries.map((e) => e.client_id)).size, full.entries.length);
  assert.equal(full.cards.length, 1);
  for (const e of full.entries) {
    assert.match(e.description, /^[A-Za-zא-ת0-9-]+( [A-Za-zא-ת0-9-]+)*$/);
    assert.ok(full.categories.some((c) => c.name === e.category));
  }
  const started = exampleMonth(mocks, '2027-02', TODAY).entries;
  assert.ok(started.length > 0 && started.every((e) => e.occurred_on <= TODAY && e.occurred_on.startsWith('2027-02-')));
});

test('today is Israel’s', () => {
  assert.equal(israelDay(new Date('2026-12-31T22:30:00Z')), '2027-01-01');
});

import http from 'http';
import * as real from './financeApi';
import { createFakeFinanceApi } from './financeApi.fake';

// What both the fake and the server must do, so the fake can't drift from it (Phase B). The fake always runs; the
// server when it's told where and as whom — a test account, emptied first. From the repo root, the stack up:
//   node scripts/finance-dev.js reset 1
//   FINANCE_CONTRACT_TOKEN=$(node scripts/test-accounts.js token 1) EXPO_PUBLIC_GATEWAY_ORIGIN=http://127.0.0.1:8000 \
//     npx --prefix frontend jest --rootDir frontend financeApi.contract
const token = process.env.FINANCE_CONTRACT_TOKEN;
const APIS = [['the fake', () => createFakeFinanceApi({ delayMs: 0 })]];
if (token) APIS.push(['the server', () => real]);

// React Native's test setup has no network: a real one, over Node.
const overNode = (url, { method = 'GET', headers, body } = {}) =>
  new Promise((resolve, reject) => {
    const request = http.request(url, { method, headers }, (answer) => {
      const parts = [];
      answer.on('data', (part) => parts.push(part));
      answer.on('end', () => {
        const text = Buffer.concat(parts).toString();
        resolve(new Response(text || null, { status: answer.statusCode }));
      });
    });
    request.on('error', (error) => reject(new TypeError(error.message)));
    request.end(body);
  });
if (token) global.fetch = overNode;

const MONTH = '2026-08'; // nothing in it on either
const status = (promise) =>
  promise.then(
    () => 'fine',
    (error) => error.status,
  );

describe.each(APIS)('%s', (_, create) => {
  const api = create();
  const run = Date.now().toString(36);
  let category;
  const entry = (part = {}) => ({
    clientId: `${run}-a`,
    occurredOn: `${MONTH}-05`,
    amountAgorot: 4590,
    direction: 'expense',
    categoryId: category.id,
    paidWith: 'cash',
    cardLast4: null,
    description: 'חלב 2',
    ...part,
  });

  it('categories: added, renamed, archived, restored', async () => {
    const before = await api.listCategories(token, 'en');
    expect(before.length).toBeGreaterThan(5);
    category = await api.createCategory(
      token,
      { name: ' Pets ', icon: 'paw-outline' },
      'en',
    );
    expect(category).toEqual({
      id: expect.any(String),
      name: 'Pets',
      icon: 'paw-outline',
      kind: 'expense',
      sortOrder: before.at(-1).sortOrder + 1,
      archivedAt: null,
    });
    const add = (name, icon = 'x') =>
      status(api.createCategory(token, { name, icon }));
    expect(await add('pETS')).toBe(409);
    expect(await add('R2D2')).toBe(400);
    expect(await add('a'.repeat(31))).toBe(400);
    expect(await add('Toys', '')).toBe(400);
    const edit = (changes) => api.updateCategory(token, category.id, changes);
    const archived = await edit({ archived: true });
    expect(archived.archivedAt).toEqual(expect.any(String));
    expect(await status(api.createEntry(token, entry()))).toBe(400);
    expect(await edit({ archived: false, name: 'My pets' })).toEqual({
      ...category,
      name: 'My pets',
    });
    expect(await status(api.updateCategory(token, 'x', {}))).toBe(404);
    expect((await api.listCategories(token)).at(-1).name).toBe('My pets');
  });

  it('cards: added, the billing day, by last use, removed', async () => {
    const card = await api.createCard(token, { cardLast4: '0001' });
    expect(card).toEqual({
      id: expect.any(String),
      cardLast4: '0001',
      issuer: null,
      billingDay: 10,
      createdAt: expect.any(String),
    });
    await api.createCard(token, { cardLast4: '0002' });
    expect(await status(api.createCard(token, { cardLast4: '0001' }))).toBe(
      409,
    );
    expect(await status(api.createCard(token, { cardLast4: '12' }))).toBe(400);
    expect(await api.updateCard(token, card.id, { billingDay: 31 })).toEqual({
      ...card,
      billingDay: 31,
    });
    expect(
      await status(api.updateCard(token, card.id, { billingDay: 32 })),
    ).toBe(400);
    const byCard = entry({ paidWith: 'card', cardLast4: '0002' });
    const used = await api.createEntry(token, {
      ...byCard,
      clientId: `${run}-card`,
    });
    expect((await api.listCards(token))[0].cardLast4).toBe('0002');
    await api.deleteCard(token, card.id);
    expect(await status(api.deleteCard(token, card.id))).toBe(404);
    expect(
      await status(api.createEntry(token, { ...byCard, cardLast4: '0001' })),
    ).toBe(400);
    await api.deleteEntry(token, used.id);
  });

  it('entries: added once, listed, edited, deleted', async () => {
    const first = await api.createEntry(token, entry());
    expect(first).toEqual({
      ...entry(),
      id: expect.any(String),
      merchant: null,
      source: 'manual',
      attachmentIds: [],
      statementLine: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(await api.createEntry(token, entry({ amountAgorot: 1 }))).toEqual(
      first,
    );
    const later = await api.createEntry(
      token,
      entry({
        clientId: `${run}-b`,
        occurredOn: `${MONTH}-31`,
        description: '',
      }),
    );
    expect(await api.listEntries(token, MONTH)).toEqual([later, first]);

    const edited = await api.updateEntry(token, first.id, {
      amountAgorot: 100,
      description: ' Bread ',
    });
    expect(edited).toEqual({
      ...first,
      amountAgorot: 100,
      description: 'Bread',
      updatedAt: expect.any(String),
    });
    await api.deleteEntry(token, first.id);
    expect(await status(api.deleteEntry(token, first.id))).toBe(404);
    expect(await status(api.updateEntry(token, first.id, {}))).toBe(404);
    expect(await api.listEntries(token, MONTH)).toEqual([later]);
    await api.deleteEntry(token, later.id);
  });

  it.each([
    ['nothing', { amountAgorot: 0 }],
    ['half an agora', { amountAgorot: 1.5 }],
    ['too much', { amountAgorot: 2 ** 31 }],
    ['a day to come', { occurredOn: '2999-01-01' }],
    ['a way to pay it doesn’t know', { paidWith: 'cheque' }],
    ['a direction it doesn’t know', { direction: 'loan' }],
    ['a card without digits', { paidWith: 'card' }],
    ['cash with digits', { cardLast4: '0002' }],
    ['a category that isn’t yours', { categoryId: 'x' }],
    ['a sign in what for', { description: 'a+b' }],
    ['a long what for', { description: 'a'.repeat(101) }],
    ['no client id', { clientId: '' }],
  ])('an entry refused: %s', async (_name, part) => {
    const refused = entry({ clientId: `${run}-no`, ...part });
    expect(await status(api.createEntry(token, refused))).toBe(400);
  });

  it('a month that isn’t one', async () => {
    expect(await status(api.listEntries(token, '2026-13'))).toBe(400);
  });
});

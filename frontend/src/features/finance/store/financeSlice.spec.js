import { configureStore } from '@reduxjs/toolkit';
import api from '../services/api';
import financeReducer, {
  addCard,
  createCategory,
  createEntry,
  fetchMonth,
  loadFinance,
  refreshFinance,
  selectCards,
  selectCategories,
  selectMonthData,
  selectShownMonth,
  selectShownStatus,
  selectShownTotals,
  showMonth,
} from './financeSlice';

// The thunks over a small real store and the fake API (no delay): loading, the months, the errors.
jest.mock('../services/api', () => {
  const { createFakeFinanceApi } = jest.requireActual(
    '../services/financeApi.fake',
  );
  return { __esModule: true, default: createFakeFinanceApi({ delayMs: 0 }) };
});

// The month asked again after a create isn't awaited by it.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const bread = (clientId) => ({
  clientId,
  occurredOn: '2026-10-27',
  amountAgorot: 5000,
  direction: 'expense',
  categoryId: 'cat-other',
  paidWith: 'cash',
  cardLast4: null,
  description: 'Bread',
});

const makeStore = () =>
  configureStore({ reducer: { finance: financeReducer } });

describe('finance slice', () => {
  let store;
  beforeEach(() => {
    api.setMode('normal');
    store = makeStore();
  });

  it('starts on the canvas’s month with nothing loaded', () => {
    expect(selectShownMonth(store.getState())).toBe('2026-10');
    expect(selectShownStatus(store.getState())).toEqual({
      state: 'loading',
      error: null,
    });
    expect(selectCategories(store.getState())).toEqual([]);
  });

  it('loads the month and the categories, and is ready', async () => {
    const loading = store.dispatch(loadFinance());
    expect(selectMonthData(store.getState(), '2026-10').status).toBe('loading');
    await loading;
    const s = store.getState();
    expect(selectShownStatus(s).state).toBe('ready');
    expect(selectCategories(s)[0].name).toBe('Housing');
    const october = selectMonthData(s, '2026-10');
    expect(october.entries.length).toBeGreaterThan(30);
    expect(october.summary.spentAgorot).toBe(784000);
    expect(selectShownTotals(s)[0]).toEqual({
      id: 'cat-housing',
      name: 'Housing',
      amountAgorot: 320000,
    });
  });

  it('switching months loads that one; an empty month is ready with no entries', async () => {
    await store.dispatch(loadFinance());
    await store.dispatch(showMonth('2026-09'));
    const s = store.getState();
    expect(selectShownMonth(s)).toBe('2026-09');
    expect(selectMonthData(s, '2026-09').entries).toEqual([]);
    expect(selectShownTotals(s)).toEqual([]);
    expect(selectShownStatus(s).state).toBe('ready');
  });

  it('going back to a month keeps it on screen while it loads again', async () => {
    await store.dispatch(loadFinance());
    await store.dispatch(showMonth('2026-09'));
    const back = store.dispatch(showMonth('2026-10'));
    const october = selectMonthData(store.getState(), '2026-10');
    expect(october.status).toBe('loading');
    expect(october.entries.length).toBeGreaterThan(30);
    expect(selectShownStatus(store.getState()).state).toBe('ready');
    await back;
  });

  it('asks once for a month already loading', async () => {
    const list = jest.spyOn(api, 'listEntries');
    await Promise.all([
      store.dispatch(fetchMonth({ month: '2026-10' })),
      store.dispatch(fetchMonth({ month: '2026-10' })),
    ]);
    expect(list).toHaveBeenCalledTimes(1);
    list.mockRestore();
  });

  it('a pull to refresh is marked while it runs, and picks up what changed', async () => {
    await store.dispatch(loadFinance());
    await api.createEntry(null, {
      clientId: 'c-1',
      occurredOn: '2026-10-26',
      amountAgorot: 1000,
      direction: 'expense',
      categoryId: 'cat-other',
      paidWith: 'cash',
      cardLast4: null,
      description: 'Tip',
    });
    const refreshing = store.dispatch(refreshFinance());
    expect(selectMonthData(store.getState(), '2026-10').refreshing).toBe(true);
    await refreshing;
    const october = selectMonthData(store.getState(), '2026-10');
    expect(october.refreshing).toBe(false);
    expect(october.summary.spentAgorot).toBe(785000);
  });

  it('"offline": failed, unreachable; Retry once it’s back loads it', async () => {
    api.setMode('offline');
    await store.dispatch(loadFinance());
    expect(selectShownStatus(store.getState())).toEqual({
      state: 'failed',
      error: { message: 'Network request failed', unreachable: true },
    });
    api.setMode('normal');
    await store.dispatch(loadFinance());
    expect(selectShownStatus(store.getState()).state).toBe('ready');
  });

  it('"fails": failed, not unreachable', async () => {
    api.setMode('fails');
    await store.dispatch(loadFinance());
    expect(selectShownStatus(store.getState())).toEqual({
      state: 'failed',
      error: { message: 'Internal server error', unreachable: false },
    });
  });

  it('a failed refresh keeps the month on screen, with its error', async () => {
    await store.dispatch(loadFinance());
    api.setMode('offline');
    await store.dispatch(refreshFinance());
    const october = selectMonthData(store.getState(), '2026-10');
    expect(october.entries.length).toBeGreaterThan(30);
    expect(october.error.unreachable).toBe(true);
    expect(selectShownStatus(store.getState()).state).toBe('ready');
  });

  it('a new category is saved through the API and joins the categories; a taken name is a 409', async () => {
    await store.dispatch(loadFinance());
    const pets = await store
      .dispatch(createCategory({ name: 'Pets', icon: 'paw-outline' }))
      .unwrap();
    expect(pets).toMatchObject({
      name: 'Pets',
      icon: 'paw-outline',
      kind: 'expense',
      archivedAt: null,
    });
    expect(selectCategories(store.getState()).at(-1)).toEqual(pets);
    await expect(
      store
        .dispatch(createCategory({ name: 'pets', icon: 'paw-outline' }))
        .unwrap(),
    ).rejects.toMatchObject({ status: 409, unreachable: false });
    expect(
      selectCategories(store.getState()).filter((c) => c.name === 'Pets'),
    ).toHaveLength(1);
  });

  it('Save: the entry is in its month at once, then the totals are the server’s', async () => {
    await store.dispatch(loadFinance());
    const october = () => selectMonthData(store.getState(), '2026-10');
    const spent = october().summary.spentAgorot;
    const entry = await store.dispatch(createEntry(bread('l22-a'))).unwrap();
    expect(entry).toMatchObject({ clientId: 'l22-a', description: 'Bread' });
    expect(october().entries.some((e) => e.id === entry.id)).toBe(true);
    await settle();
    expect(october().status).toBe('succeeded');
    expect(october().summary.spentAgorot).toBe(spent + 5000);
    expect(selectShownStatus(store.getState()).state).toBe('ready');
  });

  it('Save sent twice with one clientId makes one entry', async () => {
    await store.dispatch(loadFinance());
    await Promise.all([
      store.dispatch(createEntry(bread('l22-b'))),
      store.dispatch(createEntry(bread('l22-b'))),
    ]);
    await settle();
    const mine = selectMonthData(store.getState(), '2026-10').entries.filter(
      (e) => e.clientId === 'l22-b',
    );
    expect(mine).toHaveLength(1);
  });

  it('a Save that can’t reach the PC rejects, unreachable, and adds nothing', async () => {
    await store.dispatch(loadFinance());
    const before = selectMonthData(store.getState(), '2026-10').entries;
    api.setMode('offline');
    await expect(
      store.dispatch(createEntry(bread('l22-c'))).unwrap(),
    ).rejects.toEqual({ message: 'Network request failed', unreachable: true });
    expect(selectMonthData(store.getState(), '2026-10').entries).toBe(before);
  });

  it('loads your cards with the tab, the most recently used first, as chips', async () => {
    expect(selectCards(store.getState())).toEqual([]);
    await store.dispatch(loadFinance());
    expect(selectCards(store.getState()).slice(0, 2)).toEqual([
      { last4: '4821', issuer: 'MAX' },
      { last4: '5520', issuer: null },
    ]);
  });

  it('a Save by card asks for your cards again: that card comes first', async () => {
    await store.dispatch(loadFinance());
    await store.dispatch(
      createEntry({ ...bread('l23-a'), paidWith: 'card', cardLast4: '1177' }),
    );
    await settle();
    expect(selectCards(store.getState())[0].last4).toBe('1177');
  });

  it('"+ Another card" adds it to your cards; one you have rejects with 409', async () => {
    await store.dispatch(loadFinance());
    const card = await store.dispatch(addCard('3030')).unwrap();
    expect(card).toMatchObject({ cardLast4: '3030', billingDay: 10 });
    expect(selectCards(store.getState()).at(-1)).toEqual({
      last4: '3030',
      issuer: null,
    });
    await expect(
      store.dispatch(addCard('3030')).unwrap(),
    ).rejects.toMatchObject({ status: 409, unreachable: false });
  });

  it('a Save into a month not loaded only creates', async () => {
    await store.dispatch(loadFinance());
    await store.dispatch(
      createEntry({ ...bread('l22-d'), occurredOn: '2026-09-14' }),
    );
    expect(selectMonthData(store.getState(), '2026-09').status).toBe('idle');
  });
});

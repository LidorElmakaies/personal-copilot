import { configureStore } from '@reduxjs/toolkit';
import api from '../services/api';
import financeReducer, {
  categoryAdded,
  fetchMonth,
  loadFinance,
  refreshFinance,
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

  it('keeps a category added on the phone (until L2.5)', async () => {
    await store.dispatch(loadFinance());
    const pets = {
      id: 'cat-new-1',
      name: 'Pets',
      icon: 'paw-outline',
      kind: 'expense',
      sortOrder: 11,
      archivedAt: null,
    };
    store.dispatch(categoryAdded(pets));
    expect(selectCategories(store.getState()).at(-1)).toEqual(pets);
  });
});

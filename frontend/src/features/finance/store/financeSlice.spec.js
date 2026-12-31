import { configureStore } from '@reduxjs/toolkit';
import {
  CameraDeniedError,
  pickPhotos as pickFromDevice,
  shrinkPhoto,
} from '../../../shared/device/photoPickerService';
import {
  XLSX,
  pickDocument,
} from '../../../shared/device/documentPickerService';
import { dropPhoto, keepPhoto } from '../../../shared/device/photoStore';
import api from '../services/api';
import financeReducer, {
  accountChanged,
  addCard,
  answerCharge,
  changePhotos,
  createCategory,
  createEntry,
  deleteEntry,
  fetchCards,
  fetchMonth,
  fetchReview,
  fetchStatement,
  rejectCharge,
  reminderSettingsChanged,
  removeCard,
  retryStatement,
  selectCardList,
  selectReminderSettings,
  setBillingDay,
  updateCategory,
  selectIssuer,
  selectReview,
  selectStatement,
  selectWaitingStatement,
  loadFinance,
  loadPhotoImages,
  pickPhotos,
  pickStatementFile,
  refreshFinance,
  retryEntry,
  retryPhoto,
  selectCards,
  selectCategories,
  selectEntry,
  selectEntryPhotos,
  selectFirstRefusedId,
  selectMonthData,
  selectReachable,
  selectRefusedCount,
  selectShownMonth,
  selectShownStatus,
  selectShownTotals,
  selectWaitingCount,
  sendOutbox,
  sendPhotos,
  showMonth,
  updateEntry,
  uploadStatement,
} from './financeSlice';
import { setToday } from '../utils/today';

setToday('2026-10-27'); // the example data's day

// The thunks over a small real store and the fake API (no delay): loading, the months, the errors.
jest.mock('../services/api', () => {
  const { createFakeFinanceApi } = jest.requireActual(
    '../services/financeApi.fake',
  );
  return { __esModule: true, default: createFakeFinanceApi({ delayMs: 0 }) };
});

jest.mock('../../../shared/device/photoPickerService', () => ({
  ...jest.requireActual('../../../shared/device/photoPickerService'),
  pickPhotos: jest.fn(),
  shrinkPhoto: jest.fn(),
}));

jest.mock('../../../shared/device/documentPickerService', () => ({
  ...jest.requireActual('../../../shared/device/documentPickerService'),
  pickDocument: jest.fn(),
}));

// Photos kept in the app's storage: under their own name.
jest.mock('../../../shared/device/photoStore', () => ({
  keepPhoto: jest.fn((uri, name) => Promise.resolve(`file:///kept/${name}`)),
  dropPhoto: jest.fn(() => Promise.resolve()),
}));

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

  it('a Save the server refuses rejects, not unreachable, and adds nothing', async () => {
    await store.dispatch(loadFinance());
    const before = selectMonthData(store.getState(), '2026-10').entries;
    api.setMode('fails');
    await expect(
      store.dispatch(createEntry(bread('l22-c'))).unwrap(),
    ).rejects.toEqual({ message: 'Internal server error', unreachable: false });
    expect(selectMonthData(store.getState(), '2026-10').entries).toBe(before);
    expect(store.getState().finance.outbox).toEqual([]);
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

  it('a billing day shows at once and is saved; one the server refuses goes back', async () => {
    await store.dispatch(loadFinance());
    const max = () =>
      selectCardList(store.getState()).find((c) => c.cardLast4 === '4821');
    const was = max().billingDay;
    const saving = store.dispatch(
      setBillingDay({ id: max().id, billingDay: was + 1, was }),
    );
    expect(max().billingDay).toBe(was + 1);
    await saving;
    await store.dispatch(fetchCards());
    expect(max().billingDay).toBe(was + 1);
    api.setMode('offline');
    const refused = store.dispatch(
      setBillingDay({ id: max().id, billingDay: was + 2, was: was + 1 }),
    );
    expect(max().billingDay).toBe(was + 2);
    await expect(refused.unwrap()).rejects.toMatchObject({ unreachable: true });
    expect(max().billingDay).toBe(was + 1);
    api.setMode('normal');
    await store.dispatch(
      setBillingDay({ id: max().id, billingDay: was, was: was + 1 }),
    );
  });

  it('Remove card takes it off your cards, on the server too', async () => {
    await store.dispatch(loadFinance());
    const card = await store.dispatch(addCard('3131')).unwrap();
    api.setMode('fails');
    await expect(
      store.dispatch(removeCard(card.id)).unwrap(),
    ).rejects.toMatchObject({ unreachable: false });
    expect(selectCardList(store.getState()).some((c) => c.id === card.id)).toBe(
      true,
    );
    api.setMode('normal');
    await store.dispatch(removeCard(card.id)).unwrap();
    expect(selectCardList(store.getState()).some((c) => c.id === card.id)).toBe(
      false,
    );
    await store.dispatch(fetchCards());
    expect(selectCardList(store.getState()).some((c) => c.id === card.id)).toBe(
      false,
    );
  });

  it('a category renamed, archived and restored through the API; a taken name is a 409', async () => {
    await store.dispatch(loadFinance());
    const { id } = await store
      .dispatch(createCategory({ name: 'Plants', icon: 'flash-outline' }))
      .unwrap();
    const plants = () =>
      selectCategories(store.getState()).find((c) => c.id === id);
    await store
      .dispatch(
        updateCategory({
          id,
          changes: { name: 'Garden', icon: 'home-outline' },
        }),
      )
      .unwrap();
    expect(plants()).toMatchObject({ name: 'Garden', icon: 'home-outline' });
    await store
      .dispatch(updateCategory({ id, changes: { archived: true } }))
      .unwrap();
    expect(plants().archivedAt).toEqual(expect.any(String));
    await store.dispatch(
      createCategory({ name: 'Garden', icon: 'flash-outline' }),
    );
    await expect(
      store
        .dispatch(updateCategory({ id, changes: { archived: false } }))
        .unwrap(),
    ).rejects.toMatchObject({ status: 409 });
    expect(plants().archivedAt).toEqual(expect.any(String));
  });

  it('keeps a copy of your cards for the statement-day reminders, after every change', async () => {
    expect(store.getState().finance.reminderCards).toEqual([]);
    await store.dispatch(loadFinance());
    const copy = () => store.getState().finance.reminderCards;
    expect(copy()).toContainEqual({
      cardLast4: '4821',
      issuer: 'MAX',
      billingDay: 10,
    });
    const card = await store.dispatch(addCard('3232')).unwrap();
    expect(copy()).toContainEqual({
      cardLast4: '3232',
      issuer: null,
      billingDay: 10,
    });
    await store.dispatch(
      setBillingDay({ id: card.id, billingDay: 3, was: 10 }),
    );
    expect(copy()).toContainEqual({
      cardLast4: '3232',
      issuer: null,
      billingDay: 3,
    });
    await store.dispatch(removeCard(card.id));
    expect(copy().some((c) => c.cardLast4 === '3232')).toBe(false);
    expect(copy()).toHaveLength(selectCardList(store.getState()).length);
  });

  it('the reminders’ switch and time: one for all, changed on the phone', () => {
    expect(selectReminderSettings(store.getState())).toEqual({
      enabled: true,
      hour: 21,
      minute: 0,
    });
    store.dispatch(reminderSettingsChanged({ minute: 30 }));
    store.dispatch(reminderSettingsChanged({ enabled: false }));
    expect(selectReminderSettings(store.getState())).toEqual({
      enabled: false,
      hour: 21,
      minute: 30,
    });
  });

  it('a Save into a month not loaded only creates', async () => {
    await store.dispatch(loadFinance());
    await store.dispatch(
      createEntry({ ...bread('l22-d'), occurredOn: '2026-09-14' }),
    );
    expect(selectMonthData(store.getState(), '2026-09').status).toBe('idle');
  });

  // L3: each adds its own entry first, so the seed others rely on stays as it was.
  const added = async (clientId, own = {}) => {
    await store.dispatch(loadFinance());
    const entry = await store
      .dispatch(createEntry({ ...bread(clientId), ...own }))
      .unwrap();
    await settle();
    return entry;
  };
  const spent = () =>
    selectMonthData(store.getState(), '2026-10').summary.spentAgorot;
  const total = (categoryId) =>
    selectShownTotals(store.getState()).find((t) => t.id === categoryId)
      ?.amountAgorot ?? 0;

  it('an edit replaces the entry in place, then the bars follow the server', async () => {
    const entry = await added('l3-a');
    const before = total('cat-groceries');
    const index = selectMonthData(
      store.getState(),
      '2026-10',
    ).entries.findIndex((e) => e.id === entry.id);
    await store
      .dispatch(
        updateEntry({ id: entry.id, changes: { categoryId: 'cat-groceries' } }),
      )
      .unwrap();
    const entries = selectMonthData(store.getState(), '2026-10').entries;
    expect(entries[index]).toMatchObject({
      id: entry.id,
      categoryId: 'cat-groceries',
    });
    await settle();
    expect(total('cat-groceries')).toBe(before + 5000);
  });

  it('an edit that changes what a charge was matched by comes back unmatched', async () => {
    await store.dispatch(loadFinance());
    const matched = selectMonthData(store.getState(), '2026-10').entries.find(
      (e) => e.statementLine,
    );
    await store
      .dispatch(
        updateEntry({ id: matched.id, changes: { description: 'Renamed' } }),
      )
      .unwrap();
    expect(selectEntry(store.getState(), matched.id).statementLine).toEqual(
      matched.statementLine,
    );
    await store
      .dispatch(
        updateEntry({
          id: matched.id,
          changes: { amountAgorot: matched.amountAgorot + 100 },
        }),
      )
      .unwrap();
    expect(selectEntry(store.getState(), matched.id).statementLine).toBeNull();
  });

  it('an edit to a day in a month not loaded leaves this month, and its total drops', async () => {
    const entry = await added('l3-b');
    const before = spent();
    await store
      .dispatch(
        updateEntry({ id: entry.id, changes: { occurredOn: '2026-09-30' } }),
      )
      .unwrap();
    expect(selectEntry(store.getState(), entry.id)).toBeNull();
    await settle();
    expect(spent()).toBe(before - 5000);
  });

  it('a delete takes it out of its month at once, then the total drops', async () => {
    const entry = await added('l3-c');
    const before = spent();
    await expect(store.dispatch(deleteEntry(entry.id)).unwrap()).resolves.toBe(
      entry.id,
    );
    expect(selectEntry(store.getState(), entry.id)).toBeNull();
    await settle();
    expect(spent()).toBe(before - 5000);
  });

  it('an edit or delete the server refuses rejects, not unreachable, and changes nothing', async () => {
    const entry = await added('l3-d');
    api.setMode('fails');
    await expect(
      store
        .dispatch(updateEntry({ id: entry.id, changes: { amountAgorot: 1 } }))
        .unwrap(),
    ).rejects.toMatchObject({ unreachable: false });
    await expect(
      store.dispatch(deleteEntry(entry.id)).unwrap(),
    ).rejects.toMatchObject({ unreachable: false });
    expect(selectEntry(store.getState(), entry.id)).toMatchObject({
      amountAgorot: 5000,
    });
    expect(store.getState().finance.outbox).toEqual([]);
  });

  it('a delete of one already gone rejects, not unreachable (404)', async () => {
    const entry = await added('l3-e');
    await store.dispatch(deleteEntry(entry.id));
    await expect(
      store.dispatch(deleteEntry(entry.id)).unwrap(),
    ).rejects.toMatchObject({
      unreachable: false,
    });
  });

  // L4: the outbox. Each test starts online with its own entries, so the seed stays as it was.
  describe('the outbox', () => {
    const outbox = () => store.getState().finance.outbox;
    const october = () => selectMonthData(store.getState(), '2026-10');
    const onServer = async (clientId) =>
      (await api.listEntries(null, '2026-10')).filter(
        (e) => e.clientId === clientId,
      );
    const send = async () => {
      await store.dispatch(sendOutbox());
      await settle();
    };

    it('a Save that can’t reach the server waits there: shown at once, not sent, in the total', async () => {
      await store.dispatch(loadFinance());
      const before = october().summary.spentAgorot;
      api.setMode('offline');
      const entry = await store.dispatch(createEntry(bread('l4-a'))).unwrap();
      expect(entry).toMatchObject({ id: 'local-l4-a', notSent: true });
      expect(outbox()).toHaveLength(1);
      expect(
        october().entries.find((e) => e.clientId === 'l4-a'),
      ).toMatchObject({ notSent: true, description: 'Bread' });
      expect(october().summary.spentAgorot).toBe(before + 5000);
      expect(selectEntry(store.getState(), 'local-l4-a')).toMatchObject({
        amountAgorot: 5000,
      });
    });

    it('sent once the server answers: one entry on the server, the outbox empty', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      await store.dispatch(createEntry(bread('l4-b')));
      await send(); // still offline: it waits
      expect(outbox()).toHaveLength(1);
      api.setMode('normal');
      await send();
      await send();
      expect(outbox()).toEqual([]);
      expect(await onServer('l4-b')).toHaveLength(1);
      const shown = october().entries.filter((e) => e.clientId === 'l4-b');
      expect(shown).toHaveLength(1);
      expect(shown[0].notSent).toBeUndefined();
      // Opened before it was sent, it's still found by its clientId.
      expect(selectEntry(store.getState(), 'local-l4-b').id).toBe(shown[0].id);
    });

    it('never twice: two sends at once send it once', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      await store.dispatch(createEntry(bread('l4-c')));
      api.setMode('normal');
      await Promise.all([
        store.dispatch(sendOutbox()),
        store.dispatch(sendOutbox()),
      ]);
      await settle();
      expect(await onServer('l4-c')).toHaveLength(1);
      expect(outbox()).toEqual([]);
    });

    it('an edit of an unsent entry changes it before it goes; a delete drops it unsent', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      await store.dispatch(createEntry(bread('l4-d')));
      await store.dispatch(createEntry(bread('l4-e')));
      await store.dispatch(
        updateEntry({ id: 'local-l4-d', changes: { amountAgorot: 700 } }),
      );
      await store.dispatch(deleteEntry('local-l4-e'));
      expect(outbox()).toHaveLength(1);
      expect(selectEntry(store.getState(), 'local-l4-d')).toMatchObject({
        amountAgorot: 700,
        notSent: true,
      });
      expect(selectEntry(store.getState(), 'local-l4-e')).toBeNull();
      api.setMode('normal');
      await send();
      expect(await onServer('l4-d')).toMatchObject([{ amountAgorot: 700 }]);
      expect(await onServer('l4-e')).toEqual([]);
    });

    it('an edit and a delete of saved entries wait, show at once, then reach the server', async () => {
      const kept = await added('l4-f');
      const gone = await added('l4-g');
      const before = spent();
      api.setMode('offline');
      await store.dispatch(
        updateEntry({ id: kept.id, changes: { amountAgorot: 1000 } }),
      );
      await store.dispatch(deleteEntry(gone.id));
      expect(selectEntry(store.getState(), kept.id)).toMatchObject({
        amountAgorot: 1000,
        notSent: true,
      });
      expect(selectEntry(store.getState(), gone.id)).toBeNull();
      expect(october().entries.some((e) => e.id === gone.id)).toBe(false);
      expect(spent()).toBe(before - 4000 - 5000);
      api.setMode('normal');
      await send();
      expect(outbox()).toEqual([]);
      expect(await onServer('l4-f')).toMatchObject([{ amountAgorot: 1000 }]);
      expect(await onServer('l4-g')).toEqual([]);
      expect(spent()).toBe(before - 4000 - 5000);
    });

    it('once an entry waits, its next edit waits behind it even with the server back', async () => {
      const entry = await added('l4-h');
      api.setMode('offline');
      await store.dispatch(
        updateEntry({ id: entry.id, changes: { amountAgorot: 100 } }),
      );
      api.setMode('normal');
      await store.dispatch(
        updateEntry({ id: entry.id, changes: { description: 'Rolls' } }),
      );
      await settle();
      await send();
      expect(await onServer('l4-h')).toMatchObject([
        { amountAgorot: 100, description: 'Rolls' },
      ]);
      expect(outbox()).toEqual([]);
    });

    it('a server error stops the send; it waits and goes later', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      await store.dispatch(createEntry(bread('l4-i')));
      api.setMode('fails');
      await send();
      expect(outbox()).toMatchObject([{ key: 'l4-i', rejected: null }]);
      api.setMode('normal');
      await send();
      expect(await onServer('l4-i')).toHaveLength(1);
    });

    it('one the server refuses (4xx) waits for an edit, and isn’t sent again until then', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      await store.dispatch(
        createEntry({ ...bread('l4-j'), paidWith: 'card', cardLast4: '0000' }),
      );
      api.setMode('normal');
      await send();
      expect(outbox()).toMatchObject([
        { key: 'l4-j', rejected: { status: 400 } },
      ]);
      await send();
      expect(await onServer('l4-j')).toEqual([]);
      await store.dispatch(
        updateEntry({
          id: 'local-l4-j',
          changes: { paidWith: 'cash', cardLast4: null },
        }),
      );
      await settle();
      await send();
      expect(outbox()).toEqual([]);
      expect(await onServer('l4-j')).toHaveLength(1);
    });

    it('a waiting delete of one already gone on the server is done (404)', async () => {
      const entry = await added('l4-k');
      api.setMode('offline');
      await store.dispatch(deleteEntry(entry.id));
      api.setMode('normal');
      await api.deleteEntry(null, entry.id);
      await send();
      expect(outbox()).toEqual([]);
    });

    it('the server out of reach while saving: not reachable, one waiting; any answer makes it reachable', async () => {
      await store.dispatch(loadFinance());
      expect(selectReachable(store.getState())).toBe(true);
      api.setMode('offline');
      await store.dispatch(createEntry(bread('l4-m')));
      expect(selectReachable(store.getState())).toBe(false);
      expect(selectWaitingCount(store.getState())).toBe(1);
      await send();
      expect(selectReachable(store.getState())).toBe(false);
      api.setMode('normal');
      await store.dispatch(refreshFinance());
      expect(selectReachable(store.getState())).toBe(true);
      expect(selectWaitingCount(store.getState())).toBe(1);
      await send();
      expect(selectWaitingCount(store.getState())).toBe(0);
    });

    it('an edit behind one already waiting doesn’t say the server is out of reach', async () => {
      const entry = await added('l4-n');
      api.setMode('offline');
      await store.dispatch(
        updateEntry({ id: entry.id, changes: { amountAgorot: 1 } }),
      );
      api.setMode('normal');
      await store.dispatch(refreshFinance());
      await store.dispatch(
        updateEntry({ id: entry.id, changes: { amountAgorot: 2 } }),
      );
      expect(selectReachable(store.getState())).toBe(true);
      await settle();
      await send();
      expect(await onServer('l4-n')).toMatchObject([{ amountAgorot: 2 }]);
    });

    it('refused: its own count, not waiting; shown "refused"; Try again once the card is back sends it', async () => {
      await store.dispatch(loadFinance());
      await settle();
      api.setMode('offline');
      await store.dispatch(
        createEntry({ ...bread('l4-r'), paidWith: 'card', cardLast4: '7777' }),
      );
      api.setMode('normal');
      await send();
      expect(selectRefusedCount(store.getState())).toBe(1);
      expect(selectWaitingCount(store.getState())).toBe(0);
      expect(selectFirstRefusedId(store.getState())).toBe('local-l4-r');
      expect(selectEntry(store.getState(), 'local-l4-r')).toMatchObject({
        refused: { status: 400 },
      });
      // Still not yours: refused again, as it was.
      await store.dispatch(retryEntry('local-l4-r'));
      await settle();
      expect(selectRefusedCount(store.getState())).toBe(1);
      expect(await onServer('l4-r')).toEqual([]);
      // The card added back: Try again sends it as it is.
      await store.dispatch(addCard('7777'));
      await store.dispatch(retryEntry('local-l4-r'));
      await settle();
      expect(selectRefusedCount(store.getState())).toBe(0);
      expect(outbox()).toEqual([]);
      expect(await onServer('l4-r')).toMatchObject([{ cardLast4: '7777' }]);
    });

    it('nothing waiting: no call', async () => {
      const spy = jest.spyOn(api, 'createEntry');
      await store.dispatch(sendOutbox());
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('whose data it is', () => {
    const tokenOf = (sub) => `x.${btoa(JSON.stringify({ sub }))}.x`;
    let accessToken;
    const logIn = (user) => {
      accessToken = user && tokenOf(user);
      store.dispatch({ type: 'token', payload: accessToken });
      store.dispatch(accountChanged(user));
    };
    const waiting = () => selectWaitingCount(store.getState());
    beforeEach(() => {
      store = configureStore({
        reducer: {
          finance: financeReducer,
          auth: (state = { accessToken: null }, action) =>
            action.type === 'token' ? { accessToken: action.payload } : state,
        },
      });
    });

    it('what one account didn’t send waits for it, and is never sent as another', async () => {
      logIn('dana');
      await store.dispatch(loadFinance());
      api.setMode('offline');
      await store.dispatch(createEntry(bread('who-1')));
      expect(waiting()).toBe(1);

      logIn(null);
      expect(waiting()).toBe(0);
      expect(selectCategories(store.getState())).toEqual([]);
      expect(store.getState().finance.months).toEqual({});

      api.setMode('normal');
      const create = jest.spyOn(api, 'createEntry');
      logIn('noa');
      await store.dispatch(sendOutbox());
      expect(create).not.toHaveBeenCalled();

      logIn('dana');
      expect(waiting()).toBe(1);
      expect(store.getState().finance.parked).toEqual({});
      await store.dispatch(sendOutbox());
      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0]).toBe(tokenOf('dana'));
      expect(waiting()).toBe(0);
      create.mockRestore();
    });

    it('an answer that comes after the account changed is dropped', async () => {
      logIn('dana');
      const loading = store.dispatch(loadFinance());
      logIn('noa');
      await loading;
      await settle();
      expect(store.getState().finance.months).toEqual({});
      expect(selectCategories(store.getState())).toEqual([]);
    });

    it('a Save that fails after the account changed isn’t queued for the next one', async () => {
      logIn('dana');
      api.setMode('offline');
      const saving = store.dispatch(createEntry(bread('who-2')));
      logIn('noa');
      await saving;
      expect(waiting()).toBe(0);
    });

    it('a deleted account leaves nothing waiting', async () => {
      logIn('dana');
      api.setMode('offline');
      await store.dispatch(createEntry(bread('who-3')));
      store.dispatch({ type: 'auth/deleteAccount/fulfilled' });
      logIn(null);
      expect(store.getState().finance.parked).toEqual({});
    });

    it('the reminders stay: they’re the phone’s', async () => {
      logIn('dana');
      await store.dispatch(fetchCards());
      store.dispatch(reminderSettingsChanged({ hour: 8 }));
      const { reminderCards } = store.getState().finance;
      expect(reminderCards.length).toBeGreaterThan(0);
      logIn(null);
      expect(store.getState().finance.reminderCards).toEqual(reminderCards);
      expect(selectReminderSettings(store.getState()).hour).toBe(8);
    });
  });

  it.each([401, 408, 429, 500])(
    'a %i is not about the entry: it waits, not refused',
    async (status) => {
      api.setMode('offline');
      await store.dispatch(createEntry(bread(`later-${status}`)));
      api.setMode('normal');
      const create = jest
        .spyOn(api, 'createEntry')
        .mockRejectedValue(Object.assign(new Error('no'), { status }));
      await store.dispatch(sendOutbox());
      expect(selectWaitingCount(store.getState())).toBe(1);
      expect(selectRefusedCount(store.getState())).toBe(0);
      create.mockRestore();
    },
  );

  describe('the monthly check’s statement', () => {
    const file = {
      uri: 'file:///cache/DocumentPicker/a.xlsx',
      name: 'MAX-October-2026.xlsx',
      mimeType: XLSX,
      size: 18432,
    };

    it('Choose file… asks Android for a .xlsx, and keeps nothing', async () => {
      pickDocument.mockResolvedValue(file);
      const before = store.getState();
      await expect(
        store.dispatch(pickStatementFile()).unwrap(),
      ).resolves.toEqual(file);
      expect(pickDocument).toHaveBeenCalledWith([XLSX]);
      expect(store.getState()).toBe(before);
      pickDocument.mockResolvedValue(null);
      await expect(
        store.dispatch(pickStatementFile()).unwrap(),
      ).resolves.toBeNull();
    });

    it('sends a file or pasted text; the server reads it from there', async () => {
      const sent = await store
        .dispatch(uploadStatement({ cardLast4: '4821', file }))
        .unwrap();
      expect((await api.getStatement('t', sent.id)).source).toBe('xlsx');
      const pasted = await store
        .dispatch(
          uploadStatement({
            cardLast4: '4821',
            text: 'שופרסל 120.00',
            declaredTotalAgorot: 12000,
          }),
        )
        .unwrap();
      expect(await api.getStatement('t', pasted.id)).toMatchObject({
        source: 'paste',
        declaredTotalAgorot: 12000,
      });
    });

    it('unreachable or refused: rejects saying which', async () => {
      api.setMode('offline');
      await expect(
        store.dispatch(uploadStatement({ cardLast4: '4821', file })).unwrap(),
      ).rejects.toMatchObject({ unreachable: true });
      api.setMode('normal');
      await expect(
        store.dispatch(uploadStatement({ cardLast4: '48', file })).unwrap(),
      ).rejects.toMatchObject({ unreachable: false, status: 400 });
    });

    describe('while it’s read (screen 5)', () => {
      // The fake reads by the clock: moved on by hand.
      beforeEach(() => {
        jest.useFakeTimers({ doNotFake: ['setTimeout', 'nextTick'] });
      });
      afterEach(() => jest.useRealTimers());
      const later = (ms) => jest.setSystemTime(Date.now() + ms);

      it('follows its status; Try again after the LLM reads it once more', async () => {
        const { id } = await api.uploadStatement('t', {
          cardLast4: '4821',
          file: { ...file, name: 'October-llm.xlsx' },
        });
        await store.dispatch(fetchStatement(id));
        expect(selectStatement(store.getState(), id)).toMatchObject({
          item: { id, status: 'parsing' },
          status: 'succeeded',
        });
        later(2000);
        await store.dispatch(fetchStatement(id));
        expect(selectStatement(store.getState(), id).item).toMatchObject({
          status: 'failed',
          error: { code: 'llm_unreachable' },
        });
        await store.dispatch(retryStatement(id)).unwrap();
        expect(selectStatement(store.getState(), id).item.status).toBe(
          'parsing',
        );
        later(10000);
        await store.dispatch(fetchStatement(id));
        expect(selectStatement(store.getState(), id).item).toMatchObject({
          status: 'needs_review',
          month: '2026-10',
          counts: { lines: 42, toAnswer: 42 },
        });
      });

      it('keeps what it had when the server doesn’t answer; a gone one is a 404', async () => {
        const { id } = await api.uploadStatement('t', {
          cardLast4: '4821',
          file,
        });
        await store.dispatch(fetchStatement(id));
        api.setMode('offline');
        await store.dispatch(fetchStatement(id));
        expect(selectStatement(store.getState(), id)).toMatchObject({
          item: { status: 'parsing' },
          status: 'failed',
          error: { unreachable: true },
        });
        api.setMode('normal');
        await store.dispatch(fetchStatement('statement-none'));
        expect(selectStatement(store.getState(), 'statement-none')).toEqual({
          item: null,
          status: 'failed',
          error: expect.objectContaining({ status: 404 }),
        });
      });
    });

    it('the banner’s statement: the newest waiting, with its counts and month; your card’s issuer', async () => {
      expect(selectWaitingStatement(store.getState())).toBeNull();
      await store.dispatch(loadFinance());
      // The tests above left one of their own read and waiting: newer than October's.
      const { items } = store.getState().finance.waiting;
      expect(selectWaitingStatement(store.getState())).toBe(items[0]);
      expect(items.map((s) => s.createdAt)).toEqual(
        items
          .map((s) => s.createdAt)
          .sort()
          .reverse(),
      );
      const october = items.find((s) => s.id === 'statement-2026-10-4821');
      expect(october).toMatchObject({ month: '2026-10', cardLast4: '4821' });
      expect(october.counts.toAnswer).toBeGreaterThan(0); // 6, and any entry deleted above
      expect(selectIssuer(store.getState(), '4821')).toBe('MAX');
      expect(selectIssuer(store.getState(), '5520')).toBeNull();
    });

    // The example statement itself, changed for the tests after this one.
    it('the review: its charges; Neither, an answer with photos — each on the server; unreachable changes nothing', async () => {
      const ID = 'statement-2026-10-4821';
      await store.dispatch(loadFinance());
      await store.dispatch(fetchReview(ID));
      let review = selectReview(store.getState(), ID);
      expect(selectReview(store.getState(), 'other')).toBeNull();
      expect(review).toMatchObject({
        status: 'succeeded',
        statement: { id: ID, month: '2026-10' },
        confirmed: 0,
        answered: 0,
      });
      const suggested = review.lines.find((l) => l.matchStatus === 'suggested');
      expect(review.entries.map((e) => e.id).sort()).toEqual(
        [...suggested.suggestion.candidateEntryIds].sort(),
      );

      await store.dispatch(rejectCharge(suggested.id)).unwrap();
      review = selectReview(store.getState(), ID);
      expect(review.lines.find((l) => l.id === suggested.id)).toMatchObject({
        matchStatus: 'unmatched',
        suggestion: null,
      });

      const netflix = review.lines.find((l) => l.merchantRaw === 'NETFLIX.COM');
      const answer = {
        lineId: netflix.id,
        fields: {
          clientId: 'answer-1',
          description: 'Netflix',
          categoryId: 'cat-other',
        },
        photos: [{ id: 'photo-a', source: { uri: 'file:///cache/a.jpg' } }],
      };
      api.setMode('offline');
      await expect(
        store.dispatch(answerCharge(answer)).unwrap(),
      ).rejects.toMatchObject({ unreachable: true });
      expect(selectReview(store.getState(), ID).answered).toBe(0);
      api.setMode('normal');
      const { entry } = await store.dispatch(answerCharge(answer)).unwrap();
      expect(entry).toMatchObject({
        source: 'statement',
        description: 'Netflix',
        amountAgorot: 4990,
      });
      review = selectReview(store.getState(), ID);
      expect(review.answered).toBe(1);
      expect(review.lines.find((l) => l.id === netflix.id).matchStatus).toBe(
        'answered',
      );
      await settle();
      expect(
        selectMonthData(store.getState(), '2026-10').entries.some(
          (e) => e.id === entry.id,
        ),
      ).toBe(true);
      expect(keepPhoto).toHaveBeenCalledWith(
        'file:///cache/a.jpg',
        'photo-a.jpg',
      );
      const fresh = await api.getToReview('t', ID);
      expect(fresh.lines.some((l) => l.id === netflix.id)).toBe(false);
    });
  });

  describe('pickPhotos', () => {
    // As the device does it: a 1600 px JPEG of each, under a new name.
    const shrinkTo = (uri) =>
      Promise.resolve({
        uri: uri.replace('.jpg', '-small.jpg'),
        width: 1600,
        height: 1200,
      });

    it('shrinks each picked photo, in the order picked, and gives each its own id', async () => {
      pickFromDevice.mockResolvedValue([
        { uri: 'file:///a.jpg', width: 4000, height: 3000 },
        { uri: 'file:///b.jpg', width: 3000, height: 4000 },
      ]);
      shrinkPhoto.mockImplementation(shrinkTo);
      const store = makeStore();
      const before = store.getState();
      const photos = await store.dispatch(pickPhotos('gallery')).unwrap();
      expect(pickFromDevice).toHaveBeenCalledWith('gallery');
      expect(shrinkPhoto.mock.calls).toEqual([
        ['file:///a.jpg'],
        ['file:///b.jpg'],
      ]);
      expect(photos).toEqual([
        {
          id: expect.stringMatching(/^photo-/),
          source: { uri: 'file:///a-small.jpg' },
          width: 1600,
          height: 1200,
        },
        {
          id: expect.stringMatching(/^photo-/),
          source: { uri: 'file:///b-small.jpg' },
          width: 1600,
          height: 1200,
        },
      ]);
      expect(photos[0].id).not.toBe(photos[1].id);
      expect(store.getState()).toEqual(before);
    });

    it('shrinks one at a time', async () => {
      pickFromDevice.mockResolvedValue([
        { uri: 'file:///a.jpg' },
        { uri: 'file:///b.jpg' },
      ]);
      let running = 0;
      let most = 0;
      shrinkPhoto.mockImplementation(async (uri) => {
        running += 1;
        most = Math.max(most, running);
        await settle();
        running -= 1;
        return shrinkTo(uri);
      });
      await makeStore().dispatch(pickPhotos('gallery')).unwrap();
      expect(most).toBe(1);
    });

    it('leaves out a photo that could not be shrunk, keeps the rest', async () => {
      pickFromDevice.mockResolvedValue([
        { uri: 'file:///a.jpg' },
        { uri: 'file:///huge.jpg' },
        { uri: 'file:///c.jpg' },
      ]);
      shrinkPhoto.mockImplementation((uri) =>
        uri.includes('huge')
          ? Promise.reject(new Error('Out of memory'))
          : shrinkTo(uri),
      );
      const photos = await makeStore().dispatch(pickPhotos('gallery')).unwrap();
      expect(photos.map((p) => p.source.uri)).toEqual([
        'file:///a-small.jpg',
        'file:///c-small.jpg',
      ]);
    });

    it('resolves nothing when cancelled', async () => {
      pickFromDevice.mockResolvedValue([]);
      await expect(
        makeStore().dispatch(pickPhotos('camera')).unwrap(),
      ).resolves.toEqual([]);
    });

    it('rejects { denied: true } when the camera is refused', async () => {
      pickFromDevice.mockRejectedValue(new CameraDeniedError('denied'));
      shrinkPhoto.mockClear();
      await expect(
        makeStore().dispatch(pickPhotos('camera')).unwrap(),
      ).rejects.toEqual({ denied: true });
      expect(shrinkPhoto).not.toHaveBeenCalled();
    });
  });

  describe('the photo queue', () => {
    const queue = () => store.getState().finance.photoQueue;
    const photo = (n) => ({
      id: `photo-q${n}`,
      source: { uri: `file:///cache/q${n}.jpg` },
    });
    const groceries = async () =>
      (await api.listEntries(null, '2026-10')).find(
        (e) => e.description === 'Weekly groceries',
      );
    const shown = (id) => selectEntryPhotos(store.getState(), id);
    const add = async (entryId, photos) => {
      await store.dispatch(
        changePhotos({ entryId, photos: [...shown(entryId), ...photos] }),
      );
      await settle();
    };

    beforeEach(() => {
      keepPhoto.mockClear();
      dropPhoto.mockClear();
    });

    it('a new photo is kept, queued, sent with its progress, and then is one of the server’s', async () => {
      await store.dispatch(loadFinance());
      const { id, attachmentIds } = await groceries();
      const progress = [];
      const unsubscribe = store.subscribe(() => {
        const sending = store.getState().finance.photoSending;
        if (sending && sending.progress !== progress.at(-1))
          progress.push(sending.progress);
      });
      await add(id, [photo(1)]);
      unsubscribe();
      expect(keepPhoto).toHaveBeenCalledWith(
        'file:///cache/q1.jpg',
        'photo-q1.jpg',
      );
      expect(progress).toEqual([
        0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1,
      ]);
      expect(queue()).toEqual([]);
      expect(dropPhoto).toHaveBeenCalledWith('file:///kept/photo-q1.jpg');
      const after = await groceries();
      expect(after.attachmentIds).toHaveLength(attachmentIds.length + 1);
      expect(shown(id).map((p) => p.attachmentId)).toEqual(after.attachmentIds);
    });

    it('waits while the server is out of reach — "waiting", counted on its row — and goes once it answers', async () => {
      await store.dispatch(loadFinance());
      const { id } = await groceries();
      api.setMode('offline');
      await add(id, [photo(2)]);
      expect(store.getState().finance.unreachable).toBe(true);
      expect(shown(id).at(-1)).toMatchObject({
        id: 'photo-q2',
        source: { uri: 'file:///kept/photo-q2.jpg' },
        state: 'waiting',
      });
      const row = selectMonthData(store.getState(), '2026-10').entries.find(
        (e) => e.id === id,
      );
      expect(row.photoCounts).toEqual({
        total: row.attachmentIds.length + 1,
        waiting: 1,
        failed: 0,
      });
      api.setMode('normal');
      await store.dispatch(sendPhotos());
      await settle();
      expect(queue()).toEqual([]);
      expect(shown(id).every((p) => !p.state)).toBe(true);
    });

    it('a new entry’s photos wait for the entry, then ride behind it to its new id', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      const entry = await store
        .dispatch(createEntry(bread('l5-photo')))
        .unwrap();
      await add(entry.id, [photo(3)]);
      expect(queue()).toMatchObject([
        { id: 'photo-q3', entryId: 'local-l5-photo' },
      ]);
      api.setMode('normal');
      await store.dispatch(sendOutbox());
      await settle();
      await settle();
      expect(queue()).toEqual([]);
      const [sent] = (await api.listEntries(null, '2026-10')).filter(
        (e) => e.clientId === 'l5-photo',
      );
      expect(sent.attachmentIds).toHaveLength(1);
    });

    it('refused (a 4xx): "refused" until Try again', async () => {
      await store.dispatch(loadFinance());
      const { id } = await groceries();
      const upload = jest
        .spyOn(api, 'uploadAttachment')
        .mockRejectedValueOnce(
          Object.assign(new Error('Too large'), { status: 413 }),
        );
      await add(id, [photo(4)]);
      expect(shown(id).at(-1)).toMatchObject({ state: 'refused' });
      expect(queue()[0].rejected).toEqual({
        message: 'Too large',
        status: 413,
      });
      upload.mockRestore();
      await store.dispatch(retryPhoto('photo-q4'));
      await settle();
      expect(queue()).toEqual([]);
    });

    it('the X: one of the server’s is deleted there; one not sent yet is dropped with its file', async () => {
      await store.dispatch(loadFinance());
      const { id, attachmentIds } = await groceries();
      api.setMode('offline');
      await add(id, [photo(5)]);
      const [first] = shown(id);
      await store.dispatch(
        changePhotos({
          entryId: id,
          photos: shown(id).filter(
            (p) => p.id !== first.id && p.id !== 'photo-q5',
          ),
        }),
      );
      expect(dropPhoto).toHaveBeenCalledWith('file:///kept/photo-q5.jpg');
      expect(queue()).toMatchObject([
        { kind: 'delete', attachmentId: first.attachmentId },
      ]);
      expect(shown(id).map((p) => p.id)).not.toContain(first.id);
      await settle(); // the send that couldn’t reach the server is over
      api.setMode('normal');
      await store.dispatch(sendPhotos());
      await settle();
      expect(queue()).toEqual([]);
      expect((await groceries()).attachmentIds).toEqual(
        attachmentIds.filter((a) => a !== first.attachmentId),
      );
    });

    it('the X on one on its way: deleted on the server once it’s there', async () => {
      await store.dispatch(loadFinance());
      const { id, attachmentIds } = await groceries();
      // Hold the upload until the X is pressed.
      const real = api.uploadAttachment;
      let release;
      api.uploadAttachment = (...args) =>
        new Promise((resolve, reject) => {
          release = () => real(...args).then(resolve, reject);
        });
      const sending = store.dispatch(
        changePhotos({ entryId: id, photos: [...shown(id), photo(6)] }),
      );
      await settle();
      expect(shown(id).at(-1)).toMatchObject({ state: 'sending' });
      await store.dispatch(
        changePhotos({
          entryId: id,
          photos: shown(id).filter((p) => p.id !== 'photo-q6'),
        }),
      );
      release();
      api.uploadAttachment = real;
      await sending;
      await settle();
      await store.dispatch(sendPhotos());
      await settle();
      expect(queue()).toEqual([]);
      expect((await groceries()).attachmentIds).toEqual(attachmentIds);
    });

    it('deleting the entry drops its photos still to go', async () => {
      await store.dispatch(loadFinance());
      api.setMode('offline');
      const entry = await store
        .dispatch(createEntry(bread('l5-gone')))
        .unwrap();
      await add(entry.id, [photo(7)]);
      await store.dispatch(deleteEntry(entry.id));
      expect(queue()).toEqual([]);
      expect(dropPhoto).toHaveBeenCalledWith('file:///kept/photo-q7.jpg');
    });

    it('loads what an <Image> shows of the server’s photos, once each', async () => {
      await store.dispatch(loadFinance());
      const { id, attachmentIds } = await groceries();
      const image = jest.spyOn(api, 'attachmentImage');
      await store.dispatch(loadPhotoImages(attachmentIds));
      await store.dispatch(loadPhotoImages(attachmentIds));
      expect(image).toHaveBeenCalledTimes(attachmentIds.length);
      expect(shown(id).every((p) => p.source)).toBe(true);
      image.mockRestore();
    });
  });
});

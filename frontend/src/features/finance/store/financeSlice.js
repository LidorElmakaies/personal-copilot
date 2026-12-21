import {
  createAsyncThunk,
  createSelector,
  createSlice,
  isFulfilled,
} from '@reduxjs/toolkit';
import {
  CameraDeniedError,
  openSettings,
  pickPhotos as pickFromDevice,
} from '../../../shared/device/photoPickerService';
import { isUnreachable } from '../../../shared/http/apiError';
import { TODAY } from '../mocks';
import api from '../services/api';
import { monthKey, monthOf } from '../utils/days';
import { newClientId } from '../utils/entry';
import {
  afterSent,
  clientIdOf,
  isLocalId,
  itemFor,
  localEntry,
  markRejected,
  overlayMonth,
  queueCreate,
  queueDelete,
  queueUpdate,
  retryItem,
  shownEntry,
  toSend,
} from '../utils/outbox';
import { summaryTotals } from '../utils/spending';

// The Finance tab's data from the API (services/api.js — the fake in Phase L): the month shown, each
// month's entries and summary, the categories. Only the outbox is persisted (utils/outbox.js: entry
// changes the PC didn't get — the store's finance config); the rest the API keeps.
// A failed call's `error` is `{ message, unreachable }` — unreachable: the PC never answered.

const token = (getState) => getState().auth?.accessToken ?? null;
const failure = (error) => ({
  message: error.message,
  unreachable: isUnreachable(error),
});

// Camera / Gallery under an entry's photos (`PhotosField`'s `pickPhotos`): resolves the picked photos as
// `[{ id, source: { uri }, width, height }]` (`[]` when cancelled); rejects `{ denied: true }` when the
// camera permission is refused. Nothing kept in the store — the sheet holds them until Save.
export const pickPhotos = createAsyncThunk(
  'finance/pickPhotos',
  async (source, { rejectWithValue }) => {
    try {
      const picked = await pickFromDevice(source);
      return picked.map(({ uri, width, height }) => ({
        id: `photo-${newClientId()}`,
        source: { uri },
        width,
        height,
      }));
    } catch (error) {
      if (error instanceof CameraDeniedError) {
        return rejectWithValue({ denied: true });
      }
      throw error;
    }
  },
);

// The refused camera's notice: Open settings (artboards 34–35).
export const openCameraSettings = createAsyncThunk(
  'finance/openCameraSettings',
  async () => {
    await openSettings();
  },
);

export const fetchCategories = createAsyncThunk(
  'finance/fetchCategories',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await api.listCategories(token(getState));
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  },
  {
    condition: (_, { getState }) =>
      getState().finance.categories.status !== 'loading',
  },
);

// Your cards (quick add's chips), the most recently used first.
export const fetchCards = createAsyncThunk(
  'finance/fetchCards',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await api.listCards(token(getState));
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  },
  {
    condition: (_, { getState }) =>
      getState().finance.cards.status !== 'loading',
  },
);

// NewCategorySheet's Add (`{ name, icon }`): an expense category at the end, in the chips, the filter sheet
// and quick add at once; resolves to it, rejects with `{ message, unreachable, status }` (409: the name is taken).
export const createCategory = createAsyncThunk(
  'finance/createCategory',
  async (fields, { getState, rejectWithValue }) => {
    try {
      return await api.createCategory(token(getState), fields);
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
);

// "+ Another card": adds it to your cards; resolves to the card, rejects with `{ message, unreachable, status }`.
export const addCard = createAsyncThunk(
  'finance/addCard',
  async (cardLast4, { getState, rejectWithValue }) => {
    try {
      return await api.createCard(token(getState), { cardLast4 });
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
);

// A month's entries and summary, together. `refresh`: asked for by pulling the list down (its spinner).
export const fetchMonth = createAsyncThunk(
  'finance/fetchMonth',
  async ({ month }, { getState, rejectWithValue }) => {
    try {
      const [entries, summary] = await Promise.all([
        api.listEntries(token(getState), month),
        api.getSummary(token(getState), month),
      ]);
      return { entries, summary };
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  },
  {
    condition: ({ month }, { getState }) =>
      getState().finance.months[month]?.status !== 'loading',
  },
);

// Quick add's Save: `fields` with the sheet's `clientId` (the same one sent twice makes one entry). The
// entry joins its month at once if that month is here; then the month is asked again, so the totals are
// the server's. The PC not answering: it waits in the outbox (fulfilled, `meta.queued`, `notSent`).
// Rejects with `{ message, unreachable: false }` — the sheet stays open and says so.
export const createEntry = createAsyncThunk(
  'finance/createEntry',
  async (fields, { getState, dispatch, rejectWithValue, fulfillWithValue }) => {
    let entry;
    try {
      entry = await api.createEntry(token(getState), fields);
    } catch (error) {
      if (!isUnreachable(error)) return rejectWithValue(failure(error));
      dispatch(createQueued(fields));
      return fulfillWithValue(localEntry(fields), { queued: true });
    }
    const month = entry.occurredOn.slice(0, 7);
    if (getState().finance.months[month]) dispatch(fetchMonth({ month }));
    if (entry.cardLast4) dispatch(fetchCards()); // its card is now the last used
    return entry;
  },
);

// The month key of a loaded entry, or null.
const monthHolding = (finance, id) =>
  Object.keys(finance.months).find((m) =>
    finance.months[m].entries?.some((e) => e.id === id),
  ) ?? null;

// The months an entry left and joined, asked again if here (their totals are the server's).
const refetchMonths = (dispatch, getState, months) =>
  [...new Set(months.filter(Boolean))]
    .filter((month) => getState().finance.months[month])
    .forEach((month) => dispatch(fetchMonth({ month })));

// An entry with something already in the outbox (or not on the server yet) changes only through it, so
// its changes reach the PC in order; then the outbox is sent.
const waitsInOutbox = (getState, id) =>
  isLocalId(id) || !!itemFor(getState().finance.outbox, id);

// The edit sheet's Save: `{ id, changes }` (the sheet's fields). The entry is replaced at once — moved if
// its day went to another month — then both months are asked again. An edit to what its charge was
// matched by (README §4) unmatches it on the server: the answer has no `statementLine`. Queued and
// rejected as createEntry is.
export const updateEntry = createAsyncThunk(
  'finance/updateEntry',
  async (
    { id, changes },
    { getState, dispatch, rejectWithValue, fulfillWithValue },
  ) => {
    const queue = (behind) => {
      dispatch(
        updateQueued({ entry: selectEntry(getState(), id), changes, behind }),
      );
      return fulfillWithValue(itemFor(getState().finance.outbox, id)?.entry, {
        queued: true,
      });
    };
    if (waitsInOutbox(getState, id)) {
      const queued = queue(true);
      dispatch(sendOutbox());
      return queued;
    }
    const was = monthHolding(getState().finance, id);
    let entry;
    try {
      entry = await api.updateEntry(token(getState), id, changes);
    } catch (error) {
      if (!isUnreachable(error)) return rejectWithValue(failure(error));
      return queue(false);
    }
    refetchMonths(dispatch, getState, [was, entry.occurredOn.slice(0, 7)]);
    dispatch(fetchCards()); // its card may now be the last used, or no longer
    return entry;
  },
);

// Delete, confirmed: gone from its month at once, then the month asked again. Queued and rejected as
// createEntry is.
export const deleteEntry = createAsyncThunk(
  'finance/deleteEntry',
  async (id, { getState, dispatch, rejectWithValue, fulfillWithValue }) => {
    const queue = (behind) => {
      dispatch(deleteQueued({ id, behind }));
      return fulfillWithValue(id, { queued: true });
    };
    if (waitsInOutbox(getState, id)) {
      const queued = queue(true);
      dispatch(sendOutbox());
      return queued;
    }
    const was = monthHolding(getState().finance, id);
    try {
      await api.deleteEntry(token(getState), id);
    } catch (error) {
      if (!isUnreachable(error)) return rejectWithValue(failure(error));
      return queue(false);
    }
    refetchMonths(dispatch, getState, [was]);
    dispatch(fetchCards());
    return id;
  },
);

// One outbox item to the PC: a create's or update's answer, or null (a delete).
const sendItem = (getState, item) => {
  if (item.kind === 'create')
    return api.createEntry(token(getState), item.fields);
  if (item.kind === 'update')
    return api.updateEntry(token(getState), item.key, item.changes);
  return api.deleteEntry(token(getState), item.key).then(() => null);
};

// The outbox to the PC (OutboxSender: on start, back in the foreground, every minute), oldest first, one
// at a time — never twice: one send at a time, a create carries its clientId, an edit made while its item
// was on its way is sent again (utils/outbox.js's `rev`). Stops at the first the PC doesn't answer, or a
// server error (5xx); a 404 of an edit or delete means the entry is gone — done; any other 4xx is refused
// and waits for an edit or a delete. Then the months that changed, and your cards, are asked again.
export const sendOutbox = createAsyncThunk(
  'finance/sendOutbox',
  async (_, { getState, dispatch }) => {
    const tried = new Set();
    const months = [];
    let sent = 0;
    for (;;) {
      const item = toSend(getState().finance.outbox).find(
        (i) => !tried.has(`${i.key}:${i.rev}`),
      );
      if (!item) break;
      tried.add(`${item.key}:${item.rev}`);
      if (item.kind !== 'create')
        months.push(monthHolding(getState().finance, item.key));
      try {
        const entry = await sendItem(getState, item);
        if (entry) months.push(entry.occurredOn.slice(0, 7));
        dispatch(outboxSent({ sent: item, entry }));
        sent += 1;
      } catch (error) {
        if (isUnreachable(error)) {
          dispatch(pcUnreached());
          break;
        }
        if (!(error.status < 500)) break;
        if (error.status === 404 && item.kind !== 'create') {
          dispatch(outboxSent({ sent: item, entry: null }));
          sent += 1;
        } else {
          dispatch(
            outboxRejected({
              sent: item,
              rejected: { message: error.message, status: error.status },
            }),
          );
        }
      }
    }
    refetchMonths(dispatch, getState, months);
    if (sent > 0) dispatch(fetchCards());
    return sent;
  },
  {
    condition: (_, { getState }) => {
      const { outbox, sending } = getState().finance;
      return !sending && toSend(outbox).length > 0;
    },
  },
);

// Try again on an entry the PC refused (L4.3): it goes again as it is, now. Refused again, it stays so.
export const retryEntry = (id) => (dispatch) => {
  dispatch(outboxRetried(id));
  return dispatch(sendOutbox());
};

// The tab opened, or Retry: the shown month, and the categories unless they're here.
export const loadFinance = () => (dispatch, getState) => {
  const { month, categories, cards } = getState().finance;
  if (categories.status !== 'succeeded') dispatch(fetchCategories());
  if (cards.status !== 'succeeded') dispatch(fetchCards());
  return dispatch(fetchMonth({ month }));
};

// Pulled down: both again.
export const refreshFinance = () => (dispatch, getState) => {
  dispatch(fetchCategories());
  dispatch(fetchCards());
  return dispatch(
    fetchMonth({ month: getState().finance.month, refresh: true }),
  );
};

// ‹ or ›: that month, loaded again (what's there stays on screen meanwhile).
export const showMonth = (month) => (dispatch) => {
  dispatch(monthShown(month));
  return dispatch(fetchMonth({ month }));
};

function removeEntry(state, id) {
  Object.values(state.months).forEach((month) => {
    if (month.entries) month.entries = month.entries.filter((e) => e.id !== id);
  });
}

// The server's answer for a new entry: into its month, if that's here.
function addEntry(state, entry) {
  const month = state.months[entry.occurredOn.slice(0, 7)];
  if (month?.entries && !month.entries.some((e) => e.id === entry.id)) {
    month.entries.push(entry);
  }
}

// The server's answer for an edit: in place, or moved to the month its day is now in.
function placeEntry(state, entry) {
  const into = state.months[entry.occurredOn.slice(0, 7)];
  const index = into?.entries?.findIndex((e) => e.id === entry.id) ?? -1;
  if (index >= 0) {
    into.entries[index] = entry;
    return;
  }
  removeEntry(state, entry.id);
  into?.entries?.push(entry);
}

const financeSlice = createSlice({
  name: 'finance',
  initialState: {
    // 'YYYY-MM' — the canvas's today's month (mocks' TODAY) until real data brings the real one (B2).
    month: monthKey(monthOf(TODAY)),
    categories: { items: null, status: 'idle', error: null },
    cards: { items: null, status: 'idle', error: null },
    // By month: { entries, summary, status: 'loading' | 'succeeded' | 'failed', error, refreshing }.
    months: {},
    outbox: [], // persisted — utils/outbox.js
    sending: false,
    // The PC didn't answer the last change or send (ConnectionNotice); any answer clears it.
    unreachable: false,
  },
  reducers: {
    monthShown(state, action) {
      state.month = action.payload;
    },
    // Queued after the PC didn't answer — or behind a change already waiting (`behind: true`).
    createQueued(state, action) {
      state.outbox = queueCreate(state.outbox, action.payload);
      state.unreachable = true;
    },
    updateQueued(state, action) {
      const { entry, changes, behind = false } = action.payload;
      if (entry) state.outbox = queueUpdate(state.outbox, entry, changes);
      if (!behind) state.unreachable = true;
    },
    deleteQueued(state, action) {
      const { id, behind = false } = action.payload;
      state.outbox = queueDelete(state.outbox, id);
      if (!behind) state.unreachable = true;
    },
    outboxRetried(state, action) {
      state.outbox = retryItem(state.outbox, action.payload);
    },
    pcUnreached(state) {
      state.unreachable = true;
    },
    // The PC took `sent`; `entry` is its answer (null: a delete, or an edit of one already gone).
    outboxSent(state, action) {
      const { sent, entry } = action.payload;
      state.outbox = afterSent(state.outbox, sent, entry);
      state.unreachable = false;
      if (sent.kind === 'create') addEntry(state, entry);
      else if (entry) placeEntry(state, entry);
      else removeEntry(state, sent.key);
    },
    outboxRejected(state, action) {
      const { sent, rejected } = action.payload;
      state.outbox = markRejected(state.outbox, sent, rejected);
      state.unreachable = false;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCategories.pending, (state) => {
        state.categories.status = 'loading';
        state.categories.error = null;
      })
      .addCase(fetchCategories.fulfilled, (state, action) => {
        state.categories = {
          items: action.payload,
          status: 'succeeded',
          error: null,
        };
      })
      .addCase(fetchCategories.rejected, (state, action) => {
        state.categories.status = 'failed';
        state.categories.error = action.payload ?? failure(action.error);
      })
      .addCase(fetchCards.pending, (state) => {
        state.cards.status = 'loading';
        state.cards.error = null;
      })
      .addCase(fetchCards.fulfilled, (state, action) => {
        state.cards = {
          items: action.payload,
          status: 'succeeded',
          error: null,
        };
      })
      .addCase(fetchCards.rejected, (state, action) => {
        state.cards.status = 'failed';
        state.cards.error = action.payload ?? failure(action.error);
      })
      .addCase(createCategory.fulfilled, (state, action) => {
        state.categories.items = [
          ...(state.categories.items ?? []),
          action.payload,
        ];
      })
      .addCase(addCard.fulfilled, (state, action) => {
        state.cards.items = [...(state.cards.items ?? []), action.payload];
      })
      .addCase(fetchMonth.pending, (state, action) => {
        const { month, refresh = false } = action.meta.arg;
        const was = state.months[month];
        state.months[month] = {
          entries: was?.entries ?? null, // a reload keeps what's there
          summary: was?.summary ?? null,
          status: 'loading',
          error: null,
          refreshing: refresh,
        };
      })
      .addCase(fetchMonth.fulfilled, (state, action) => {
        state.months[action.meta.arg.month] = {
          ...action.payload,
          status: 'succeeded',
          error: null,
          refreshing: false,
        };
      })
      // Queued (`meta.queued`): the outbox already shows it (selectMonthData).
      .addCase(createEntry.fulfilled, (state, action) => {
        if (!action.meta.queued) addEntry(state, action.payload);
      })
      .addCase(updateEntry.fulfilled, (state, action) => {
        if (!action.meta.queued) placeEntry(state, action.payload);
      })
      .addCase(deleteEntry.fulfilled, (state, action) => {
        if (!action.meta.queued) removeEntry(state, action.payload);
      })
      .addCase(sendOutbox.pending, (state) => {
        state.sending = true;
      })
      .addCase(sendOutbox.fulfilled, (state) => {
        state.sending = false;
      })
      .addCase(sendOutbox.rejected, (state) => {
        state.sending = false;
      })
      .addCase(fetchMonth.rejected, (state, action) => {
        const month = state.months[action.meta.arg.month];
        if (!month) return;
        month.status = 'failed';
        month.error = action.payload ?? failure(action.error);
        month.refreshing = false;
      })
      // The PC answered: it's reachable again.
      .addMatcher(
        isFulfilled(
          fetchMonth,
          fetchCategories,
          fetchCards,
          createEntry,
          updateEntry,
          deleteEntry,
        ),
        (state, action) => {
          if (!action.meta.queued) state.unreachable = false;
        },
      );
  },
});

export const {
  monthShown,
  createQueued,
  updateQueued,
  deleteQueued,
  outboxSent,
  outboxRejected,
  pcUnreached,
  outboxRetried,
} = financeSlice.actions;
export default financeSlice.reducer;

// ---- selectors ----

const NO_MONTH = {
  entries: null,
  summary: null,
  status: 'idle',
  error: null,
  refreshing: false,
};
const NO_CATEGORIES = [];
const NO_CARDS = [];

export const selectShownMonth = (state) => state.finance.month;

// A month as shown: the server's, with the outbox laid over it (utils/outbox.js's overlayMonth).
export const selectMonthData = createSelector(
  [
    (state, month) => state.finance.months[month] ?? NO_MONTH,
    (state) => state.finance.outbox,
    (state) => state.finance.categories.items,
    (state, month) => month,
  ],
  (data, outbox, categories, month) =>
    overlayMonth(data, outbox, month, categories),
);
export const selectCategories = (state) =>
  state.finance.categories.items ?? NO_CATEGORIES;

// An entry as shown (EntryScreen), or null: from the outbox, else whichever loaded month has it. A new one
// opened before it was sent (`local-<clientId>`) is found by its clientId once the server has it.
export const selectEntry = (state, id) => {
  const { finance } = state;
  const item = itemFor(finance.outbox, id);
  if (item) return item.kind === 'delete' ? null : shownEntry(item);
  if (isLocalId(id)) {
    const clientId = clientIdOf(id);
    for (const month of Object.values(finance.months)) {
      const entry = month.entries?.find((e) => e.clientId === clientId);
      if (entry) return entry;
    }
    return null;
  }
  const month = monthHolding(finance, id);
  return month ? finance.months[month].entries.find((e) => e.id === id) : null;
};

// ConnectionNotice: whether the PC answers (the last change or send, and the shown month's last load), how
// many entry changes still wait for it, and how many it refused (L4.3 — their own notice).
export const selectReachable = (state) =>
  !state.finance.unreachable &&
  !state.finance.months[state.finance.month]?.error?.unreachable;
export const selectWaitingCount = (state) =>
  state.finance.outbox.filter((i) => !i.rejected).length;
export const selectRefusedCount = (state) =>
  state.finance.outbox.filter((i) => i.rejected && i.kind !== 'delete').length;
// The entry the refused notice opens: the oldest refused one shown (a refused delete has none to open).
export const selectFirstRefusedId = (state) => {
  const item = state.finance.outbox.find(
    (i) => i.rejected && i.kind !== 'delete',
  );
  return item ? item.entry.id : null;
};

// Quick add's card chips (`CardChips`): `[{ last4, issuer }]`, the most recently used first.
export const selectCards = createSelector(
  [(state) => state.finance.cards.items],
  (items) =>
    items
      ? items.map((c) => ({ last4: c.cardLast4, issuer: c.issuer }))
      : NO_CARDS,
);

// SpentCard's bars: the shown month's summary by category, named (`[{ id, name, amountAgorot }]`).
export const selectShownTotals = createSelector(
  [
    (state) => selectMonthData(state, state.finance.month).summary,
    selectCategories,
  ],
  (summary, categories) => (summary ? summaryTotals(summary, categories) : []),
);

// What the tab shows of the shown month: `ready` (its entries and the categories are here),
// `loading`, or `failed` with its error — the month's, else the categories'.
export const selectShownStatus = createSelector(
  [
    (state) => selectMonthData(state, state.finance.month),
    (state) => state.finance.categories,
  ],
  (month, categories) => {
    if (month.entries && categories.items)
      return { state: 'ready', error: null };
    const error =
      (month.status === 'failed' && month.error) ||
      (categories.status === 'failed' && categories.error) ||
      null;
    return error
      ? { state: 'failed', error }
      : { state: 'loading', error: null };
  },
);

import {
  createAsyncThunk,
  createSelector,
  createSlice,
} from '@reduxjs/toolkit';
import { isUnreachable } from '../../../shared/http/apiError';
import { TODAY } from '../mocks';
import api from '../services/api';
import { monthKey, monthOf } from '../utils/days';
import { summaryTotals } from '../utils/spending';

// The Finance tab's data from the API (services/api.js — the fake in Phase L): the month shown, each
// month's entries and summary, the categories. Not persisted: the API keeps it (L4's outbox will be).
// A failed call's `error` is `{ message, unreachable }` — unreachable: the PC never answered.

const token = (getState) => getState().auth?.accessToken ?? null;
const failure = (error) => ({
  message: error.message,
  unreachable: isUnreachable(error),
});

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
// the server's. Rejects with `{ message, unreachable }` — the sheet stays open and says so.
export const createEntry = createAsyncThunk(
  'finance/createEntry',
  async (fields, { getState, dispatch, rejectWithValue }) => {
    let entry;
    try {
      entry = await api.createEntry(token(getState), fields);
    } catch (error) {
      return rejectWithValue(failure(error));
    }
    const month = entry.occurredOn.slice(0, 7);
    if (getState().finance.months[month]) dispatch(fetchMonth({ month }));
    if (entry.cardLast4) dispatch(fetchCards()); // its card is now the last used
    return entry;
  },
);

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

const financeSlice = createSlice({
  name: 'finance',
  initialState: {
    // 'YYYY-MM' — the canvas's today's month (mocks' TODAY) until real data brings the real one (B2).
    month: monthKey(monthOf(TODAY)),
    categories: { items: null, status: 'idle', error: null },
    cards: { items: null, status: 'idle', error: null },
    // By month: { entries, summary, status: 'loading' | 'succeeded' | 'failed', error, refreshing }.
    months: {},
  },
  reducers: {
    monthShown(state, action) {
      state.month = action.payload;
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
      .addCase(createEntry.fulfilled, (state, action) => {
        const entry = action.payload;
        const month = state.months[entry.occurredOn.slice(0, 7)];
        if (month?.entries && !month.entries.some((e) => e.id === entry.id)) {
          month.entries.push(entry);
        }
      })
      .addCase(fetchMonth.rejected, (state, action) => {
        const month = state.months[action.meta.arg.month];
        if (!month) return;
        month.status = 'failed';
        month.error = action.payload ?? failure(action.error);
        month.refreshing = false;
      });
  },
});

export const { monthShown } = financeSlice.actions;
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
export const selectMonthData = (state, month) =>
  state.finance.months[month] ?? NO_MONTH;
export const selectCategories = (state) =>
  state.finance.categories.items ?? NO_CATEGORIES;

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

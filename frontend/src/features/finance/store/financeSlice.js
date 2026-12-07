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

// The tab opened, or Retry: the shown month, and the categories unless they're here.
export const loadFinance = () => (dispatch, getState) => {
  const { month, categories } = getState().finance;
  if (categories.status !== 'succeeded') dispatch(fetchCategories());
  return dispatch(fetchMonth({ month }));
};

// Pulled down: both again.
export const refreshFinance = () => (dispatch, getState) => {
  dispatch(fetchCategories());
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
    // By month: { entries, summary, status: 'loading' | 'succeeded' | 'failed', error, refreshing }.
    months: {},
  },
  reducers: {
    monthShown(state, action) {
      state.month = action.payload;
    },
    // NewCategorySheet's category, kept on the phone until L2.5 saves it through the API.
    categoryAdded(state, action) {
      state.categories.items?.push(action.payload);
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
      .addCase(fetchMonth.rejected, (state, action) => {
        const month = state.months[action.meta.arg.month];
        if (!month) return;
        month.status = 'failed';
        month.error = action.payload ?? failure(action.error);
        month.refreshing = false;
      });
  },
});

export const { monthShown, categoryAdded } = financeSlice.actions;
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

export const selectShownMonth = (state) => state.finance.month;
export const selectMonthData = (state, month) =>
  state.finance.months[month] ?? NO_MONTH;
export const selectCategories = (state) =>
  state.finance.categories.items ?? NO_CATEGORIES;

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

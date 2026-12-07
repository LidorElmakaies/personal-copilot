import { RequireAuthNotice } from '../../account';
import { CATEGORIES, OCTOBER_ENTRIES, STATEMENT_CARDS } from '../mocks';
import { monthSummary } from '../utils/spending';
import FinanceScreen from './FinanceScreen';

export default {
  component: FinanceScreen,
  parameters: { layout: 'fullscreen', language: 'en' },
};

// The finance slice as the fake API leaves it after loading October (`month` and `categories` part
// may be changed), with your cards; a story in it is read-only.
const october = (part = {}) => ({
  entries: OCTOBER_ENTRIES.map(({ notSent, ...e }) => e),
  summary: monthSummary('2026-10', OCTOBER_ENTRIES, CATEGORIES),
  status: 'succeeded',
  error: null,
  refreshing: false,
  ...part,
});
const finance = (month, categories = { items: CATEGORIES }) => ({
  finance: {
    month: '2026-10',
    categories: { status: 'succeeded', error: null, ...categories },
    months: month ? { '2026-10': month } : {},
    cards: { status: 'succeeded', error: null, items: CARDS },
  },
});
const CARDS = STATEMENT_CARDS.map(({ last4, issuer }) => ({
  id: `card-${last4}`,
  cardLast4: last4,
  issuer: issuer ?? null,
  billingDay: 10,
  createdAt: '2026-10-27T00:00:00.000Z',
}));
const nothing = { entries: null, summary: null, refreshing: false };
const offline = { message: 'Network request failed', unreachable: true };

// October 2026 as on screen 1, loaded live from the fake API: the statement's banner, SpentCard, the
// entries, the +; ‹ goes to empty months (no banner there).
export const Default = {};
export const Hebrew = { parameters: { language: 'he' } };
// The first load on its way (the fake's "slow").
export const Loading = {
  parameters: {
    state: finance(
      { ...nothing, status: 'loading', error: null },
      {
        items: null,
        status: 'loading',
      },
    ),
  },
};
// Nothing loaded: the PC out of reach ("offline"), or an error ("fails") — both with Retry.
export const Unreachable = {
  parameters: {
    state: finance({ ...nothing, status: 'failed', error: offline }),
  },
};
export const Failed = {
  parameters: {
    state: finance({
      ...nothing,
      status: 'failed',
      error: { message: 'Internal server error', unreachable: false },
    }),
  },
};
// October on screen, the last refresh out of reach: the notice says you can still add.
export const RefreshUnreachable = {
  parameters: { state: finance(october({ status: 'failed', error: offline })) },
};
export const HebrewRefreshUnreachable = {
  parameters: {
    language: 'he',
    state: finance(october({ status: 'failed', error: offline })),
  },
};
export const HebrewUnreachable = {
  parameters: {
    language: 'he',
    state: finance({ ...nothing, status: 'failed', error: offline }),
  },
};

// Screen 9 — what the tab is to show logged out (not wired to the screen yet; B1).
export const LoggedOut = {
  render: () => (
    <RequireAuthNotice
      title="Finance"
      message="Your entries and receipts are kept on your PC, so they survive reinstalling the app. Log in to use them."
    />
  ),
};

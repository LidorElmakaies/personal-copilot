import { CATEGORIES, OCTOBER_ENTRIES, STATEMENT_CARDS, TODAY } from '../mocks';
import { monthSummary } from '../utils/spending';
import EntryScreen from './EntryScreen';

// The finance slice with October loaded, as the tab leaves it (read-only: Edit's Save doesn't stay).
const state = {
  finance: {
    month: '2026-10',
    categories: { items: CATEGORIES, status: 'succeeded', error: null },
    cards: {
      items: STATEMENT_CARDS.map(({ last4, issuer }) => ({
        id: `card-${last4}`,
        cardLast4: last4,
        issuer: issuer ?? null,
        billingDay: 10,
        createdAt: '2026-10-27T00:00:00.000Z',
      })),
      status: 'succeeded',
      error: null,
    },
    months: {
      '2026-10': {
        entries: OCTOBER_ENTRIES.map(({ notSent, ...e }) => e),
        summary: monthSummary('2026-10', OCTOBER_ENTRIES, CATEGORIES),
        status: 'succeeded',
        error: null,
        refreshing: false,
      },
    },
  },
};

export default {
  component: EntryScreen,
  parameters: { layout: 'fullscreen', language: 'en', state },
  args: {
    id: OCTOBER_ENTRIES.find(
      (e) => e.description === 'Weekly groceries' && e.occurredOn === TODAY,
    ).id,
  },
};

export const Default = {};
export const Hebrew = { parameters: { language: 'he' } };
export const Unknown = { args: { id: 'gone' } };

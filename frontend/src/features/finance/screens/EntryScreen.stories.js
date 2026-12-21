import { CATEGORIES, OCTOBER_ENTRIES, STATEMENT_CARDS, TODAY } from '../mocks';
import { localId, markRejected, queueCreate } from '../utils/outbox';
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
    outbox: [],
    sending: false,
    unreachable: false,
  },
};
// The canvas's "Dinner with Dana", saved while the PC was out of reach: waiting in the outbox.
const DANA = OCTOBER_ENTRIES.find((e) => e.notSent);
const notSent = {
  finance: {
    ...state.finance,
    outbox: queueCreate([], { ...DANA, clientId: 'dana' }),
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
// Not sent yet: its badge; Edit and Delete change what waits.
export const NotSent = {
  args: { id: localId('dana') },
  parameters: { state: notSent },
};
// Refused by the PC (artboard 37): paid by a card no longer yours — why, Edit it and Try again.
const refusedQueue = (() => {
  const q = queueCreate([], {
    ...DANA,
    clientId: 'dana',
    paidWith: 'card',
    cardLast4: '3388',
  });
  return markRejected(q, q[0], {
    message: 'cardLast4 is not one of your cards',
    status: 400,
  });
})();
const refused = { finance: { ...state.finance, outbox: refusedQueue } };
export const Refused = {
  args: { id: localId('dana') },
  parameters: { state: refused },
};
export const HebrewRefused = {
  args: { id: localId('dana') },
  parameters: { language: 'he', state: refused },
};
export const HebrewNotSent = {
  args: { id: localId('dana') },
  parameters: { language: 'he', state: notSent },
};

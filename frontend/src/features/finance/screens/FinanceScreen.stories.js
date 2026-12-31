import {
  CATEGORIES,
  OCTOBER_ENTRIES,
  STATEMENT_ANSWER,
  STATEMENT_CARDS,
  TODAY,
} from '../mocks';
import { markRejected, queueCreate } from '../utils/outbox';
import { markPhotoRejected, queueUpload } from '../utils/photoQueue';
import { monthSummary } from '../utils/spending';
import FinanceScreen from './FinanceScreen';
import { FinanceLoggedOut } from './FinanceTab';

export default {
  component: FinanceScreen,
  parameters: { layout: 'fullscreen', language: 'en' },
};

// The finance slice as the fake API leaves it after loading October (`month`, `categories` and the outbox
// part may be changed), with your cards and October's statement waiting; a story in it is read-only.
const october = (part = {}) => ({
  entries: OCTOBER_ENTRIES.map(({ notSent, ...e }) => e),
  summary: monthSummary('2026-10', OCTOBER_ENTRIES, CATEGORIES),
  status: 'succeeded',
  error: null,
  refreshing: false,
  ...part,
});
const finance = (
  month,
  categories = { items: CATEGORIES },
  outbox = { outbox: [], unreachable: false },
) => ({
  finance: {
    month: '2026-10',
    categories: { status: 'succeeded', error: null, ...categories },
    months: month ? { '2026-10': month } : {},
    cards: { status: 'succeeded', error: null, items: CARDS },
    sending: false,
    photoQueue: [],
    sendingPhotos: false,
    photoSending: null,
    images: {},
    statements: {},
    waiting: { items: [STATEMENT_ANSWER], status: 'succeeded', error: null },
    review: null,
    ...outbox,
  },
});
// The canvas's "Dinner with Dana" not sent yet: out of the server's October, waiting in the outbox.
const DANA = OCTOBER_ENTRIES.find((e) => e.notSent);
const sentOctober = () =>
  october({
    entries: OCTOBER_ENTRIES.filter((e) => !e.notSent).map(
      ({ notSent, ...e }) => e,
    ),
  });
const danaWaits = (unreachable) => ({
  outbox: queueCreate([], { ...DANA, clientId: 'dana' }),
  unreachable,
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
// Nothing loaded: the server out of reach ("offline"), or an error ("fails") — both with Retry.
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
// A Save the server didn't get: "not sent" on its row, and the notice says you can still add — or, the server
// answering again, counts what waits.
export const SavedUnreachable = {
  parameters: {
    state: finance(sentOctober(), undefined, danaWaits(true)),
  },
};
export const Waiting = {
  parameters: {
    state: finance(sentOctober(), undefined, danaWaits(false)),
  },
};
export const HebrewWaiting = {
  parameters: {
    language: 'he',
    state: finance(sentOctober(), undefined, danaWaits(false)),
  },
};
// The server refused a Save (artboard 36): Coffee by a card no longer yours — "not saved", and its own notice.
const coffeeRefused = () => {
  const outbox = queueCreate([], {
    clientId: 'coffee',
    occurredOn: '2026-10-27',
    amountAgorot: 2500,
    direction: 'expense',
    categoryId: DANA.categoryId,
    paidWith: 'card',
    cardLast4: '3388',
    description: 'Coffee',
  });
  return {
    outbox: markRejected(outbox, outbox[0], {
      message: 'cardLast4 is not one of your cards',
      status: 400,
    }),
    unreachable: false,
  };
};
export const Refused = {
  parameters: { state: finance(sentOctober(), undefined, coffeeRefused()) },
};
export const HebrewRefused = {
  parameters: {
    language: 'he',
    state: finance(sentOctober(), undefined, coffeeRefused()),
  },
};
export const HebrewUnreachable = {
  parameters: {
    language: 'he',
    state: finance({ ...nothing, status: 'failed', error: offline }),
  },
};

// Screen 9 — the tab logged out (FinanceTab).
export const LoggedOut = { render: () => <FinanceLoggedOut /> };
export const HebrewLoggedOut = {
  parameters: { language: 'he' },
  render: () => <FinanceLoggedOut />,
};
// The server refused the session (the refresh token): why, above the same view.
export const SessionEnded = {
  parameters: {
    state: { auth: { accessToken: null, notice: 'auth.sessionEnded' } },
  },
  render: () => <FinanceLoggedOut />,
};

// Photos still to go on today's groceries (artboard 37): its row says "3 pics · 1 wait · 1 fail".
const GROCERIES = OCTOBER_ENTRIES.find(
  (e) => e.description === 'Weekly groceries' && e.occurredOn === TODAY,
).id;
const photosToGo = {
  outbox: [],
  unreachable: true,
  photoQueue: markPhotoRejected(
    ['photo-w', 'photo-r'].reduce(
      (q, id) =>
        queueUpload(q, { id, entryId: GROCERIES, uri: `file:///${id}.jpg` }),
      [],
    ),
    'photo-r',
    { message: 'File too large', status: 413 },
  ),
};
export const PhotosStillToGo = {
  parameters: { state: finance(sentOctober(), undefined, photosToGo) },
};
export const HebrewPhotosStillToGo = {
  parameters: {
    language: 'he',
    state: finance(sentOctober(), undefined, photosToGo),
  },
};

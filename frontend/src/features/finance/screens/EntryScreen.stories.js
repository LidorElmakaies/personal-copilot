import { Image } from 'react-native';
import {
  CATEGORIES,
  EXAMPLE_PHOTOS,
  OCTOBER_ENTRIES,
  STATEMENT_CARDS,
  TODAY,
} from '../mocks';
import { localId, markRejected, queueCreate } from '../utils/outbox';
import { markPhotoRejected, queueUpload } from '../utils/photoQueue';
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
    photoQueue: [],
    sendingPhotos: false,
    photoSending: null,
    // The example receipts as the server's photos.
    images: {
      'attachment-01': EXAMPLE_PHOTOS[0].source,
      'attachment-02': EXAMPLE_PHOTOS[1].source,
    },
  },
};
// The canvas's "Dinner with Dana", saved while the server was out of reach: waiting in the outbox.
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
// Refused by the server (artboard 37): paid by a card no longer yours — why, Edit it and Try again.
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

// Photos from the phone in the queue (artboards 36–37): one going up (60%), or — the server out of
// reach — one waiting and one it refused (Try again). The X asks first, sent or not.
const GROCERIES = OCTOBER_ENTRIES.find(
  (e) => e.description === 'Weekly groceries' && e.occurredOn === TODAY,
).id;
const fileOf = (i) => Image.resolveAssetSource(EXAMPLE_PHOTOS[i].source).uri;
const sendingState = {
  finance: {
    ...state.finance,
    photoQueue: queueUpload([], {
      id: 'photo-s',
      entryId: GROCERIES,
      uri: fileOf(2),
    }),
    sendingPhotos: true,
    photoSending: { id: 'photo-s', progress: 0.6 },
  },
};
const waitingState = {
  finance: {
    ...state.finance,
    unreachable: true,
    photoQueue: markPhotoRejected(
      [
        { id: 'photo-w', uri: fileOf(2) },
        { id: 'photo-r', uri: fileOf(3) },
      ].reduce((q, p) => queueUpload(q, { ...p, entryId: GROCERIES }), []),
      'photo-r',
      { message: 'File too large', status: 413 },
    ),
  },
};
export const PhotosSending = { parameters: { state: sendingState } };
export const PhotosWaiting = { parameters: { state: waitingState } };
export const HebrewPhotosSending = {
  parameters: { state: sendingState, language: 'he' },
};
export const HebrewPhotosWaiting = {
  parameters: { state: waitingState, language: 'he' },
};

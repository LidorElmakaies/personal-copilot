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
  shrinkPhoto,
} from '../../../shared/device/photoPickerService';
import {
  XLSX,
  pickDocument,
} from '../../../shared/device/documentPickerService';
import { dropPhoto, keepPhoto } from '../../../shared/device/photoStore';
import { isUnreachable } from '../../../shared/http/apiError';
import { getUserFromToken } from '../../../shared/utils/jwt';
import api from '../services/api';
import { monthKey, monthOf } from '../utils/days';
import { newClientId } from '../utils/entry';
import {
  afterSent,
  clientIdOf,
  isLocalId,
  itemFor,
  localEntry,
  localId,
  markRejected,
  overlayMonth,
  queueCreate,
  queueDelete,
  queueUpdate,
  retryItem,
  shownEntry,
  toSend,
} from '../utils/outbox';
import {
  entryPhotos,
  markPhotoRejected,
  nextToSend,
  queueRemoval,
  queueUpload,
  renameEntry,
  retryPhotoItem,
  withoutItem,
  withPhotoCounts,
} from '../utils/photoQueue';
import { summaryTotals } from '../utils/spending';
import { answerLine, confirmLine, rejectLine } from '../utils/statement';
import { today } from '../utils/today';

// The Finance tab's data from the API (services/api.js): the month shown, each
// month's entries and summary, the categories, your cards. Persisted (the store's finance config): the outbox
// and the photo queue (utils/outbox.js, utils/photoQueue.js: changes the server didn't get), the reminders'
// switch and time, a copy of your cards for the statement-day reminders, and your categories and cards, so an
// entry can be added with the server out of reach; the rest the API keeps. All of it is one account's (`owner`).
// A failed call's `error` is `{ message, unreachable }` — unreachable: the server never answered.

const userOf = (getState) =>
  getUserFromToken(getState().auth?.accessToken)?.id ?? null;

// api's functions for whoever is logged in, without their token argument. An answer that comes after the account
// changed is nobody's: it rejects, so one account's data never shows, or is queued, as another's.
const server = (getState) =>
  new Proxy(api, {
    get:
      (_, name) =>
      async (...args) => {
        const user = userOf(getState);
        const check = () => {
          if (userOf(getState) !== user) throw new Error('The account changed');
        };
        try {
          return await api[name](getState().auth?.accessToken ?? null, ...args);
        } finally {
          check();
        }
      },
  });

// Not about what was sent, so it's sent again later: a server error, a login that ended, too many calls.
const isForLater = (error) =>
  !(error.status < 500) || [401, 408, 429].includes(error.status);
const failure = (error) => ({
  message: error.message,
  unreachable: isUnreachable(error),
});

// Camera / Gallery under an entry's photos (`PhotosField`'s `pickPhotos`): each picked photo shrunk at
// once (~1600 px JPEG, no EXIF — before anything else sees it), one at a time (each decode is large);
// resolves `[{ id, source: { uri }, width, height }]` in the order picked (`[]` when cancelled; one that
// couldn't be shrunk is left out); rejects `{ denied: true }` when the camera permission is refused.
// Nothing kept in the store — the sheet holds them until Save.
export const pickPhotos = createAsyncThunk(
  'finance/pickPhotos',
  async (source, { rejectWithValue }) => {
    let picked;
    try {
      picked = await pickFromDevice(source);
    } catch (error) {
      if (error instanceof CameraDeniedError) {
        return rejectWithValue({ denied: true });
      }
      throw error;
    }
    const photos = [];
    for (const { uri } of picked) {
      try {
        const shrunk = await shrinkPhoto(uri);
        photos.push({
          id: `photo-${newClientId()}`,
          source: { uri: shrunk.uri },
          width: shrunk.width,
          height: shrunk.height,
        });
      } catch {
        // Not readable as an image, or too large to decode: left out.
      }
    }
    return photos;
  },
);

// The refused camera's notice: Open settings (artboards 34–35).
export const openCameraSettings = createAsyncThunk(
  'finance/openCameraSettings',
  async () => {
    await openSettings();
  },
);

// Screen 4's Choose file…: Android's file picker, a .xlsx; resolves `{ uri, name, mimeType, size }`, or
// null when cancelled. Nothing kept in the store — the screen holds it until Check.
export const pickStatementFile = createAsyncThunk(
  'finance/pickStatementFile',
  () => pickDocument([XLSX]),
);

// Screen 4's Check statement: `{ cardLast4, file }` or `{ cardLast4, text, declaredTotalAgorot }`. Resolves
// `{ id }` — read in the background, screen 5 follows it; rejects with `{ message, unreachable, status }`.
export const uploadStatement = createAsyncThunk(
  'finance/uploadStatement',
  async (statement, { getState, rejectWithValue }) => {
    try {
      return await server(getState).uploadStatement(statement);
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
);

// Screen 5 polls it while it's read: its status, error and counts into `statements[id]`. Rejects with
// `{ message, unreachable, status }`.
export const fetchStatement = createAsyncThunk(
  'finance/fetchStatement',
  async (id, { getState, rejectWithValue }) => {
    try {
      return await server(getState).getStatement(id);
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
  {
    // One ask at a time: a slow server isn't asked again before it answers.
    condition: (id, { getState }) =>
      getState().finance.statements[id]?.status !== 'loading',
  },
);

// Try again after the LLM was out of reach: the kept statement is read again from the start.
export const retryStatement = createAsyncThunk(
  'finance/retryStatement',
  async (id, { getState, dispatch, rejectWithValue }) => {
    try {
      await server(getState).retryStatement(id);
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
    await dispatch(fetchStatement(id)); // read again: screen 5 polls it from here
    return id;
  },
);

// The statements waiting for review (the tab's banner), newest first — asked whenever the tab shows; the
// phone keeps no statement ids.
export const fetchWaitingStatements = createAsyncThunk(
  'finance/fetchWaitingStatements',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await server(getState).listStatements({
        status: 'needs_review',
      });
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  },
  {
    condition: (_, { getState }) =>
      getState().finance.waiting.status !== 'loading',
  },
);

// Screen 6 opened: the statement (its counts, card and month) and its charges still to answer, with the
// entries their suggestions name — `review`.
export const fetchReview = createAsyncThunk(
  'finance/fetchReview',
  async (id, { getState, rejectWithValue }) => {
    try {
      const [statement, { lines, entries }] = await Promise.all([
        server(getState).getStatement(id),
        server(getState).getToReview(id),
      ]);
      return { statement, lines, entries };
    } catch (error) {
      return rejectWithValue(failure(error));
    }
  },
);

// The months holding these entries, asked again: a charge's answer or match changed them.
const refetchEntries = (dispatch, getState, ids) =>
  refetchMonths(
    dispatch,
    getState,
    ids.map((id) => monthHolding(getState().finance, id)),
  );

// "Yes, that's my entry" (`{ lineId, entryId }`). Rejects with `{ message, unreachable }`.
export const confirmCharge = createAsyncThunk(
  'finance/confirmCharge',
  async ({ lineId, entryId }, { getState, dispatch, rejectWithValue }) => {
    try {
      await server(getState).confirmLine(lineId, entryId);
    } catch (error) {
      return rejectWithValue(failure(error));
    }
    refetchEntries(dispatch, getState, [entryId]);
    return { lineId, entryId };
  },
);

// "Neither": the charge goes on the not-reported list, for good.
export const rejectCharge = createAsyncThunk(
  'finance/rejectCharge',
  async (lineId, { getState, rejectWithValue }) => {
    try {
      await server(getState).rejectLine(lineId);
    } catch (error) {
      return rejectWithValue(failure(error));
    }
    return lineId;
  },
);

// The answer sheet's Save (`{ lineId, fields, photos }`, fields with the sheet's clientId): the server makes
// the entry from the charge, what it was for and its category; its photos are queued behind it. Not
// queued when the server is out of reach — rejects with `{ message, unreachable }` and the sheet says so.
export const answerCharge = createAsyncThunk(
  'finance/answerCharge',
  async (
    { lineId, fields, photos = [] },
    { getState, dispatch, rejectWithValue },
  ) => {
    const { clientId, description, categoryId } = fields;
    let entry;
    try {
      ({ entry } = await server(getState).answerLine(lineId, {
        clientId,
        description,
        categoryId,
      }));
    } catch (error) {
      return rejectWithValue(failure(error));
    }
    refetchMonths(dispatch, getState, [entry.occurredOn.slice(0, 7)]);
    if (photos.length > 0) {
      await dispatch(changePhotos({ entryId: entry.id, photos }));
    }
    return { lineId, entry };
  },
);

export const fetchCategories = createAsyncThunk(
  'finance/fetchCategories',
  async (_, { getState, rejectWithValue }) => {
    try {
      return await server(getState).listCategories(getState().language?.code);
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
      return await server(getState).listCards();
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
      return await server(getState).createCategory(
        fields,
        getState().language?.code,
      );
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
      return await server(getState).createCard({ cardLast4 });
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
);

// A card's billing day (Finance settings' stepper, every tap): shown at once, put back if the server says no.
// `{ id, billingDay, was }`; rejects with `{ message, unreachable, status }`.
export const setBillingDay = createAsyncThunk(
  'finance/setBillingDay',
  async ({ id, billingDay }, { getState, rejectWithValue }) => {
    try {
      return await server(getState).updateCard(id, { billingDay });
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
);

// Remove card (its entries keep their digits); rejects with `{ message, unreachable, status }`.
export const removeCard = createAsyncThunk(
  'finance/removeCard',
  async (id, { getState, rejectWithValue }) => {
    try {
      await server(getState).deleteCard(id);
      return id;
    } catch (error) {
      return rejectWithValue({ ...failure(error), status: error.status });
    }
  },
);

// The categories screen: `{ id, changes: { name?, icon?, archived? } }` — rename, archive, Restore; resolves
// to the category, rejects with `{ message, unreachable, status }` (409: an active one has the name).
export const updateCategory = createAsyncThunk(
  'finance/updateCategory',
  async ({ id, changes }, { getState, rejectWithValue }) => {
    try {
      return await server(getState).updateCategory(id, changes);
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
        server(getState).listEntries(month),
        server(getState).getSummary(month),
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
// the server's. The server not answering: it waits in the outbox (fulfilled, `meta.queued`, `notSent`).
// Rejects with `{ message, unreachable: false }` — the sheet stays open and says so.
export const createEntry = createAsyncThunk(
  'finance/createEntry',
  async (fields, { getState, dispatch, rejectWithValue, fulfillWithValue }) => {
    let entry;
    try {
      entry = await server(getState).createEntry(fields);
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
// its changes reach the server in order; then the outbox is sent.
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
      entry = await server(getState).updateEntry(id, changes);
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
      forgetPhotosOf(dispatch, getState, id);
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
      await server(getState).deleteEntry(id);
    } catch (error) {
      if (!isUnreachable(error)) return rejectWithValue(failure(error));
      return queue(false);
    }
    forgetPhotosOf(dispatch, getState, id);
    refetchMonths(dispatch, getState, [was]);
    dispatch(fetchCards());
    return id;
  },
);

// One outbox item to the server: a create's or update's answer, or null (a delete).
const sendItem = (getState, item) => {
  if (item.kind === 'create') return server(getState).createEntry(item.fields);
  if (item.kind === 'update')
    return server(getState).updateEntry(item.key, item.changes);
  return server(getState)
    .deleteEntry(item.key)
    .then(() => null);
};

// The outbox to the server (OutboxSender: on start, back in the foreground, every minute), oldest first, one
// at a time — never twice: one send at a time, a create carries its clientId, an edit made while its item
// was on its way is sent again (utils/outbox.js's `rev`). Stops at the first the server doesn't answer, or a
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
        if (isForLater(error)) break;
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
    dispatch(sendPhotos()); // a new entry's photos ride behind it
    return sent;
  },
  {
    condition: (_, { getState }) => {
      const { outbox, sending, owner } = getState().finance;
      return (
        !sending && toSend(outbox).length > 0 && owner === userOf(getState)
      );
    },
  },
);

// ---- photos ----

// An entry's photos as shown — the queue's uploads only by id, so `entryId` may be `local-<clientId>`.
const shownEntryId = (getState, entryId) =>
  selectEntry(getState(), entryId)?.id ?? entryId;

// A deleted entry's photos still to go: dropped, their kept files too.
function forgetPhotosOf(dispatch, getState, id) {
  const entryId = shownEntryId(getState, id);
  getState()
    .finance.photoQueue.filter(
      (i) => i.entryId === entryId && i.kind === 'upload',
    )
    .forEach((i) => dropPhoto(i.uri).catch(() => {}));
  dispatch(entryPhotosDropped(entryId));
}

// An entry's photos changed: `photos` is the list wanted, as PhotosField hands it (quick add's and the edit
// sheet's Save, Camera / Gallery and the X on the entry screen). New ones are kept in the app's storage and
// queued; a removed one of the server's is queued to delete, one not sent yet is simply dropped (one on
// its way is deleted once it's there). Then the queue is sent.
export const changePhotos = createAsyncThunk(
  'finance/changePhotos',
  async ({ entryId, photos }, { getState, dispatch }) => {
    const id = shownEntryId(getState, entryId);
    const shown = selectEntryPhotos(getState(), id);
    const wanted = new Set(photos.map((p) => p.id));
    const had = new Set(shown.map((p) => p.id));
    for (const photo of shown.filter((p) => !wanted.has(p.id))) {
      if (photo.attachmentId) {
        dispatch(
          photoRemovalQueued({ entryId: id, attachmentId: photo.attachmentId }),
        );
      } else {
        const item = getState().finance.photoQueue.find(
          (i) => i.id === photo.id,
        );
        dispatch(photoDropped(photo.id));
        if (item) await dropPhoto(item.uri).catch(() => {});
      }
    }
    for (const photo of photos.filter((p) => !had.has(p.id))) {
      try {
        const uri = await keepPhoto(photo.source.uri, `${photo.id}.jpg`);
        dispatch(photoUploadQueued({ id: photo.id, entryId: id, uri }));
      } catch {
        // Its file is gone (the cache emptied meanwhile): nothing to send.
      }
    }
    dispatch(sendPhotos());
  },
);

// The photo queue to the server, oldest first, one at a time (each upload's progress shown), after
// the outbox: an upload of an entry not on the server yet waits for it. Stops where sendOutbox stops;
// a 404 (its entry or photo gone) is done; another 4xx refuses an upload (Try again, or its X) — a refused
// delete is let go (the photo shows again). Then the months it changed are asked again.
export const sendPhotos = createAsyncThunk(
  'finance/sendPhotos',
  async (_, { getState, dispatch }) => {
    const tried = new Set();
    const entryIds = new Set();
    const queued = (item) =>
      getState().finance.photoQueue.some((i) => i.id === item.id);
    for (;;) {
      const item = nextToSend(getState().finance.photoQueue, tried);
      if (!item) break;
      tried.add(item.id);
      try {
        if (item.kind === 'upload') {
          dispatch(photoProgress({ id: item.id, progress: 0 }));
          let percent = 0; // one dispatch a whole percent
          const { id: attachmentId } = await server(getState).uploadAttachment(
            item.entryId,
            { uri: item.uri, name: `${item.id}.jpg`, mimeType: 'image/jpeg' },
            (progress) => {
              if (Math.floor(progress * 100) === percent) return;
              percent = Math.floor(progress * 100);
              dispatch(photoProgress({ id: item.id, progress }));
            },
          );
          // Its X was pressed on the way: deleted now it's there.
          dispatch(
            photoUploaded({ item, attachmentId, removed: !queued(item) }),
          );
          await dropPhoto(item.uri).catch(() => {});
        } else {
          await server(getState).deleteAttachment(item.attachmentId);
          dispatch(photoRemoved(item));
        }
        entryIds.add(item.entryId);
      } catch (error) {
        dispatch(photoProgress(null));
        if (item.kind === 'upload' && !queued(item)) continue; // removed on the way
        if (isUnreachable(error)) {
          dispatch(pcUnreached());
          break;
        }
        if (isForLater(error)) break;
        if (error.status === 404 || item.kind === 'delete') {
          dispatch(photoDropped(item.id));
          if (item.kind === 'upload') await dropPhoto(item.uri).catch(() => {});
        } else {
          dispatch(
            photoRejected({
              id: item.id,
              rejected: { message: error.message, status: error.status },
            }),
          );
        }
      }
    }
    const months = [...entryIds].map((id) =>
      monthHolding(getState().finance, id),
    );
    refetchMonths(dispatch, getState, months);
  },
  {
    condition: (_, { getState }) => {
      const { photoQueue, sendingPhotos, owner } = getState().finance;
      return (
        !sendingPhotos &&
        !!nextToSend(photoQueue, new Set()) &&
        owner === userOf(getState)
      );
    },
  },
);

// Try again on a photo the server refused.
export const retryPhoto = (id) => (dispatch) => {
  dispatch(photoRetried(id));
  return dispatch(sendPhotos());
};

// The server's photos an <Image> shows (`attachmentImage`), each asked once.
export const loadPhotoImages = createAsyncThunk(
  'finance/loadPhotoImages',
  async (ids, { getState, dispatch }) => {
    for (const id of ids) {
      if (getState().finance.images[id]) continue;
      try {
        const source = await server(getState).attachmentImage(id);
        dispatch(photoImageLoaded({ id, source }));
      } catch {
        // Not there (any more): its tile keeps its icon.
      }
    }
  },
);

// Try again on an entry the server refused (L4.3): it goes again as it is, now. Refused again, it stays so.
export const retryEntry = (id) => (dispatch) => {
  dispatch(outboxRetried(id));
  return dispatch(sendOutbox());
};

// The tab opened, or Retry: the shown month, and the categories unless they're here.
export const loadFinance = () => (dispatch, getState) => {
  const { month, categories, cards } = getState().finance;
  if (categories.status !== 'succeeded') dispatch(fetchCategories());
  if (cards.status !== 'succeeded') dispatch(fetchCards());
  dispatch(fetchWaitingStatements());
  return dispatch(fetchMonth({ month }));
};

// Pulled down: all again.
export const refreshFinance = () => (dispatch, getState) => {
  dispatch(fetchCategories());
  dispatch(fetchCards());
  dispatch(fetchWaitingStatements());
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

// A photo now on the server (or gone from it): into (out of) its entry wherever it shows — a loaded month,
// or the outbox's copy of it.
function eachShownEntry(state, entryId, change) {
  Object.values(state.months).forEach((month) =>
    month.entries?.filter((e) => e.id === entryId).forEach(change),
  );
  state.outbox
    .filter((i) => i.entry?.id === entryId)
    .forEach((i) => change(i.entry));
}

// The reminders' copy of your cards, after any change to them.
const syncReminderCards = (state) => {
  if (!state.cards.items) return;
  state.reminderCards = state.cards.items.map(
    ({ cardLast4, issuer, billingDay }) => ({
      cardLast4,
      issuer: issuer ?? null,
      billingDay,
    }),
  );
};

const initialState = () => ({
  month: monthKey(monthOf(today())), // 'YYYY-MM'
  // Whose data this is: a user id, or null (logged out). Persisted, as is what the others left unsent.
  owner: null,
  parked: {}, // user id → { outbox, photoQueue }
  categories: { items: null, status: 'idle', error: null },
  cards: { items: null, status: 'idle', error: null },
  // By month: { entries, summary, status: 'loading' | 'succeeded' | 'failed', error, refreshing }.
  months: {},
  outbox: [], // persisted — utils/outbox.js
  sending: false,
  photoQueue: [], // persisted — utils/photoQueue.js
  sendingPhotos: false,
  photoSending: null, // the upload on its way: { id, progress 0..1 }
  images: {}, // the server's photos: attachment id → what an <Image> loads
  // Statements being read (screen 5): id → { item, status, error }.
  statements: {},
  waiting: { items: null, status: 'idle', error: null }, // needs_review, newest first
  // Screen 6's statement: { id, statement, lines (still to answer), entries (their suggestions'), status,
  // error, confirmed, answered (Yes and answers given here, for MonthClosed) } — or null.
  review: null,
  // The server didn't answer the last change or send (ConnectionNotice); any answer clears it.
  unreachable: false,
  // Persisted: the statement-day reminders' one switch and time, for all your cards — the phone schedules them.
  reminderSettings: { enabled: true, hour: 21, minute: 0 },
  // Persisted: `[{ cardLast4, issuer, billingDay }]`, a copy of the server's cards refreshed whenever they change
  // here, so the phone plans the statement-day reminders with the app closed.
  reminderCards: [],
});

const financeSlice = createSlice({
  name: 'finance',
  initialState,
  reducers: {
    // Someone logged in, out, or as someone else (a user id, or null). What the last one didn't send waits for them;
    // the rest starts afresh, but the reminders, which are the phone's.
    accountChanged(state, action) {
      const user = action.payload;
      if (user === state.owner) return state;
      const parked = { ...state.parked };
      if (state.owner && state.outbox.length + state.photoQueue.length > 0) {
        parked[state.owner] = {
          outbox: state.outbox,
          photoQueue: state.photoQueue,
        };
      }
      const mine = parked[user] ?? { outbox: [], photoQueue: [] };
      delete parked[user];
      return {
        ...initialState(),
        ...mine,
        parked,
        owner: user,
        sending: state.sending,
        sendingPhotos: state.sendingPhotos,
        reminderSettings: state.reminderSettings,
        reminderCards: state.reminderCards,
      };
    },
    // `{ enabled?, hour?, minute? }`.
    reminderSettingsChanged(state, action) {
      Object.assign(state.reminderSettings, action.payload);
    },
    monthShown(state, action) {
      state.month = action.payload;
    },
    // Queued after the server didn't answer — or behind a change already waiting (`behind: true`).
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
    // The server took `sent`; `entry` is its answer (null: a delete, or an edit of one already gone).
    outboxSent(state, action) {
      const { sent, entry } = action.payload;
      state.outbox = afterSent(state.outbox, sent, entry);
      state.unreachable = false;
      if (sent.kind === 'create' && entry) {
        state.photoQueue = renameEntry(
          state.photoQueue,
          localId(sent.key),
          entry.id,
        );
      }
      if (sent.kind === 'create') addEntry(state, entry);
      else if (entry) placeEntry(state, entry);
      else removeEntry(state, sent.key);
    },
    outboxRejected(state, action) {
      const { sent, rejected } = action.payload;
      state.outbox = markRejected(state.outbox, sent, rejected);
      state.unreachable = false;
    },
    photoUploadQueued(state, action) {
      state.photoQueue = queueUpload(state.photoQueue, action.payload);
    },
    photoRemovalQueued(state, action) {
      state.photoQueue = queueRemoval(state.photoQueue, action.payload);
    },
    photoDropped(state, action) {
      state.photoQueue = withoutItem(state.photoQueue, action.payload);
      if (state.photoSending?.id === action.payload) state.photoSending = null;
    },
    entryPhotosDropped(state, action) {
      state.photoQueue = state.photoQueue.filter(
        (i) => i.entryId !== action.payload,
      );
    },
    photoProgress(state, action) {
      state.photoSending = action.payload;
    },
    // `removed`: its X was pressed on the way — its delete is queued instead.
    photoUploaded(state, action) {
      const { item, attachmentId, removed } = action.payload;
      state.photoQueue = withoutItem(state.photoQueue, item.id);
      state.photoSending = null;
      state.unreachable = false;
      eachShownEntry(state, item.entryId, (e) => {
        if (!e.attachmentIds.includes(attachmentId))
          e.attachmentIds.push(attachmentId);
      });
      if (removed) {
        state.photoQueue = queueRemoval(state.photoQueue, {
          entryId: item.entryId,
          attachmentId,
        });
      }
    },
    photoRemoved(state, action) {
      const { id, entryId, attachmentId } = action.payload;
      state.photoQueue = withoutItem(state.photoQueue, id);
      state.unreachable = false;
      eachShownEntry(state, entryId, (e) => {
        e.attachmentIds = e.attachmentIds.filter((a) => a !== attachmentId);
      });
      delete state.images[attachmentId];
    },
    photoRejected(state, action) {
      const { id, rejected } = action.payload;
      state.photoQueue = markPhotoRejected(state.photoQueue, id, rejected);
      state.unreachable = false;
    },
    photoRetried(state, action) {
      state.photoQueue = retryPhotoItem(state.photoQueue, action.payload);
    },
    photoImageLoaded(state, action) {
      state.images[action.payload.id] = action.payload.source;
    },
  },
  extraReducers: (builder) => {
    builder
      // The account feature's deleteAccount: nobody is left to send these for.
      .addCase('auth/deleteAccount/fulfilled', (state) => {
        state.outbox = [];
        state.photoQueue = [];
      })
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
        syncReminderCards(state);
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
        syncReminderCards(state);
      })
      .addCase(setBillingDay.pending, (state, action) => {
        const { id, billingDay } = action.meta.arg;
        const card = state.cards.items?.find((c) => c.id === id);
        if (card) card.billingDay = billingDay;
      })
      .addCase(setBillingDay.rejected, (state, action) => {
        const { id, billingDay, was } = action.meta.arg;
        const card = state.cards.items?.find((c) => c.id === id);
        // Only if no later tap has moved it since.
        if (card && card.billingDay === billingDay) card.billingDay = was;
      })
      .addCase(setBillingDay.fulfilled, syncReminderCards)
      .addCase(removeCard.fulfilled, (state, action) => {
        state.cards.items = state.cards.items?.filter(
          (c) => c.id !== action.payload,
        );
        syncReminderCards(state);
      })
      .addCase(updateCategory.fulfilled, (state, action) => {
        state.categories.items = state.categories.items?.map((c) =>
          c.id === action.payload.id ? action.payload : c,
        );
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
      .addCase(sendPhotos.pending, (state) => {
        state.sendingPhotos = true;
      })
      .addCase(sendPhotos.fulfilled, (state) => {
        state.sendingPhotos = false;
        state.photoSending = null;
      })
      .addCase(sendPhotos.rejected, (state) => {
        state.sendingPhotos = false;
        state.photoSending = null;
      })
      .addCase(fetchStatement.pending, (state, action) => {
        const id = action.meta.arg;
        state.statements[id] = {
          item: state.statements[id]?.item ?? null,
          status: 'loading',
          error: null,
        };
      })
      .addCase(fetchStatement.fulfilled, (state, action) => {
        state.statements[action.meta.arg] = {
          item: action.payload,
          status: 'succeeded',
          error: null,
        };
      })
      .addCase(fetchStatement.rejected, (state, action) => {
        const was = state.statements[action.meta.arg];
        state.statements[action.meta.arg] = {
          item: was?.item ?? null,
          status: 'failed',
          error: action.payload ?? failure(action.error),
        };
      })
      .addCase(fetchWaitingStatements.pending, (state) => {
        state.waiting.status = 'loading';
        state.waiting.error = null;
      })
      .addCase(fetchWaitingStatements.fulfilled, (state, action) => {
        state.waiting = {
          items: action.payload,
          status: 'succeeded',
          error: null,
        };
      })
      .addCase(fetchWaitingStatements.rejected, (state, action) => {
        state.waiting.status = 'failed'; // the banner stays as it was
        state.waiting.error = action.payload ?? failure(action.error);
      })
      .addCase(fetchReview.pending, (state, action) => {
        const id = action.meta.arg;
        const same = state.review?.id === id ? state.review : null;
        state.review = {
          id,
          statement: same?.statement ?? null,
          lines: same?.lines ?? null,
          entries: same?.entries ?? [],
          status: 'loading',
          error: null,
          confirmed: 0,
          answered: 0,
        };
      })
      .addCase(fetchReview.fulfilled, (state, action) => {
        if (state.review?.id !== action.meta.arg) return;
        Object.assign(state.review, action.payload, {
          status: 'succeeded',
          error: null,
        });
      })
      .addCase(fetchReview.rejected, (state, action) => {
        if (state.review?.id !== action.meta.arg) return;
        state.review.status = 'failed';
        state.review.error = action.payload ?? failure(action.error);
      })
      .addCase(confirmCharge.fulfilled, (state, action) => {
        const { lineId, entryId } = action.payload;
        if (!state.review?.lines) return;
        state.review.lines = confirmLine(state.review.lines, lineId, entryId);
        state.review.confirmed += 1;
      })
      .addCase(rejectCharge.fulfilled, (state, action) => {
        if (!state.review?.lines) return;
        state.review.lines = rejectLine(state.review.lines, action.payload);
      })
      .addCase(answerCharge.fulfilled, (state, action) => {
        if (!state.review?.lines) return;
        state.review.lines = answerLine(
          state.review.lines,
          action.payload.lineId,
        );
        state.review.answered += 1;
      })
      .addCase(fetchMonth.rejected, (state, action) => {
        const month = state.months[action.meta.arg.month];
        if (!month) return;
        month.status = 'failed';
        month.error = action.payload ?? failure(action.error);
        month.refreshing = false;
      })
      // The server answered: it's reachable again.
      .addMatcher(
        isFulfilled(
          fetchMonth,
          fetchCategories,
          fetchCards,
          createEntry,
          updateEntry,
          deleteEntry,
          addCard,
          setBillingDay,
          removeCard,
          createCategory,
          updateCategory,
        ),
        (state, action) => {
          if (!action.meta.queued) state.unreachable = false;
        },
      );
  },
});

export const {
  accountChanged,
  reminderSettingsChanged,
  monthShown,
  createQueued,
  updateQueued,
  deleteQueued,
  outboxSent,
  outboxRejected,
  pcUnreached,
  outboxRetried,
  photoUploadQueued,
  photoRemovalQueued,
  photoDropped,
  entryPhotosDropped,
  photoProgress,
  photoUploaded,
  photoRemoved,
  photoRejected,
  photoRetried,
  photoImageLoaded,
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

// A month as shown: the server's, with the outbox laid over it (utils/outbox.js's overlayMonth), and each
// entry with photos queued counting them (`photoCounts` — the row's "2 pics · 1 wait · 1 fail").
export const selectMonthData = createSelector(
  [
    (state, month) => state.finance.months[month] ?? NO_MONTH,
    (state) => state.finance.outbox,
    (state) => state.finance.categories.items,
    (state, month) => month,
    (state) => state.finance.photoQueue,
  ],
  (data, outbox, categories, month, photoQueue) => {
    const shown = overlayMonth(data, outbox, month, categories);
    const entries = withPhotoCounts(shown.entries, photoQueue);
    return entries === shown.entries ? shown : { ...shown, entries };
  },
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

// An entry's photos as shown (EntryScreen): the server's, then those from the phone with their state.
export const selectEntryPhotos = createSelector(
  [
    (state, id) => selectEntry(state, id)?.id ?? id,
    (state, id) => selectEntry(state, id)?.attachmentIds,
    (state) => state.finance.photoQueue,
    (state) => state.finance.photoSending,
    (state) => state.finance.images,
  ],
  entryPhotos,
);

// ConnectionNotice: whether the server answers (the last change or send, and the shown month's last load), how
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

// The tab's banner: the newest statement waiting for review, or null.
export const selectWaitingStatement = (state) =>
  state.finance.waiting.items?.[0] ?? null;

// Screen 5's statement: `{ item, status, error }` (item null until it first answers).
const NO_STATEMENT = { item: null, status: 'idle', error: null };
export const selectStatement = (state, id) =>
  state.finance.statements[id] ?? NO_STATEMENT;

// Screen 6's statement, or null when another (or none) is loaded.
export const selectReview = (state, id) =>
  state.finance.review?.id === id ? state.finance.review : null;

// Finance settings' cards: `[{ id, cardLast4, issuer, billingDay }]`, or null until they load.
export const selectCardList = (state) => state.finance.cards.items;

// The one switch and time for every Finance reminder: `{ enabled, hour, minute }`.
export const selectReminderSettings = (state) => state.finance.reminderSettings;

// A card's issuer (MAX…) from your cards, or null.
export const selectIssuer = (state, cardLast4) =>
  state.finance.cards.items?.find((c) => c.cardLast4 === cardLast4)?.issuer ??
  null;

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

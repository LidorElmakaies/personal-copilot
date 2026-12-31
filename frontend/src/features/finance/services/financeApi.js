import { URLS } from '../../../shared/config/urls';
import {
  authorizedFetch,
  authorizedUpload,
} from '../../../shared/http/httpClient';

// Finance's routes through Gateway (the plan's README §6), one function each: the contract
// financeApi.fake.js answers exactly like. No Redux — thunks pass the token. Errors are
// authorizedFetch's: an Error with `status`, or a TypeError when the server never answered
// (`isUnreachable`). api.js picks this or the fake, area by area (Phase B). Both pass financeApi.contract.spec.js.

/**
 * A month: `'YYYY-MM'`. A day: `'YYYY-MM-DD'`, Israel time. Money: whole agorot.
 * @typedef {'expense' | 'income' | 'refund'} Direction
 * @typedef {'card' | 'bit' | 'paybox' | 'cash' | 'transfer'} PaidWith
 *
 * @typedef {object} Entry
 * @property {string} id
 * @property {string} clientId          the phone's id for it: a create sent twice makes one entry
 * @property {string} occurredOn
 * @property {number} amountAgorot      always positive; `direction` says which way
 * @property {Direction} direction
 * @property {string} categoryId        exactly one
 * @property {PaidWith} paidWith
 * @property {string | null} cardLast4  only for a card
 * @property {string} description       what it was for
 * @property {string | null} merchant   the shop, once a statement line matched it
 * @property {'manual' | 'statement'} source  'statement': made by answering a charge
 * @property {string[]} attachmentIds   its photos
 * @property {{ statementId: string, lineNo: number } | null} statementLine  the charge it's matched to
 * @property {string} createdAt         ISO
 * @property {string} updatedAt         ISO
 *
 * @typedef {Pick<Entry, 'clientId' | 'occurredOn' | 'amountAgorot' | 'direction' | 'categoryId'
 *   | 'paidWith' | 'cardLast4' | 'description'>} NewEntry
 * @typedef {Partial<Omit<NewEntry, 'clientId'>>} EntryChanges  a change to what a charge is matched
 *   by (amount, direction, paid with, card, day) unmatches it: the line is to answer again
 *
 * @typedef {object} Card               one of your cards (README §5): an entry paid by card names one
 * @property {string} id
 * @property {string} cardLast4
 * @property {string | null} issuer     MAX…, when known
 * @property {number} billingDay        1–31: the monthly check's reminder day
 * @property {string} createdAt         ISO
 *
 * @typedef {object} Category
 * @property {string} id
 * @property {string} name
 * @property {string} icon               an Ionicons name
 * @property {'expense' | 'income'} kind
 * @property {number} sortOrder
 * @property {string | null} archivedAt  ISO; archived ones aren't offered for new entries
 *
 * @typedef {object} Summary
 * @property {string} month
 * @property {number} spentAgorot        the month's expenses
 * @property {number} receivedAgorot     its income
 * @property {{ categoryId: string, amountAgorot: number }[]} categories  spent per category, biggest
 *   first (ties in the categories' order), only those with any
 *
 * @typedef {'received' | 'parsing' | 'matching' | 'needs_review' | 'closed' | 'failed'} StatementStatus
 * @typedef {object} Statement
 * @property {string} id
 * @property {string} cardLast4
 * @property {string | null} chargeDate
 * @property {'xlsx' | 'paste'} source
 * @property {number | null} declaredTotalAgorot
 * @property {StatementStatus} status
 * @property {{ code: string } & object | null} error  when `failed` (mocks' STATEMENT_ERRORS)
 * @property {string} createdAt
 * @property {string | null} month      'YYYY-MM' its charges cover (its latest line's); null until read
 * @property {{ lines: number, reported: number, toAnswer: number }} counts
 *
 * @typedef {object} StatementLine
 * @property {string} id
 * @property {string} statementId
 * @property {number} lineNo
 * @property {string} occurredOn
 * @property {string} merchantRaw
 * @property {number} amountAgorot       negative for a refund
 * @property {string | null} originalCurrency
 * @property {number | null} originalAmount
 * @property {number | null} installmentNo
 * @property {number | null} installmentsTotal
 * @property {'unmatched' | 'auto_matched' | 'suggested' | 'confirmed' | 'answered' | 'ignored'} matchStatus
 * @property {string | null} entryId
 * @property {{ candidateEntryIds: string[], reason: string } | null} suggestion
 *
 * @typedef {{ uri: string, name: string, mimeType?: string }} PickedFile
 */

const url = (path) => `${URLS.gateway}/finance${path}`;
const json = (method, body) => ({ method, body: JSON.stringify(body) });
const call = async (token, path, options) =>
  (await authorizedFetch(url(path), token, options)).json();

// ---- entries ----

/** @returns {Promise<Entry[]>} the month's entries (deleted ones left out) */
export const listEntries = (token, month) =>
  call(token, `/entries?month=${month}`);

/** @param {NewEntry} entry — a card must be one of yours (`400`) @returns {Promise<Entry>} the same entry again for a `clientId` already sent */
export const createEntry = (token, entry) =>
  call(token, '/entries', json('POST', entry));

/** @param {EntryChanges} changes @returns {Promise<Entry>} */
export const updateEntry = (token, id, changes) =>
  call(token, `/entries/${id}`, json('PATCH', changes));

/** Soft delete; its charge, if matched, is to answer again. @returns {Promise<void>} */
export const deleteEntry = async (token, id) => {
  await authorizedFetch(url(`/entries/${id}`), token, { method: 'DELETE' });
};

// ---- photos ----

/** One photo, multipart (Gateway streams it); `onProgress(0..1)` as it goes. @param {PickedFile} photo @returns {Promise<{ id: string }>} */
export const uploadAttachment = (token, entryId, photo, onProgress) => {
  const body = new FormData();
  body.append('file', {
    uri: photo.uri,
    name: photo.name,
    type: photo.mimeType ?? 'image/jpeg',
  });
  return authorizedUpload(
    url(`/entries/${entryId}/attachments`),
    token,
    body,
    onProgress,
  );
};

/** What an <Image> loads the photo from (`GET /finance/attachments/:id`, streamed). */
export const attachmentImage = async (token, id) => ({
  uri: url(`/attachments/${id}`),
  headers: { Authorization: `Bearer ${token}` },
});

/** @returns {Promise<void>} */
export const deleteAttachment = async (token, id) => {
  await authorizedFetch(url(`/attachments/${id}`), token, {
    method: 'DELETE',
  });
};

// ---- categories ----

// A new user's first categories are written in the app's language.
const inLanguage = (language) =>
  language ? { headers: { 'Accept-Language': language } } : {};

/** Every category, archived ones too (a new user's are made on first use, in `language`). @returns {Promise<Category[]>} */
export const listCategories = (token, language) =>
  call(token, '/categories', inLanguage(language));

/** An expense category at the end; `409` when an active one has the name. @returns {Promise<Category>} */
export const createCategory = (token, { name, icon }, language) =>
  call(token, '/categories', {
    ...json('POST', { name, icon }),
    ...inLanguage(language),
  });

/** @param {{ name?: string, icon?: string, archived?: boolean }} changes @returns {Promise<Category>} */
export const updateCategory = (token, id, changes) =>
  call(token, `/categories/${id}`, json('PATCH', changes));

// ---- cards ----

/** Your cards, the most recently used first (never used: last, oldest first). @returns {Promise<Card[]>} */
export const listCards = (token) => call(token, '/cards');

/** Add one by its last 4 digits (billing day 10); `409` if you have it. @returns {Promise<Card>} */
export const createCard = (token, { cardLast4 }) =>
  call(token, '/cards', json('POST', { cardLast4 }));

/** @param {{ billingDay: number }} changes @returns {Promise<Card>} */
export const updateCard = (token, id, changes) =>
  call(token, `/cards/${id}`, json('PATCH', changes));

/** Remove it; its entries keep their digits. @returns {Promise<void>} */
export const deleteCard = async (token, id) => {
  await authorizedFetch(url(`/cards/${id}`), token, { method: 'DELETE' });
};

// ---- the monthly check ----

/**
 * A MAX .xlsx (multipart) or pasted text with the statement's total (JSON) → `202`; read in the background.
 * @param {{ cardLast4: string, file: PickedFile } | { cardLast4: string, text: string, declaredTotalAgorot: number }} statement
 * @returns {Promise<{ id: string }>}
 */
export const uploadStatement = (token, statement) => {
  if (!statement.file)
    return call(token, '/statements', json('POST', statement));
  const body = new FormData();
  body.append('cardLast4', statement.cardLast4);
  body.append('file', {
    uri: statement.file.uri,
    name: statement.file.name,
    type:
      statement.file.mimeType ??
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return call(token, '/statements', { method: 'POST', body });
};

/**
 * The statements in one status, newest first — `needs_review`: the ones waiting, for the tab's banner
 * (asked on every load; the phone keeps no statement ids). @returns {Promise<Statement[]>}
 */
export const listStatements = (token, { status }) =>
  call(token, `/statements?status=${status}`);

/** Its status and counts — polled while it's read. @returns {Promise<Statement>} */
export const getStatement = (token, id) => call(token, `/statements/${id}`);

/** Read the kept original again: only after `failed` with `llm_unreachable`. @returns {Promise<{ id: string }>} */
export const retryStatement = (token, id) =>
  call(token, `/statements/${id}/retry`, { method: 'POST' });

/**
 * The charges still to answer (`unmatched`, `suggested`), and the entries their suggestions name.
 * @returns {Promise<{ lines: StatementLine[], entries: Entry[] }>}
 */
export const getToReview = (token, id) =>
  call(token, `/statements/${id}/to-review`);

/**
 * What a charge was for: makes its entry (`source: 'statement'`, the rest from the charge) and links it.
 * @param {{ clientId: string, description: string, categoryId: string }} answer
 * @returns {Promise<{ line: StatementLine, entry: Entry }>}
 */
export const answerLine = (token, lineId, answer) =>
  call(token, `/statement-lines/${lineId}/answer`, json('POST', answer));

/** "Yes, that's my entry": the entry leaves every other line's suggestion. @returns {Promise<{ line: StatementLine }>} */
export const confirmLine = (token, lineId, entryId) =>
  call(token, `/statement-lines/${lineId}/confirm`, json('POST', { entryId }));

/** "Neither": a suggested charge is none of yours — not reported, its suggestion dropped. @returns {Promise<{ line: StatementLine }>} */
export const rejectLine = (token, lineId) =>
  call(token, `/statement-lines/${lineId}/reject`, { method: 'POST' });

// ---- totals ----

/** @returns {Promise<Summary>} */
export const getSummary = (token, month) =>
  call(token, `/summary?month=${month}`);

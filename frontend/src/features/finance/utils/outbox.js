import { monthSummary } from './spending';

// The outbox (L4): entry changes the server didn't get, kept on the phone until it does. One item per entry —
//   { kind: 'create', key: clientId, fields, entry }   a new entry (its id `local-<clientId>`)
//   { kind: 'update', key: id, changes, entry }         an edit of one the server has
//   { kind: 'delete', key: id }                         a delete of one the server has
// `entry` is how it shows meanwhile (`notSent: true`). `rev` grows with each change, so an item changed
// while it was being sent is sent again. `rejected` ({ message, status }): the server refused it (a 4xx),
// it waits for an edit or a delete.

export const LOCAL_PREFIX = 'local-';
export const localId = (clientId) => `${LOCAL_PREFIX}${clientId}`;
export const isLocalId = (id) => String(id).startsWith(LOCAL_PREFIX);
export const clientIdOf = (id) => id.slice(LOCAL_PREFIX.length);

const monthOfEntry = (entry) => entry.occurredOn.slice(0, 7);

// How a new entry shows before the server has it — the server's shape, as far as the phone knows it.
export const localEntry = (fields) => ({
  id: localId(fields.clientId),
  clientId: fields.clientId,
  occurredOn: fields.occurredOn,
  amountAgorot: fields.amountAgorot,
  direction: fields.direction,
  categoryId: fields.categoryId,
  paidWith: fields.paidWith,
  cardLast4: fields.cardLast4 ?? null,
  description: (fields.description ?? '').trim(),
  merchant: null,
  source: 'manual',
  attachmentIds: [],
  statementLine: null,
  notSent: true,
});

export const itemFor = (outbox, id) =>
  outbox.find((item) => item.key === (isLocalId(id) ? clientIdOf(id) : id)) ??
  null;

// A new entry; one already queued with this clientId stays as it is.
export function queueCreate(outbox, fields) {
  if (outbox.some((item) => item.key === fields.clientId)) return outbox;
  return [
    ...outbox,
    {
      kind: 'create',
      key: fields.clientId,
      fields,
      entry: localEntry(fields),
      rev: 0,
      rejected: null,
    },
  ];
}

// An edit of `entry` (as shown): into its queued create or update, else a new update.
export function queueUpdate(outbox, entry, changes) {
  const item = itemFor(outbox, entry.id);
  if (item?.kind === 'delete') return outbox;
  if (item) {
    const merged =
      item.kind === 'create'
        ? { ...item, fields: { ...item.fields, ...changes } }
        : { ...item, changes: { ...item.changes, ...changes } };
    merged.entry =
      item.kind === 'create'
        ? localEntry(merged.fields)
        : { ...item.entry, ...changes, notSent: true };
    merged.rev = item.rev + 1;
    merged.rejected = null;
    return outbox.map((i) => (i === item ? merged : i));
  }
  return [
    ...outbox,
    {
      kind: 'update',
      key: entry.id,
      changes,
      entry: { ...entry, ...changes, notSent: true },
      rev: 0,
      rejected: null,
    },
  ];
}

// A delete: an unsent new entry is simply dropped; one the server has replaces its edit, if any.
export function queueDelete(outbox, id) {
  const item = itemFor(outbox, id);
  if (item?.kind === 'create') return outbox.filter((i) => i !== item);
  return [
    ...outbox.filter((i) => i !== item),
    { kind: 'delete', key: id, rev: 0, rejected: null },
  ];
}

// After the server took `sent` (the item as it was sent) and answered `entry` (a create's or update's):
// the outbox without it — unless it changed meanwhile. A create changed meanwhile becomes an update of
// the entry the server made; one deleted meanwhile becomes its delete.
export function afterSent(outbox, sent, entry) {
  const item = outbox.find((i) => i.key === sent.key);
  if (sent.kind === 'create') {
    if (!item)
      return [
        ...outbox,
        { kind: 'delete', key: entry.id, rev: 0, rejected: null },
      ];
    if (item.rev === sent.rev) return outbox.filter((i) => i !== item);
    const { clientId, ...changes } = item.fields;
    return outbox.map((i) =>
      i === item
        ? {
            kind: 'update',
            key: entry.id,
            changes,
            entry: { ...entry, ...changes, notSent: true },
            rev: 0,
            rejected: null,
          }
        : i,
    );
  }
  if (!item || item.rev !== sent.rev) return outbox;
  return outbox.filter((i) => i !== item);
}

// Marks `sent` refused, unless it changed meanwhile (then it's sent again).
export const markRejected = (outbox, sent, rejected) =>
  outbox.map((i) =>
    i.key === sent.key && i.rev === sent.rev ? { ...i, rejected } : i,
  );

// What's still to send: in order, not refused.
export const toSend = (outbox) => outbox.filter((item) => !item.rejected);

// Try again (L4.3): a refused item goes again as it is.
export const retryItem = (outbox, id) => {
  const item = itemFor(outbox, id);
  return outbox.map((i) =>
    i === item ? { ...i, rev: i.rev + 1, rejected: null } : i,
  );
};

// How an item's entry shows: refused ones carry `refused` ({ message, status }) beside `notSent`.
export const shownEntry = (item) =>
  item.rejected ? { ...item.entry, refused: item.rejected } : item.entry;

// A month's entries as the phone shows them, in the server's order (each day's newest first): the server's,
// an edited one in its place, less those deleted or edited out of the month; then the new ones (newest
// first) and those edited into it, at the top of their day.
export function overlayEntries(entries, outbox, month) {
  if (outbox.length === 0) return entries;
  const byKey = new Map(outbox.map((i) => [i.key, i]));
  const inMonth = (e) => monthOfEntry(e) === month;
  const kept = entries
    .map((e) => {
      const item = byKey.get(e.id);
      if (item?.kind === 'delete') return null;
      return item?.kind === 'update' ? shownEntry(item) : e;
    })
    .filter((e) => e && inMonth(e));
  const here = new Set(entries.map((e) => e.id));
  const added = outbox
    .filter(
      (i) =>
        (i.kind === 'create' || (i.kind === 'update' && !here.has(i.key))) &&
        inMonth(i.entry),
    )
    .map(shownEntry)
    .reverse();
  const day = (e) => e.occurredOn;
  return [...added, ...kept].sort((a, b) => day(b).localeCompare(day(a)));
}

// Whether anything queued changes `month` (its server summary then no longer holds).
export const touchesMonth = (entries, outbox, month) =>
  outbox.some(
    (i) =>
      (i.kind !== 'delete' && monthOfEntry(i.entry) === month) ||
      (i.kind !== 'create' && entries.some((e) => e.id === i.key)),
  );

// A month's data with the outbox laid over it: its entries, and — when anything queued changes it — its
// summary counted from them by the server's own rule (spending.js's monthSummary).
export function overlayMonth(data, outbox, month, categories) {
  if (!data.entries || !touchesMonth(data.entries, outbox, month)) return data;
  const entries = overlayEntries(data.entries, outbox, month);
  return {
    ...data,
    entries,
    summary: monthSummary(month, entries, categories ?? []),
  };
}

import { isLocalId } from './outbox';

// The photo queue (L5.3): photo changes the server didn't get, kept on the phone until it does —
//   { kind: 'upload', id, entryId, uri }            a new photo (kept in the app's storage)
//   { kind: 'delete', id, entryId, attachmentId }   one of the server's, removed
// An upload of a new entry (`local-<clientId>`) waits for the entry itself, then rides behind it.
// `rejected` ({ message, status }): the server refused it (a 4xx), it waits for Try again or its X.

export const queueUpload = (queue, { id, entryId, uri }) => [
  ...queue,
  { kind: 'upload', id, entryId, uri, rejected: null },
];

export const queueRemoval = (queue, { entryId, attachmentId }) =>
  queue.some((i) => i.attachmentId === attachmentId)
    ? queue
    : [
        ...queue,
        {
          kind: 'delete',
          id: `delete-${attachmentId}`,
          entryId,
          attachmentId,
          rejected: null,
        },
      ];

export const withoutItem = (queue, id) => queue.filter((i) => i.id !== id);

// The next to send, in order: not refused, not tried this round, its entry on the server.
export const nextToSend = (queue, tried) =>
  queue.find((i) => !i.rejected && !tried.has(i.id) && !isLocalId(i.entryId)) ??
  null;

// A new entry the server now has: its photos go to its id.
export const renameEntry = (queue, from, to) =>
  queue.map((i) => (i.entryId === from ? { ...i, entryId: to } : i));

export const markPhotoRejected = (queue, id, rejected) =>
  queue.map((i) => (i.id === id ? { ...i, rejected } : i));

export const retryPhotoItem = (queue, id) =>
  queue.map((i) => (i.id === id ? { ...i, rejected: null } : i));

// An entry's photos as shown (PhotoStrip): the server's, less those being removed (`source` once loaded —
// `images`), then the new ones from the phone with their state — 'waiting', 'sending' (`progress` 0..1) or
// 'refused'.
export function entryPhotos(entryId, attachmentIds, queue, sending, images) {
  const removed = new Set(
    queue
      .filter((i) => i.kind === 'delete' && i.entryId === entryId)
      .map((i) => i.attachmentId),
  );
  const sent = (attachmentIds ?? [])
    .filter((id) => !removed.has(id))
    .map((id) => ({ id, attachmentId: id, source: images[id] ?? null }));
  const queued = queue
    .filter((i) => i.kind === 'upload' && i.entryId === entryId)
    .map((i) => ({
      id: i.id,
      source: { uri: i.uri },
      ...(i.rejected
        ? { state: 'refused' }
        : sending?.id === i.id
          ? { state: 'sending', progress: sending.progress }
          : { state: 'waiting' }),
    }));
  return [...sent, ...queued];
}

// The list row's "2 pics · 1 wait · 1 fail": all of them, those still to go, those refused.
export function photoCounts(entry, queue) {
  const mine = queue.filter((i) => i.entryId === entry.id);
  const removing = mine.filter((i) => i.kind === 'delete').length;
  const uploads = mine.filter((i) => i.kind === 'upload');
  const failed = uploads.filter((i) => i.rejected).length;
  return {
    total: entry.attachmentIds.length - removing + uploads.length,
    waiting: uploads.length - failed,
    failed,
  };
}

// A month's entries with their `photoCounts`, when the queue has any of theirs.
export function withPhotoCounts(entries, queue) {
  if (!entries || queue.length === 0) return entries;
  const ids = new Set(queue.map((i) => i.entryId));
  if (!entries.some((e) => ids.has(e.id))) return entries;
  return entries.map((e) =>
    ids.has(e.id) ? { ...e, photoCounts: photoCounts(e, queue) } : e,
  );
}

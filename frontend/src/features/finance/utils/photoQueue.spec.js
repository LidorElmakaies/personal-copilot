import {
  entryPhotos,
  markPhotoRejected,
  nextToSend,
  photoCounts,
  queueRemoval,
  queueUpload,
  renameEntry,
  retryPhotoItem,
  withPhotoCounts,
  withoutItem,
} from './photoQueue';

const upload = (id, entryId = 'e1') => ({
  id,
  entryId,
  uri: `file:///${id}.jpg`,
});

describe('photoQueue', () => {
  it('queues uploads in order, and a removal only once', () => {
    let q = queueUpload([], upload('p1'));
    q = queueRemoval(q, { entryId: 'e1', attachmentId: 'a1' });
    q = queueRemoval(q, { entryId: 'e1', attachmentId: 'a1' });
    expect(q).toEqual([
      {
        kind: 'upload',
        id: 'p1',
        entryId: 'e1',
        uri: 'file:///p1.jpg',
        rejected: null,
      },
      {
        kind: 'delete',
        id: 'delete-a1',
        entryId: 'e1',
        attachmentId: 'a1',
        rejected: null,
      },
    ]);
    expect(withoutItem(q, 'p1').map((i) => i.id)).toEqual(['delete-a1']);
  });

  it('sends next the oldest not refused, not tried, whose entry the server has', () => {
    let q = queueUpload([], upload('p1', 'local-c1'));
    q = queueUpload(q, upload('p2'));
    q = queueUpload(q, upload('p3'));
    q = markPhotoRejected(q, 'p2', { message: 'no', status: 400 });
    expect(nextToSend(q, new Set()).id).toBe('p3');
    expect(nextToSend(q, new Set(['p3']))).toBeNull();
    q = renameEntry(retryPhotoItem(q, 'p2'), 'local-c1', 'e9');
    expect(q[0].entryId).toBe('e9');
    expect(nextToSend(q, new Set()).id).toBe('p1');
  });

  it("an entry's photos: the server's less those being removed, then the phone's with their state", () => {
    let q = queueRemoval([], { entryId: 'e1', attachmentId: 'a2' });
    q = queueUpload(q, upload('p1'));
    q = queueUpload(q, upload('p2'));
    q = queueUpload(q, upload('p3'));
    q = queueUpload(q, upload('p4', 'e2'));
    q = markPhotoRejected(q, 'p3', { message: 'no', status: 400 });
    const photos = entryPhotos(
      'e1',
      ['a1', 'a2'],
      q,
      { id: 'p2', progress: 0.5 },
      { a1: { uri: 'https://x/a1' } },
    );
    expect(photos).toEqual([
      { id: 'a1', attachmentId: 'a1', source: { uri: 'https://x/a1' } },
      { id: 'p1', source: { uri: 'file:///p1.jpg' }, state: 'waiting' },
      {
        id: 'p2',
        source: { uri: 'file:///p2.jpg' },
        state: 'sending',
        progress: 0.5,
      },
      { id: 'p3', source: { uri: 'file:///p3.jpg' }, state: 'refused' },
    ]);
  });

  it('counts for the row: all of them, still to go, refused', () => {
    let q = queueRemoval([], { entryId: 'e1', attachmentId: 'a2' });
    q = queueUpload(q, upload('p1'));
    q = queueUpload(q, upload('p2'));
    q = markPhotoRejected(q, 'p2', { message: 'no', status: 400 });
    const entry = { id: 'e1', attachmentIds: ['a1', 'a2'] };
    expect(photoCounts(entry, q)).toEqual({ total: 3, waiting: 1, failed: 1 });
    const other = { id: 'e2', attachmentIds: [] };
    const listed = withPhotoCounts([entry, other], q);
    expect(listed[0].photoCounts).toEqual({ total: 3, waiting: 1, failed: 1 });
    expect(listed[1]).toBe(other);
    const plain = [other];
    expect(withPhotoCounts(plain, q)).toBe(plain);
    expect(withPhotoCounts(plain, [])).toBe(plain);
  });
});

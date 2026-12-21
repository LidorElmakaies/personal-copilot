import {
  afterSent,
  itemFor,
  markRejected,
  overlayEntries,
  overlayMonth,
  queueCreate,
  queueDelete,
  queueUpdate,
  retryItem,
  toSend,
} from './outbox';

const fields = (clientId, own = {}) => ({
  clientId,
  occurredOn: '2026-10-27',
  amountAgorot: 5000,
  direction: 'expense',
  categoryId: 'cat-other',
  paidWith: 'cash',
  cardLast4: null,
  description: ' Bread ',
  ...own,
});
const saved = (id, own = {}) => ({
  id,
  clientId: `c-${id}`,
  occurredOn: '2026-10-20',
  amountAgorot: 3000,
  direction: 'expense',
  categoryId: 'cat-other',
  paidWith: 'cash',
  cardLast4: null,
  description: 'Milk',
  ...own,
});

describe('the outbox', () => {
  it('a new entry shows as the server would, not sent; the same clientId twice stays one', () => {
    const once = queueCreate([], fields('a'));
    expect(once).toHaveLength(1);
    expect(once[0].entry).toMatchObject({
      id: 'local-a',
      description: 'Bread',
      notSent: true,
    });
    expect(queueCreate(once, fields('a', { amountAgorot: 1 }))).toBe(once);
  });

  it('an edit of an unsent new entry goes into its create', () => {
    const q = queueUpdate(
      queueCreate([], fields('a')),
      { id: 'local-a' },
      {
        amountAgorot: 700,
      },
    );
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({
      kind: 'create',
      rev: 1,
      fields: { amountAgorot: 700, clientId: 'a' },
      entry: { amountAgorot: 700 },
    });
  });

  it('edits of a saved entry merge into one update', () => {
    let q = queueUpdate([], saved('e1'), { amountAgorot: 100 });
    q = queueUpdate(q, itemFor(q, 'e1').entry, { description: 'Rolls' });
    expect(q).toEqual([
      expect.objectContaining({
        kind: 'update',
        key: 'e1',
        rev: 1,
        changes: { amountAgorot: 100, description: 'Rolls' },
        entry: expect.objectContaining({ amountAgorot: 100, notSent: true }),
      }),
    ]);
  });

  it('a delete drops an unsent create, and replaces a saved entry’s update', () => {
    expect(queueDelete(queueCreate([], fields('a')), 'local-a')).toEqual([]);
    const q = queueDelete(
      queueUpdate([], saved('e1'), { amountAgorot: 1 }),
      'e1',
    );
    expect(q).toEqual([{ kind: 'delete', key: 'e1', rev: 0, rejected: null }]);
    expect(queueUpdate(q, saved('e1'), { amountAgorot: 2 })).toBe(q);
  });

  it('sent unchanged: gone from the outbox', () => {
    const q = queueCreate([], fields('a'));
    expect(afterSent(q, q[0], saved('e9'))).toEqual([]);
    const u = queueUpdate([], saved('e1'), { amountAgorot: 1 });
    expect(afterSent(u, u[0], saved('e1'))).toEqual([]);
  });

  it('a create edited while on its way becomes an update of the entry the server made', () => {
    const q = queueCreate([], fields('a'));
    const edited = queueUpdate(q, { id: 'local-a' }, { amountAgorot: 700 });
    const after = afterSent(edited, q[0], saved('e9', { clientId: 'a' }));
    expect(after).toEqual([
      expect.objectContaining({
        kind: 'update',
        key: 'e9',
        changes: expect.objectContaining({ amountAgorot: 700 }),
        entry: expect.objectContaining({ id: 'e9', amountAgorot: 700 }),
      }),
    ]);
    expect(after[0].changes.clientId).toBeUndefined();
  });

  it('a create deleted while on its way becomes the delete of the entry the server made', () => {
    const q = queueCreate([], fields('a'));
    expect(afterSent([], q[0], saved('e9'))).toEqual([
      { kind: 'delete', key: 'e9', rev: 0, rejected: null },
    ]);
  });

  it('an update edited while on its way stays, to go again', () => {
    const u = queueUpdate([], saved('e1'), { amountAgorot: 1 });
    const again = queueUpdate(u, u[0].entry, { amountAgorot: 2 });
    expect(afterSent(again, u[0], saved('e1'))).toBe(again);
  });

  it('refused: waits, not sent, until it’s edited', () => {
    const q = queueCreate([], fields('a'));
    const refused = markRejected(q, q[0], { message: 'no', status: 400 });
    expect(toSend(refused)).toEqual([]);
    const edited = queueUpdate(refused, { id: 'local-a' }, { amountAgorot: 1 });
    expect(toSend(edited)).toHaveLength(1);
    // Edited while it was on its way, it isn't marked refused.
    expect(markRejected(edited, q[0], { status: 400 })).toEqual(edited);
  });

  it('a month as shown: less edited and deleted, plus edited and new in it', () => {
    const entries = [saved('e1'), saved('e2'), saved('e3')];
    let q = queueCreate([], fields('a'));
    q = queueCreate(q, fields('b', { occurredOn: '2026-11-02' }));
    q = queueUpdate(q, saved('e1'), { amountAgorot: 1 });
    q = queueUpdate(q, saved('e2'), { occurredOn: '2026-09-30' });
    q = queueDelete(q, 'e3');
    expect(overlayEntries(entries, q, '2026-10').map((e) => e.id)).toEqual([
      'local-a',
      'e1',
    ]);
    expect(overlayEntries(entries, q, '2026-10')[1].amountAgorot).toBe(1);
    expect(overlayEntries([], q, '2026-09').map((e) => e.id)).toEqual(['e2']);
    expect(overlayEntries(entries, [], '2026-10')).toBe(entries);
  });

  it('in the server’s order: each day newest first, an edit in its place, new ones on top of their day', () => {
    const entries = [
      saved('e1', { occurredOn: '2026-10-27' }),
      saved('e2', { occurredOn: '2026-10-27' }),
      saved('e3', { occurredOn: '2026-10-20' }),
    ];
    let q = queueCreate([], fields('a', { occurredOn: '2026-10-27' }));
    q = queueCreate(q, fields('b', { occurredOn: '2026-10-27' }));
    q = queueCreate(q, fields('c', { occurredOn: '2026-10-22' }));
    q = queueUpdate(q, entries[1], { amountAgorot: 1 });
    expect(overlayEntries(entries, q, '2026-10').map((e) => e.id)).toEqual([
      'local-b',
      'local-a',
      'e1',
      'e2',
      'local-c',
      'e3',
    ]);
  });

  it('its summary is counted again only when something waiting changes it', () => {
    const data = {
      entries: [saved('e1')],
      summary: { month: '2026-10', spentAgorot: 3000 },
      status: 'succeeded',
    };
    const categories = [{ id: 'cat-other', name: 'Other' }];
    expect(overlayMonth(data, [], '2026-10', categories)).toBe(data);
    const other = queueCreate([], fields('a', { occurredOn: '2026-11-01' }));
    expect(overlayMonth(data, other, '2026-10', categories)).toBe(data);
    const shown = overlayMonth(
      data,
      queueCreate([], fields('b')),
      '2026-10',
      categories,
    );
    expect(shown.summary).toMatchObject({
      spentAgorot: 8000,
      categories: [{ categoryId: 'cat-other', amountAgorot: 8000 }],
    });
    expect(shown.status).toBe('succeeded');
  });

  it('refused: shown with `refused`; Try again sends it as it is, once more', () => {
    const q = queueCreate([], fields('a'));
    const refused = markRejected(q, q[0], { message: 'no', status: 400 });
    expect(overlayEntries([], refused, '2026-10')[0]).toMatchObject({
      notSent: true,
      refused: { status: 400 },
    });
    const again = retryItem(refused, 'local-a');
    expect(again[0]).toMatchObject({ rev: 1, rejected: null });
    expect(again[0].fields).toEqual(q[0].fields);
    expect(toSend(again)).toHaveLength(1);
    expect(overlayEntries([], again, '2026-10')[0].refused).toBeUndefined();
  });
});

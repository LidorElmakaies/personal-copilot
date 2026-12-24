import * as real from './financeApi';
import { createFakeFinanceApi } from './financeApi.fake';

// The fake answers like the server will (README §5–§6): every route, its rules and errors, the modes.

const OCTOBER = '2026-10';
const NEW = {
  clientId: 'c-1',
  occurredOn: '2026-10-26',
  amountAgorot: 4500,
  direction: 'expense',
  categoryId: 'cat-eating-out',
  paidWith: 'card',
  cardLast4: '4821',
  description: 'Falafel',
};

// The error a call rejects with.
async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected it to fail');
}

describe('the fake finance API', () => {
  let clock;
  let api;
  beforeEach(() => {
    clock = Date.parse('2026-10-27T18:00:00Z');
    api = createFakeFinanceApi({
      mode: 'normal',
      delayMs: 0,
      now: () => clock,
    });
  });

  it('has every function the real client has, and only those (and setMode)', () => {
    const routes = Object.keys(api).filter((k) => k !== 'setMode');
    expect(routes.sort()).toEqual(Object.keys(real).sort());
  });

  describe('entries', () => {
    it('lists October as seeded, newest first, without the phone-only fields', async () => {
      const entries = await api.listEntries(null, OCTOBER);
      expect(entries.length).toBeGreaterThan(30);
      expect(entries[0].occurredOn >= entries.at(-1).occurredOn).toBe(true);
      expect(entries[0]).not.toHaveProperty('notSent');
      expect(entries[0]).not.toHaveProperty('deletedAt');
      expect(await api.listEntries(null, '2026-09')).toEqual([]);
    });

    it('adds one, and the same clientId again gives the same entry, not a second', async () => {
      const first = await api.createEntry(null, NEW);
      expect(first).toMatchObject({
        ...NEW,
        source: 'manual',
        merchant: null,
        statementLine: null,
        attachmentIds: [],
      });
      const again = await api.createEntry(null, { ...NEW, amountAgorot: 1 });
      expect(again.id).toBe(first.id);
      const ids = (await api.listEntries(null, OCTOBER)).map((e) => e.id);
      expect(ids.filter((id) => id === first.id)).toHaveLength(1);
    });

    it.each([
      ['no amount', { amountAgorot: 0 }],
      ['agorot that aren’t whole', { amountAgorot: 10.5 }],
      ['a future day', { occurredOn: '2026-10-28' }],
      ['3 card digits', { cardLast4: '482' }],
      ['card digits without a card', { paidWith: 'cash' }],
      ['an unknown category', { categoryId: 'cat-nope' }],
      ['an unknown way to pay', { paidWith: 'cheque', cardLast4: null }],
    ])('refuses %s with a 400', async (_, part) => {
      const error = await failure(api.createEntry(null, { ...NEW, ...part }));
      expect(error.status).toBe(400);
    });

    it('refuses an archived category for a new entry', async () => {
      await api.updateCategory(null, 'cat-gifts', { archived: true });
      const error = await failure(
        api.createEntry(null, { ...NEW, categoryId: 'cat-gifts' }),
      );
      expect(error.status).toBe(400);
    });

    it('edits one; its category alone keeps the charge it’s matched to', async () => {
      const [matched] = (await api.listEntries(null, OCTOBER)).filter(
        (e) => e.statementLine,
      );
      const edited = await api.updateEntry(null, matched.id, {
        categoryId: 'cat-other',
      });
      expect(edited.categoryId).toBe('cat-other');
      expect(edited.statementLine).toEqual(matched.statementLine);
    });

    it('a changed amount unmatches it: the charge is to answer again', async () => {
      const [matched] = (await api.listEntries(null, OCTOBER)).filter(
        (e) => e.statementLine,
      );
      const id = matched.statementLine.statementId;
      const before = (await api.getStatement(null, id)).counts;
      const edited = await api.updateEntry(null, matched.id, {
        amountAgorot: matched.amountAgorot + 100,
      });
      expect(edited.statementLine).toBeNull();
      const after = (await api.getStatement(null, id)).counts;
      expect(after.toAnswer).toBe(before.toAnswer + 1);
      expect(after.reported).toBe(before.reported - 1);
    });

    it('deletes one: gone from the month and its totals, its charge to answer again', async () => {
      const [matched] = (await api.listEntries(null, OCTOBER)).filter(
        (e) => e.statementLine,
      );
      const spent = (await api.getSummary(null, OCTOBER)).spentAgorot;
      await api.deleteEntry(null, matched.id);
      const ids = (await api.listEntries(null, OCTOBER)).map((e) => e.id);
      expect(ids).not.toContain(matched.id);
      expect((await api.getSummary(null, OCTOBER)).spentAgorot).toBe(
        spent - matched.amountAgorot,
      );
      const { lines } = await api.getToReview(
        null,
        matched.statementLine.statementId,
      );
      expect(lines.map((l) => l.lineNo)).toContain(
        matched.statementLine.lineNo,
      );
      expect((await failure(api.deleteEntry(null, matched.id))).status).toBe(
        404,
      );
    });
  });

  describe('photos', () => {
    it('adds one to an entry, serves it, and removes it', async () => {
      const entry = await api.createEntry(null, NEW);
      const { id } = await api.uploadAttachment(null, entry.id, {
        uri: 'file:///receipt.jpg',
        name: 'receipt.jpg',
      });
      const [listed] = (await api.listEntries(null, OCTOBER)).filter(
        (e) => e.id === entry.id,
      );
      expect(listed.attachmentIds).toEqual([id]);
      expect(await api.attachmentImage(null, id)).toEqual({
        uri: 'file:///receipt.jpg',
      });
      await api.deleteAttachment(null, id);
      expect((await failure(api.attachmentImage(null, id))).status).toBe(404);
    });

    it('goes up in tenths first; out of reach, it never starts', async () => {
      const entry = await api.createEntry(null, NEW);
      const progress = [];
      await api.uploadAttachment(
        null,
        entry.id,
        { uri: 'file:///r.jpg', name: 'r.jpg' },
        (p) => progress.push(p),
      );
      expect(progress).toEqual([
        0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1,
      ]);
      api.setMode('saves-offline');
      const later = [];
      const error = await failure(
        api.uploadAttachment(null, entry.id, { uri: 'file:///r.jpg' }, (p) =>
          later.push(p),
        ),
      );
      expect(error).toBeInstanceOf(TypeError);
      expect(later).toEqual([]);
    });
  });

  describe('cards', () => {
    const digits = async () =>
      (await api.listCards(null)).map((c) => c.cardLast4);

    it('lists your cards, the most recently used first, then the rest oldest first', async () => {
      const cards = await api.listCards(null);
      expect(cards.map((c) => c.cardLast4)).toEqual([
        '4821',
        '5520',
        '1177',
        '9034',
        '2468',
        '7715',
      ]);
      expect(cards[0]).toMatchObject({ issuer: 'MAX', billingDay: 10 });
      await api.createEntry(null, {
        ...NEW,
        clientId: 'c-card',
        paidWith: 'card',
        cardLast4: '1177',
      });
      expect((await digits()).slice(0, 2)).toEqual(['1177', '4821']);
    });

    it('adds one at the end, billed on the 10th; one you have is a 409, bad digits a 400', async () => {
      const card = await api.createCard(null, { cardLast4: '3030' });
      expect(card).toMatchObject({
        cardLast4: '3030',
        issuer: null,
        billingDay: 10,
      });
      expect((await digits()).at(-1)).toBe('3030');
      expect(
        (await failure(api.createCard(null, { cardLast4: '3030' }))).status,
      ).toBe(409);
      expect(
        (await failure(api.createCard(null, { cardLast4: '30a0' }))).status,
      ).toBe(400);
    });

    it('changes a billing day (1–31) and removes a card; its entries keep their digits', async () => {
      const [max] = await api.listCards(null);
      expect(
        (await api.updateCard(null, max.id, { billingDay: 2 })).billingDay,
      ).toBe(2);
      expect(
        (await failure(api.updateCard(null, max.id, { billingDay: 32 })))
          .status,
      ).toBe(400);
      await api.deleteCard(null, max.id);
      expect(await digits()).not.toContain('4821');
      const entries = await api.listEntries(null, OCTOBER);
      expect(entries.some((e) => e.cardLast4 === '4821')).toBe(true);
      expect((await failure(api.deleteCard(null, max.id))).status).toBe(404);
    });

    it('an entry by a card that isn’t yours is a 400; an edit that leaves the card alone is fine', async () => {
      expect(
        (
          await failure(
            api.createEntry(null, {
              ...NEW,
              clientId: 'c-x',
              paidWith: 'card',
              cardLast4: '0000',
            }),
          )
        ).status,
      ).toBe(400);
      const [max] = await api.listCards(null);
      const [byMax] = (await api.listEntries(null, OCTOBER)).filter(
        (e) => e.cardLast4 === '4821',
      );
      await api.deleteCard(null, max.id);
      const edited = await api.updateEntry(null, byMax.id, {
        description: 'Still by the old card',
      });
      expect(edited.cardLast4).toBe('4821');
      expect(
        (await failure(api.updateEntry(null, byMax.id, { cardLast4: '0000' })))
          .status,
      ).toBe(400);
    });
  });

  describe('categories', () => {
    it('lists the defaults in order, adds one at the end', async () => {
      const before = await api.listCategories(null);
      expect(before[0].name).toBe('Housing');
      const added = await api.createCategory(null, {
        name: ' Pets ',
        icon: 'paw-outline',
      });
      expect(added).toMatchObject({
        name: 'Pets',
        kind: 'expense',
        archivedAt: null,
      });
      expect((await api.listCategories(null)).at(-1)).toEqual(added);
    });

    it.each([
      ['a blank name', { name: '  ', icon: 'paw-outline' }, 400],
      ['digits in the name', { name: 'Pets 2', icon: 'paw-outline' }, 400],
      ['no icon', { name: 'Pets' }, 400],
      [
        'a name taken (case aside)',
        { name: 'housing', icon: 'home-outline' },
        409,
      ],
    ])('refuses %s', async (_, fields, status) => {
      expect((await failure(api.createCategory(null, fields))).status).toBe(
        status,
      );
    });

    it('renames, archives and restores; an archived name is free', async () => {
      const renamed = await api.updateCategory(null, 'cat-other', {
        name: 'Misc',
      });
      expect(renamed.name).toBe('Misc');
      const archived = await api.updateCategory(null, 'cat-gifts', {
        archived: true,
      });
      expect(archived.archivedAt).toBe('2026-10-27T18:00:00.000Z');
      await api.createCategory(null, { name: 'מתנות', icon: 'gift-outline' });
      expect(
        (
          await failure(
            api.updateCategory(null, 'cat-gifts', { archived: false }),
          )
        ).status,
      ).toBe(409);
      expect(
        (
          await failure(
            api.updateCategory(null, 'cat-other', { name: 'Housing' }),
          )
        ).status,
      ).toBe(409);
    });
  });

  describe('the monthly check', () => {
    const STATEMENT_ID = 'statement-2026-10-4821';

    it('has October’s statement waiting: 36 reported, 6 to answer', async () => {
      const statement = await api.getStatement(null, STATEMENT_ID);
      expect(statement.status).toBe('needs_review');
      expect(statement.counts).toEqual({
        lines: 42,
        reported: 36,
        toAnswer: 6,
      });
      const { lines, entries } = await api.getToReview(null, STATEMENT_ID);
      expect(lines).toHaveLength(6);
      expect(entries.map((e) => e.description).sort()).toEqual([
        'Dinner with Dana',
        'Pizza with the team',
      ]);
    });

    it('reads an upload through the steps’ timing, then waits for review', async () => {
      const { id } = await api.uploadStatement(null, {
        cardLast4: '4821',
        file: { uri: 'file:///max.xlsx', name: 'max.xlsx' },
      });
      expect((await api.getStatement(null, id)).status).toBe('parsing');
      expect((await failure(api.getToReview(null, id))).status).toBe(409);
      clock += 2500;
      expect((await api.getStatement(null, id)).status).toBe('matching');
      clock += 5000;
      const read = await api.getStatement(null, id);
      expect(read.status).toBe('needs_review');
      expect(read.source).toBe('xlsx');
      expect(read).not.toHaveProperty('readFrom');
    });

    it('takes pasted text with its total, and refuses one without', async () => {
      const paste = { cardLast4: '4821', text: '13/10/26 BIT 150.00' };
      expect((await failure(api.uploadStatement(null, paste))).status).toBe(
        400,
      );
      const { id } = await api.uploadStatement(null, {
        ...paste,
        declaredTotalAgorot: 15000,
      });
      expect((await api.getStatement(null, id)).source).toBe('paste');
    });

    it('answering a charge makes its entry from the charge, once; the last one closes the month', async () => {
      const { lines } = await api.getToReview(null, STATEMENT_ID);
      const netflix = lines.find((l) => l.merchantRaw === 'NETFLIX.COM');
      const { line, entry } = await api.answerLine(null, netflix.id, {
        clientId: 'a-1',
        description: 'Netflix',
        categoryId: 'cat-subscriptions',
      });
      expect(line).toMatchObject({
        matchStatus: 'answered',
        entryId: entry.id,
      });
      expect(entry).toMatchObject({
        amountAgorot: 4990,
        paidWith: 'card',
        cardLast4: '4821',
        occurredOn: '2026-10-11',
        source: 'statement',
        merchant: 'NETFLIX.COM',
        statementLine: { statementId: STATEMENT_ID, lineNo: netflix.lineNo },
      });
      const again = await api.answerLine(null, netflix.id, {
        clientId: 'a-1',
        description: 'Netflix',
        categoryId: 'cat-subscriptions',
      });
      expect(again.entry.id).toBe(entry.id);

      const { lines: left, entries } = await api.getToReview(
        null,
        STATEMENT_ID,
      );
      const [suggested] = left.filter((l) => l.matchStatus === 'suggested');
      await api.confirmLine(null, suggested.id, entries[0].id);
      let n = 0;
      for (const l of left.filter((x) => x.id !== suggested.id)) {
        await api.answerLine(null, l.id, {
          clientId: `b-${(n += 1)}`,
          description: 'Something',
          categoryId: 'cat-other',
        });
      }
      const closed = await api.getStatement(null, STATEMENT_ID);
      expect(closed.status).toBe('closed');
      expect(closed.counts.toAnswer).toBe(0);
      expect(
        (
          await failure(
            api.answerLine(null, netflix.id, {
              clientId: 'a-2',
              description: 'x',
              categoryId: 'cat-other',
            }),
          )
        ).status,
      ).toBe(409);
    });

    it('lists the statements waiting for review, newest first; an unknown status is a 400', async () => {
      const waiting = await api.listStatements(null, {
        status: 'needs_review',
      });
      expect(waiting.map((s) => s.id)).toEqual([STATEMENT_ID]);
      expect(waiting[0].counts.toAnswer).toBe(6);
      expect(await api.listStatements(null, { status: 'closed' })).toEqual([]);
      const { id } = await api.uploadStatement(null, {
        cardLast4: '1234',
        file: { uri: 'file:///s.xlsx', name: 's.xlsx' },
      });
      const { status } = await api.getStatement(null, id); // still being read
      expect(
        (await api.listStatements(null, { status })).map((s) => s.id),
      ).toEqual([id]);
      expect(
        (await failure(api.listStatements(null, { status: 'done' }))).status,
      ).toBe(400);
    });

    it('reads again only a statement the LLM couldn’t', async () => {
      expect(
        (await failure(api.retryStatement(null, STATEMENT_ID))).status,
      ).toBe(409);
    });

    it('names the month a statement covers once it’s read', async () => {
      expect((await api.getStatement(null, STATEMENT_ID)).month).toBe(OCTOBER);
      const { id } = await api.uploadStatement(null, {
        cardLast4: '4821',
        file: { uri: 'file:///max.xlsx', name: 'max.xlsx' },
      });
      expect((await api.getStatement(null, id)).month).toBeNull();
      clock += 10000;
      expect((await api.getStatement(null, id)).month).toBe(OCTOBER);
    });

    describe('fails as what was sent says, once parsed', () => {
      const upload = (statement) =>
        api.uploadStatement(null, { cardLast4: '4821', ...statement });
      const read = async (id) => {
        expect((await api.getStatement(null, id)).status).toBe('parsing');
        clock += 2000;
        return api.getStatement(null, id);
      };

      it.each([
        ['not-max', 'not_max_file'],
        ['llm', 'llm_unreachable'],
        ['broken', 'unknown'],
      ])('a file named …%s… → %s', async (word, code) => {
        const { id } = await upload({
          file: { uri: 'file:///s.xlsx', name: `October-${word}.xlsx` },
        });
        const statement = await read(id);
        expect(statement).toMatchObject({ status: 'failed', month: null });
        expect(statement.error.code).toBe(code);
        expect((await failure(api.getToReview(null, id))).status).toBe(409);
      });

      it('pasted text with another total → totals_mismatch, with both totals', async () => {
        const { id } = await upload({
          text: '13/10/26 BIT 150.00',
          declaredTotalAgorot: 700000,
        });
        expect((await read(id)).error).toEqual({
          code: 'totals_mismatch',
          rowsTotalAgorot: 784000,
          declaredTotalAgorot: 700000,
        });
      });

      it('pasted text with the statement’s total and no word reads fine', async () => {
        const { id } = await upload({
          text: '13/10/26 BIT 150.00',
          declaredTotalAgorot: 784000,
        });
        expect((await read(id)).status).toBe('matching');
      });

      it('Try again after the LLM reads it from the start, this time to the end', async () => {
        const { id } = await upload({
          text: 'llm please',
          declaredTotalAgorot: 784000,
        });
        await read(id);
        await api.retryStatement(null, id);
        expect((await read(id)).status).toBe('matching');
        clock += 10000;
        expect((await api.getStatement(null, id)).status).toBe('needs_review');
      });
    });

    it('Neither leaves a suggested charge to answer, with no suggestion; only a suggested one', async () => {
      const { lines } = await api.getToReview(null, STATEMENT_ID);
      const suggested = lines.find((l) => l.matchStatus === 'suggested');
      const { line } = await api.rejectLine(null, suggested.id);
      expect(line).toMatchObject({
        matchStatus: 'unmatched',
        suggestion: null,
      });
      const after = await api.getToReview(null, STATEMENT_ID);
      expect(after.lines.find((l) => l.id === suggested.id)).toEqual(line);
      expect(after.entries).toEqual([]);
      expect((await failure(api.rejectLine(null, suggested.id))).status).toBe(
        409,
      );
    });
  });

  describe('totals', () => {
    it('gives October as on the canvas, and follows a new entry', async () => {
      const summary = await api.getSummary(null, OCTOBER);
      expect(summary.spentAgorot).toBe(784000);
      expect(summary.categories[0]).toEqual({
        categoryId: 'cat-housing',
        amountAgorot: 320000,
      });
      await api.createEntry(null, NEW);
      expect((await api.getSummary(null, OCTOBER)).spentAgorot).toBe(788500);
    });
  });

  describe('modes', () => {
    it('"offline": every call fails as an unreachable server does (a TypeError)', async () => {
      api.setMode('offline');
      const error = await failure(api.listEntries(null, OCTOBER));
      expect(error).toBeInstanceOf(TypeError);
      expect(error.status).toBeUndefined();
    });

    it('"fails": every call is a 500, and nothing changes', async () => {
      api.setMode('fails');
      expect((await failure(api.createEntry(null, NEW))).status).toBe(500);
      api.setMode('normal');
      const ids = (await api.listEntries(null, OCTOBER)).map((e) => e.clientId);
      expect(ids).not.toContain('c-1');
    });

    it('"slow": answers after 3 s', async () => {
      jest.useFakeTimers();
      try {
        const slow = createFakeFinanceApi({ mode: 'slow' });
        let done = false;
        slow.listCategories(null).then(() => (done = true));
        await jest.advanceTimersByTimeAsync(2900);
        expect(done).toBe(false);
        await jest.advanceTimersByTimeAsync(200);
        expect(done).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });

    it('hands out copies: changing an answer changes nothing kept', async () => {
      const [first] = await api.listEntries(null, OCTOBER);
      first.amountAgorot = 1;
      const [again] = await api.listEntries(null, OCTOBER);
      expect(again.amountAgorot).not.toBe(1);
    });
  });
});

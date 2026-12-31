import { File } from 'expo-file-system';
import { FAKE_API_MODE } from '../../../shared/config/fakeApi';
import { sanitizeName } from '../../../shared/utils/validation';
import {
  CARDS,
  CATEGORIES,
  EXAMPLE_PHOTOS,
  FINANCE_SETTINGS,
  OCTOBER_ENTRIES,
  READING_STEPS,
  STATEMENT,
  STATEMENT_ERRORS,
  STATEMENT_LINES,
  TODAY,
} from '../mocks';
import { CATEGORY_NAME_MAX, categoryNameProblem } from '../utils/categories';
import { monthKey } from '../utils/days';
import { PAID_WITH } from '../utils/filter';
import { typedDescription } from '../utils/format';
import { monthSummary } from '../utils/spending';
import {
  chargeEntry,
  confirmLine as confirmedLines,
  rejectLine as rejectedLines,
  statementSummary,
} from '../utils/statement';

// financeApi.js's functions answered on the phone (the plan's Phase L): the same arguments, the same
// shapes, the same errors — an Error with `status`, or the TypeError of a server that never answers —
// over data kept in memory, seeded from mocks/ (October 2026, its statement waiting). A reload starts
// it afresh. `mode` (EXPO_PUBLIC_FAKE_API): 'normal', 'slow' (3 s a call), 'offline' (every call
// unreachable), 'saves-offline' (reads answer, every change unreachable — the outbox), 'fails' (every
// call a 500). `setMode` is for tests; the app has no switch.
const DELAYS = {
  normal: 300,
  slow: 3000,
  offline: 1500,
  'saves-offline': 300,
  fails: 300,
};
const MATCHED_BY = [
  'amountAgorot',
  'direction',
  'paidWith',
  'cardLast4',
  'occurredOn',
];
const MAX_AGOROT = 2 ** 31 - 1; // the server's integer
const DIRECTIONS = ['expense', 'income', 'refund'];
const TO_ANSWER = new Set(['unmatched', 'suggested']);
const READING = new Set(['received', 'parsing', 'matching']);
const STATUSES = new Set([...READING, 'needs_review', 'closed', 'failed']);
const PARSING_MS = READING_STEPS[0].ms;

// How an uploaded statement fails, so screen 5's errors can be seen: a pasted total other than the
// example statement's → its rows don't add up; a file name or pasted text with `not-max`, `llm` or
// `broken` → not a MAX file, the LLM out of reach (Try again reads it), an unknown error. Else null.
function faultOf({ file, text, declaredTotalAgorot }) {
  const said = (file ? file.name : text).toLowerCase();
  if (said.includes('not-max')) return STATEMENT_ERRORS.notMaxFile;
  if (said.includes('llm')) return STATEMENT_ERRORS.llmUnreachable;
  if (said.includes('broken')) return STATEMENT_ERRORS.unknown;
  if (!file && declaredTotalAgorot !== STATEMENT.declaredTotalAgorot) {
    return {
      code: 'totals_mismatch',
      rowsTotalAgorot: STATEMENT.declaredTotalAgorot,
      declaredTotalAgorot,
    };
  }
  return null;
}

// How long a photo takes to go up, ticked in tenths (onProgress).
const UPLOAD_MS = { normal: 2000, slow: 6000, fails: 300 };

// What the fake keeps of an uploaded photo: its bytes, as a server would (the phone deletes its own copy
// once sent); the uri itself when it can't be read (specs).
async function stored(uri) {
  try {
    return { uri: `data:image/jpeg;base64,${await new File(uri).base64()}` };
  } catch {
    return { uri };
  }
}

const copy = (value) => JSON.parse(JSON.stringify(value));
const httpError = (status, message) =>
  Object.assign(new Error(message), { status });

export function createFakeFinanceApi({
  mode = FAKE_API_MODE,
  delayMs,
  today = TODAY,
  now = () => Date.now(),
} = {}) {
  let next = 0;
  const newId = (kind) => `${kind}-new-${(next += 1)}`;
  const stamp = () => new Date(now()).toISOString();

  // ---- the data ----
  const categories = copy(CATEGORIES);
  const photos = new Map();
  const entries = OCTOBER_ENTRIES.map(({ notSent, ...e }) => {
    e.attachmentIds.forEach((id, i) =>
      photos.set(id, EXAMPLE_PHOTOS[i % EXAMPLE_PHOTOS.length].source),
    );
    const at = `${e.occurredOn}T12:00:00.000Z`;
    return { ...copy(e), createdAt: at, updatedAt: at, deletedAt: null };
  });
  // Your cards: the example ones, in the order first added; the settings' billing day where it has one.
  const cards = CARDS.map((cardLast4, i) => {
    const known = FINANCE_SETTINGS.cards.find((c) => c.cardLast4 === cardLast4);
    return {
      id: `card-${cardLast4}`,
      cardLast4,
      issuer: known?.issuer ?? null,
      billingDay: known?.billingDay ?? 10,
      createdAt: `${today}T0${i}:00:00.000Z`,
    };
  });
  const statements = [{ ...copy(STATEMENT), readFrom: null, fault: null }];
  const lines = copy(STATEMENT_LINES);

  // An entry someone paid by card names one of their cards (README §5) — a statement's answer takes the
  // statement's, so this is asked of creates and edits only.
  function checkCard(e) {
    if (
      e.paidWith === 'card' &&
      !cards.some((c) => c.cardLast4 === e.cardLast4)
    ) {
      throw httpError(400, 'cardLast4 is not one of your cards');
    }
  }
  function cardOf(id) {
    const card = cards.find((c) => c.id === id);
    if (!card) throw httpError(404, 'Card not found');
    return card;
  }
  // When each card was last picked: the newest live entry with it, by when it was added (an entry for
  // yesterday added now still puts its card first).
  function lastUsed() {
    const at = new Map();
    entries
      .filter((e) => !e.deletedAt && e.cardLast4)
      .forEach((e) => {
        if (!(at.get(e.cardLast4) >= e.createdAt))
          at.set(e.cardLast4, e.createdAt);
      });
    return at;
  }

  // ---- each call ----
  const respond = async (answer, change = false) => {
    const ms =
      delayMs ?? (change && mode === 'saves-offline' ? 1500 : DELAYS[mode]);
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
    if (mode === 'offline' || (change && mode === 'saves-offline')) {
      throw new TypeError('Network request failed');
    }
    if (mode === 'fails') throw httpError(500, 'Internal server error');
    const result = answer();
    return result === undefined ? undefined : copy(result);
  };
  // A call that changes anything (POST, PATCH, DELETE).
  const change = (answer) => respond(answer, true);

  const live = (id) => {
    const entry = entries.find((e) => e.id === id && !e.deletedAt);
    if (!entry) throw httpError(404, 'Entry not found');
    return entry;
  };
  const shown = ({ deletedAt, ...entry }) => entry;
  const activeCategory = (id) =>
    categories.find((c) => c.id === id && !c.archivedAt);

  // The checks the server makes of an entry's fields (README §5).
  function checkEntry(e) {
    if (
      !Number.isInteger(e.amountAgorot) ||
      e.amountAgorot <= 0 ||
      e.amountAgorot > MAX_AGOROT
    ) {
      throw httpError(400, 'amountAgorot must be a whole number above 0');
    }
    if (!DIRECTIONS.includes(e.direction)) {
      throw httpError(400, 'direction is not one of expense, income, refund');
    }
    if (!PAID_WITH.includes(e.paidWith)) {
      throw httpError(400, 'paidWith is not a known way to pay');
    }
    if (
      e.paidWith === 'card' ? !/^\d{4}$/.test(e.cardLast4 ?? '') : e.cardLast4
    ) {
      throw httpError(400, 'cardLast4 is 4 digits, and only for a card');
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(e.occurredOn ?? '') ||
      e.occurredOn > today
    ) {
      throw httpError(400, 'occurredOn must be a day, not in the future');
    }
    if (!categories.some((c) => c.id === e.categoryId)) {
      throw httpError(400, 'categoryId is not one of your categories');
    }
    if (
      typeof e.description !== 'string' ||
      typedDescription(e.description) !== e.description
    ) {
      throw httpError(
        400,
        'description must be up to 100 English or Hebrew letters, digits and -, with single spaces',
      );
    }
  }

  // A charge whose entry changed what it's matched by, or went: to answer again.
  function unmatch(entry) {
    const line = lines.find((l) => l.entryId === entry.id);
    if (line) {
      Object.assign(line, {
        matchStatus: 'unmatched',
        entryId: null,
        suggestion: null,
      });
      const statement = statements.find((s) => s.id === line.statementId);
      if (statement.status === 'closed') statement.status = 'needs_review';
    }
    entry.statementLine = null;
  }

  function addEntry(fields, own = {}) {
    const at = stamp();
    const entry = {
      id: newId('entry'),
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
      createdAt: at,
      updatedAt: at,
      deletedAt: null,
      ...own,
    };
    checkEntry(entry);
    if (!activeCategory(entry.categoryId)) {
      throw httpError(400, 'categoryId is archived');
    }
    entries.push(entry);
    return entry;
  }

  // A statement being read moves through READING_STEPS' timing, then waits for review — or is closed
  // when every charge is already reported. One with a `fault` fails once parsed.
  function statementOf(id) {
    const statement = statements.find((s) => s.id === id);
    if (!statement) throw httpError(404, 'Statement not found');
    if (READING.has(statement.status)) {
      let elapsed = now() - statement.readFrom;
      if (statement.fault && elapsed >= PARSING_MS) {
        Object.assign(statement, { status: 'failed', error: statement.fault });
        return statement;
      }
      const step = READING_STEPS.find((s) => (elapsed -= s.ms) < 0);
      statement.status = step?.status ?? afterReading(statement);
    }
    return statement;
  }
  const linesOf = (id) => lines.filter((l) => l.statementId === id);
  const afterReading = (statement) =>
    linesOf(statement.id).some((l) => TO_ANSWER.has(l.matchStatus))
      ? 'needs_review'
      : 'closed';
  function closeIfDone(statement) {
    if (afterReading(statement) === 'closed') statement.status = 'closed';
  }
  function withCounts({ readFrom, fault, ...statement }) {
    const all = linesOf(statement.id);
    const { toAnswer, reported, month } = statementSummary(all);
    const read =
      !READING.has(statement.status) && statement.status !== 'failed';
    return {
      ...statement,
      month: read && month ? monthKey(month) : null,
      counts: { lines: all.length, reported, toAnswer },
    };
  }
  function lineToAnswer(lineId) {
    const line = lines.find((l) => l.id === lineId);
    if (!line) throw httpError(404, 'Statement line not found');
    if (!TO_ANSWER.has(line.matchStatus)) {
      throw httpError(409, 'This charge is already answered');
    }
    return line;
  }

  return {
    setMode(m) {
      mode = m;
    },

    // ---- entries ----
    listEntries: (token, month) =>
      respond(() => {
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) {
          throw httpError(400, 'month must be like 2027-01');
        }
        return entries
          .filter((e) => !e.deletedAt && e.occurredOn.startsWith(`${month}-`))
          .sort(
            (a, b) =>
              b.occurredOn.localeCompare(a.occurredOn) ||
              b.createdAt.localeCompare(a.createdAt),
          )
          .map(shown);
      }),

    createEntry: (token, fields) =>
      change(() => {
        if (!/^[\w-]{1,64}$/.test(fields.clientId ?? '')) {
          throw httpError(400, 'clientId must be a short id');
        }
        const sent = entries.find((e) => e.clientId === fields.clientId);
        if (sent) return shown(sent);
        checkCard(fields);
        return shown(addEntry(fields));
      }),

    updateEntry: (token, id, changes) =>
      change(() => {
        const entry = live(id);
        const { clientId, id: _, ...allowed } = changes;
        const edited = { ...entry, ...allowed };
        edited.description = edited.description?.trim();
        checkEntry(edited);
        if (
          edited.paidWith !== entry.paidWith ||
          edited.cardLast4 !== entry.cardLast4
        ) {
          checkCard(edited);
        }
        if (MATCHED_BY.some((key) => edited[key] !== entry[key])) {
          unmatch(entry);
          edited.statementLine = null;
        }
        Object.assign(entry, edited, { updatedAt: stamp() });
        return shown(entry);
      }),

    deleteEntry: (token, id) =>
      change(() => {
        const entry = live(id);
        unmatch(entry);
        entry.deletedAt = stamp();
      }),

    // ---- photos ----
    // Goes up in tenths first (onProgress) — unless the server can't be reached at all.
    uploadAttachment: async (token, entryId, photo, onProgress) => {
      if (mode !== 'offline' && mode !== 'saves-offline') {
        const ms = delayMs ?? UPLOAD_MS[mode];
        for (let tenth = 1; tenth <= 10; tenth += 1) {
          if (ms) await new Promise((resolve) => setTimeout(resolve, ms / 10));
          onProgress?.(tenth / 10);
        }
      }
      const image = await stored(photo.uri);
      return change(() => {
        const entry = live(entryId);
        const id = newId('attachment');
        photos.set(id, image);
        entry.attachmentIds.push(id);
        return { id };
      });
    },

    // The example receipt or the picked file itself: what an <Image> loads, as the real one's.
    attachmentImage: async (token, id) => {
      if (!photos.has(id)) throw httpError(404, 'Attachment not found');
      return photos.get(id);
    },

    deleteAttachment: (token, id) =>
      change(() => {
        const entry = entries.find((e) => e.attachmentIds.includes(id));
        if (!entry) throw httpError(404, 'Attachment not found');
        entry.attachmentIds = entry.attachmentIds.filter((a) => a !== id);
        photos.delete(id);
      }),

    // ---- cards ----
    listCards: () =>
      respond(() => {
        const used = lastUsed();
        return [...cards]
          .sort(
            (a, b) =>
              (used.get(b.cardLast4) ?? '').localeCompare(
                used.get(a.cardLast4) ?? '',
              ) || a.createdAt.localeCompare(b.createdAt),
          )
          .map(copy);
      }),

    createCard: (token, { cardLast4 } = {}) =>
      change(() => {
        if (!/^\d{4}$/.test(cardLast4 ?? '')) {
          throw httpError(400, 'cardLast4 is 4 digits');
        }
        if (cards.some((c) => c.cardLast4 === cardLast4)) {
          throw httpError(409, 'You already have this card');
        }
        const card = {
          id: newId('card'),
          cardLast4,
          issuer: null,
          billingDay: 10,
          createdAt: stamp(),
        };
        cards.push(card);
        return copy(card);
      }),

    updateCard: (token, id, { billingDay } = {}) =>
      change(() => {
        const card = cardOf(id);
        if (
          !Number.isInteger(billingDay) ||
          billingDay < 1 ||
          billingDay > 31
        ) {
          throw httpError(400, 'billingDay is a day of the month, 1–31');
        }
        card.billingDay = billingDay;
        return copy(card);
      }),

    deleteCard: (token, id) =>
      change(() => {
        cards.splice(cards.indexOf(cardOf(id)), 1);
      }),

    // ---- categories ----
    listCategories: () =>
      respond(() => [...categories].sort((a, b) => a.sortOrder - b.sortOrder)),

    createCategory: (token, { name = '', icon }) =>
      change(() => {
        const problem = categoryProblem(name, icon, categories);
        if (problem) throw problem;
        const category = {
          id: newId('cat'),
          name: name.trim(),
          icon,
          kind: 'expense',
          sortOrder: Math.max(0, ...categories.map((c) => c.sortOrder)) + 1,
          archivedAt: null,
        };
        categories.push(category);
        return category;
      }),

    updateCategory: (token, id, { name, icon, archived }) =>
      change(() => {
        const category = categories.find((c) => c.id === id);
        if (!category) throw httpError(404, 'Category not found');
        const others = categories.filter((c) => c.id !== id);
        const problem = categoryProblem(
          name ?? category.name,
          icon ?? category.icon,
          archived === false || (!category.archivedAt && archived !== true)
            ? others
            : [],
        );
        if (problem) throw problem;
        if (name !== undefined) category.name = name.trim();
        if (icon !== undefined) category.icon = icon;
        if (archived !== undefined) {
          category.archivedAt = archived ? stamp() : null;
        }
        return category;
      }),

    // ---- the monthly check ----
    // Either kind is read as the example October statement's charges, afresh.
    uploadStatement: (token, statement) =>
      change(() => {
        if (!/^\d{4}$/.test(statement.cardLast4 ?? '')) {
          throw httpError(400, 'cardLast4 is 4 digits');
        }
        const paste = !statement.file;
        if (paste && !statement.text?.trim()) {
          throw httpError(400, 'text is required');
        }
        if (paste && !Number.isInteger(statement.declaredTotalAgorot)) {
          throw httpError(400, 'declaredTotalAgorot must be a whole number');
        }
        const id = newId('statement');
        statements.push({
          id,
          cardLast4: statement.cardLast4,
          chargeDate: null,
          source: paste ? 'paste' : 'xlsx',
          declaredTotalAgorot: paste
            ? statement.declaredTotalAgorot
            : STATEMENT.declaredTotalAgorot,
          status: 'received',
          error: null,
          createdAt: stamp(),
          readFrom: now(),
          fault: faultOf(statement),
        });
        const fresh = STATEMENT_LINES.map((l) => ({
          ...copy(l),
          id: newId('line'),
          statementId: id,
          matchStatus: 'unmatched',
          entryId: null,
          suggestion: null,
        }));
        lines.push(...fresh);
        return { id };
      }),

    listStatements: (token, { status } = {}) =>
      respond(() => {
        if (!STATUSES.has(status)) throw httpError(400, 'Unknown status');
        return statements
          .map((s) => statementOf(s.id))
          .filter((s) => s.status === status)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map(withCounts);
      }),

    getStatement: (token, id) => respond(() => withCounts(statementOf(id))),

    retryStatement: (token, id) =>
      change(() => {
        const statement = statementOf(id);
        if (statement.error?.code !== 'llm_unreachable') {
          throw httpError(
            409,
            'Only a statement the LLM couldn’t read is read again',
          );
        }
        Object.assign(statement, {
          status: 'received',
          error: null,
          readFrom: now(),
          fault: null, // the LLM answers this time
        });
        return { id };
      }),

    getToReview: (token, id) =>
      respond(() => {
        const statement = statementOf(id);
        if (READING.has(statement.status) || statement.status === 'failed') {
          throw httpError(409, 'The statement isn’t read yet');
        }
        const toAnswer = linesOf(id).filter((l) =>
          TO_ANSWER.has(l.matchStatus),
        );
        const named = new Set(
          toAnswer.flatMap((l) => l.suggestion?.candidateEntryIds ?? []),
        );
        return {
          lines: toAnswer,
          entries: entries
            .filter((e) => named.has(e.id) && !e.deletedAt)
            .map(shown),
        };
      }),

    answerLine: (token, lineId, { clientId, description, categoryId }) =>
      change(() => {
        const sent = entries.find((e) => clientId && e.clientId === clientId);
        if (sent) {
          return {
            line: lines.find((l) => l.entryId === sent.id),
            entry: shown(sent),
          };
        }
        if (!clientId) throw httpError(400, 'clientId is required');
        if (!description?.trim()) {
          throw httpError(400, 'description is required');
        }
        const line = lineToAnswer(lineId);
        const statement = statementOf(line.statementId);
        const entry = addEntry(
          {
            ...chargeEntry(line, statement.cardLast4),
            clientId,
            description,
            categoryId,
          },
          {
            source: 'statement',
            merchant: line.merchantRaw,
            statementLine: { statementId: statement.id, lineNo: line.lineNo },
          },
        );
        Object.assign(line, {
          matchStatus: 'answered',
          entryId: entry.id,
          suggestion: null,
        });
        closeIfDone(statement);
        return { line, entry: shown(entry) };
      }),

    confirmLine: (token, lineId, entryId) =>
      change(() => {
        const line = lineToAnswer(lineId);
        const entry = live(entryId);
        const statement = statementOf(line.statementId);
        const updated = confirmedLines(linesOf(statement.id), lineId, entryId);
        for (const l of updated) {
          Object.assign(
            lines.find((x) => x.id === l.id),
            l,
          );
        }
        entry.merchant = line.merchantRaw;
        entry.statementLine = {
          statementId: statement.id,
          lineNo: line.lineNo,
        };
        closeIfDone(statement);
        return { line };
      }),

    // "Neither": only a suggested charge — one with nothing suggested has nothing to say no to.
    rejectLine: (token, lineId) =>
      change(() => {
        const line = lineToAnswer(lineId);
        if (line.matchStatus !== 'suggested') {
          throw httpError(409, 'This charge has no suggestion');
        }
        const [rejected] = rejectedLines([line], lineId);
        Object.assign(line, rejected);
        return { line };
      }),

    // ---- totals ----
    getSummary: (token, month) =>
      respond(() =>
        monthSummary(
          month,
          entries.filter(
            (e) => !e.deletedAt && e.occurredOn.startsWith(`${month}-`),
          ),
          categories,
        ),
      ),
  };
}

// A category's name and icon as the server checks them: `400` for a blank name or one with other
// characters than English and Hebrew letters and single spaces, or no icon; `409` for the name of
// one of `others` still active.
function categoryProblem(name, icon, others) {
  const problem = categoryNameProblem(name, others);
  if (problem === 'finance.categoryNameRequired') {
    return httpError(400, 'name is required');
  }
  if (
    sanitizeName(name).trim() !== name.trim() ||
    name.trim().length > CATEGORY_NAME_MAX
  ) {
    return httpError(
      400,
      'name must be 1 to 30 English or Hebrew letters, with single spaces',
    );
  }
  if (!/^[a-z0-9-]{1,50}$/.test(icon ?? '')) {
    return httpError(400, 'icon must be the name of an icon');
  }
  if (problem)
    return httpError(409, 'You already have a category by that name');
  return null;
}

// The one the app uses (api.js), in the dev server's mode.
export default createFakeFinanceApi();

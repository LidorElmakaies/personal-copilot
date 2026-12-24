import { EXAMPLE_PHOTOS } from '../../../../assets/example-photos';
import { ENTRIES } from './entries';
import { STATEMENT, STATEMENT_LINES } from './statement';

// The fake API's seed and the stories' and specs' data — see frontend.md's "The finance example data".
export { EXAMPLE_PHOTOS };
export { CATEGORIES } from './categories';
export { TODAY } from './entries';
export {
  PASTE_SAMPLE,
  READING_STEPS,
  STATEMENT,
  STATEMENT_ANSWER,
  STATEMENT_ERRORS,
  STATEMENT_LINES,
} from './statement';

export const FINANCE_SETTINGS = {
  cards: [{ cardLast4: '4821', issuer: 'MAX', billingDay: 10 }],
  reminders: { enabled: true, hour: 21, minute: 0 },
};

// The cards used, the last one first (the fake API's cards are seeded from these).
export const CARDS = ['4821', '5520', '1177', '9034', '2468', '7715'];

// An entry's photos: its first attachment, the first example…
export const photosOf = (entry) =>
  entry.attachmentIds.map((id, i) => ({
    ...EXAMPLE_PHOTOS[i % EXAMPLE_PHOTOS.length],
    id,
  }));

// Stands in for the camera (one photo) and the gallery (two) in stories and specs; the app uses the
// real pickers (financeSlice's pickPhotos).
let picked = 0;
export const pickExamplePhotos = (source) =>
  Array.from({ length: source === 'camera' ? 1 : 2 }, () => {
    const example = EXAMPLE_PHOTOS[picked % EXAMPLE_PHOTOS.length];
    picked += 1;
    return { ...example, id: `picked-${picked}` };
  });

// The same cards as chips (`CardChips`), with the issuer where the settings know it — for the screens not
// on the finance slice yet (the monthly check, an entry's edit, a charge's answer).
export const STATEMENT_CARDS = CARDS.map((last4) => ({
  last4,
  issuer: FINANCE_SETTINGS.cards.find((c) => c.cardLast4 === last4)?.issuer,
}));

// What Choose file… picks.
export const EXAMPLE_STATEMENT_FILE = { name: 'MAX-October-2026.xlsx' };

const lineOf = new Map(
  STATEMENT_LINES.filter((l) => l.entryId).map((l) => [l.entryId, l]),
);

// October's entries, each with the statement line it's matched to — the fake API's seed.
export const OCTOBER_ENTRIES = ENTRIES.map((e) => {
  const l = lineOf.get(e.id);
  return {
    ...e,
    statementLine: l ? { statementId: STATEMENT.id, lineNo: l.lineNo } : null,
  };
});

import fake from './financeApi.fake';

// What the finance thunks call: financeApi.js's functions, all from the fake for now (Phase L). Phase B
// moves one area at a time to `import * as real from './financeApi'` — categories and entries (B2),
// the summary (B3), photos (B5), the monthly check (B6–B8) — and B12 drops the fake from the app.
export default fake;

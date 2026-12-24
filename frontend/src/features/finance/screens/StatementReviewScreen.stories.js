import {
  CATEGORIES,
  OCTOBER_ENTRIES,
  STATEMENT_ANSWER,
  STATEMENT_CARDS,
  STATEMENT_LINES,
} from '../mocks';
import StatementReviewScreen from './StatementReviewScreen';

const TO_ANSWER = ['unmatched', 'suggested'];
const toAnswer = STATEMENT_LINES.filter((l) =>
  TO_ANSWER.includes(l.matchStatus),
);
const only = (status) => toAnswer.filter((l) => l.matchStatus === status);

export default {
  component: StatementReviewScreen,
  parameters: { layout: 'fullscreen', language: 'en' },
  args: { id: STATEMENT_ANSWER.id },
};

// The review as the finance slice holds it once loaded (read-only: Yes, Neither and answers send nothing
// here — the live one is reached from the Finance tab's banner).
const CARDS = STATEMENT_CARDS.map(({ last4, issuer }) => ({
  id: `card-${last4}`,
  cardLast4: last4,
  issuer: issuer ?? null,
  billingDay: 10,
  createdAt: '2026-10-27T00:00:00.000Z',
}));
const review = (lines, own = {}) => ({
  finance: {
    month: '2026-10',
    months: {},
    categories: { items: CATEGORIES, status: 'succeeded', error: null },
    cards: { items: CARDS, status: 'succeeded', error: null },
    outbox: [],
    photoQueue: [],
    photoSending: null,
    images: {},
    review: {
      id: STATEMENT_ANSWER.id,
      statement: STATEMENT_ANSWER,
      lines,
      entries: OCTOBER_ENTRIES,
      status: 'succeeded',
      error: null,
      confirmed: 0,
      answered: 0,
      ...own,
    },
  },
});

// As drawn: one question, 5 not reported.
export const AsDrawn = { parameters: { state: review(toAnswer) } };
export const NoQuestions = { parameters: { state: review(only('unmatched')) } };
export const OnlyQuestions = {
  parameters: { state: review(only('suggested')) },
};
// A month with 30 not reported.
export const ThirtyUnreported = {
  parameters: {
    state: review(
      Array.from({ length: 30 }, (_, i) => ({
        ...only('unmatched')[i % 5],
        id: `story-${i}`,
      })),
    ),
  },
};
// Nothing left to answer: the month is closed — 1 Yes and 5 answers given here.
export const Closed = {
  parameters: { state: review([], { confirmed: 1, answered: 5 }) },
};
export const Loading = {
  parameters: {
    state: review(null, { statement: null, status: 'loading' }),
  },
};
export const Unreachable = {
  parameters: {
    state: review(null, {
      statement: null,
      status: 'failed',
      error: { message: 'Network request failed', unreachable: true },
    }),
  },
};
export const Hebrew = {
  parameters: { language: 'he', state: review(toAnswer) },
};

import { STATEMENT_ANSWER, STATEMENT_ERRORS } from '../mocks';
import StatementReadingScreen from './StatementReadingScreen';

export default {
  component: StatementReadingScreen,
  parameters: { layout: 'fullscreen', language: 'en' },
  args: { id: STATEMENT_ANSWER.id },
};

// The statement as screen 5 last asked it (read-only: it isn't asked again here).
const at = (status, own = {}) => ({
  finance: {
    statements: {
      [STATEMENT_ANSWER.id]: {
        item: { ...STATEMENT_ANSWER, status, error: null, ...own },
        status: 'succeeded',
        error: null,
      },
    },
  },
});
const failed = (error, source = 'xlsx') =>
  at('failed', { error, source, month: null });

export const Parsing = { parameters: { state: at('parsing') } };
export const Matching = { parameters: { state: at('matching') } };
export const TotalsMismatch = {
  parameters: { state: failed(STATEMENT_ERRORS.totalsMismatch, 'paste') },
};
export const NotMaxFile = {
  parameters: { state: failed(STATEMENT_ERRORS.notMaxFile) },
};
export const LlmUnreachable = {
  parameters: { state: failed(STATEMENT_ERRORS.llmUnreachable, 'paste') },
};
export const Unknown = {
  parameters: { state: failed(STATEMENT_ERRORS.unknown) },
};
export const Hebrew = {
  parameters: { language: 'he', state: at('matching') },
};
export const HebrewTotalsMismatch = {
  parameters: {
    language: 'he',
    state: failed(STATEMENT_ERRORS.totalsMismatch, 'paste'),
  },
};

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { createFakeFinanceApi } from '../services/financeApi.fake';
import financeReducer from '../store/financeSlice';
import { setToday } from '../utils/today';
import StatementReadingScreen from './StatementReadingScreen';

setToday('2026-10-27'); // the example data's day

// Screen 5 over a real store and a fresh fake API each test, on the fake clock: it polls the statement it
// was given, steps from its status, then is done — or shows its error.
let mockApi;
jest.mock('../services/api', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_, key) => mockApi[key] }),
}));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn() },
}));
jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({ colors: {}, isDark: true }),
}));
jest.mock('../../../shared/i18n/translate', () => ({
  useTranslate: () => (key) => key,
}));
jest.mock(
  '../../../shared/components/base/buttons/BackButton',
  () => () => null,
);
jest.mock('../../../shared/components/composite/AmbientBackground', () => {
  return ({ children }) => children;
});
jest.mock('../components/StatementProgress', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ status, source, lineCount }) => (
    <Text>{`${status} ${source} ${lineCount ?? '-'}`}</Text>
  );
});
jest.mock('../components/StatementError', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ error, source, onRetry }) => (
    <Text onPress={onRetry}>{`${error.code} ${source}`}</Text>
  );
});

const pass = (ms) => act(() => jest.advanceTimersByTimeAsync(ms));
const shown = () => screen.getByText(/ (file|text)/).props.children;
const upload = (statement) =>
  mockApi.uploadStatement(null, { cardLast4: '4821', ...statement });
const file = (name = 'MAX.xlsx') => ({
  file: { uri: `file:///${name}`, name },
});

async function renderScreen(id, onDone = jest.fn()) {
  const store = configureStore({ reducer: { finance: financeReducer } });
  const view = await render(
    <Provider store={store}>
      <StatementReadingScreen id={id} onDone={onDone} />
    </Provider>,
  );
  await pass(0);
  return { onDone, ...view };
}

describe('StatementReadingScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockApi = createFakeFinanceApi({ delayMs: 0 });
  });
  afterEach(() => jest.useRealTimers());

  it('follows the statement’s steps, then is done once, with its id', async () => {
    const { id } = await upload(file());
    const { onDone } = await renderScreen(id);
    expect(shown()).toBe('parsing file -');
    await pass(2000);
    expect(shown()).toBe('matching file 42');
    await pass(2000);
    expect(shown()).toBe('needs_review file 42');
    expect(onDone).not.toHaveBeenCalled();
    await pass(800);
    await pass(10000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(id);
  });

  it('says pasted text was received for a paste', async () => {
    const { id } = await upload({
      text: 'BIT 150',
      declaredTotalAgorot: 784000,
    });
    await renderScreen(id);
    expect(shown()).toBe('parsing text -');
  });

  it('is never done after it was left', async () => {
    const { id } = await upload(file());
    const { onDone, unmount } = await renderScreen(id);
    await unmount();
    await pass(10000);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('shows why it failed and stays', async () => {
    const { id } = await upload(file('October-not-max.xlsx'));
    const { onDone } = await renderScreen(id);
    await pass(2000);
    expect(shown()).toBe('not_max_file file');
    await pass(10000);
    expect(shown()).toBe('not_max_file file');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('a wrong pasted total: totals_mismatch, as text', async () => {
    const { id } = await upload({
      text: 'BIT 150',
      declaredTotalAgorot: 15000,
    });
    await renderScreen(id);
    await pass(2000);
    expect(shown()).toBe('totals_mismatch text');
  });

  it('Try again after the LLM reads it from the start, to the end', async () => {
    const { id } = await upload(file('October-llm.xlsx'));
    const { onDone } = await renderScreen(id);
    await pass(2000);
    await fireEvent.press(screen.getByText('llm_unreachable file'));
    await pass(0);
    expect(shown()).toBe('parsing file -');
    await pass(2000);
    await pass(2000);
    await pass(800);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('keeps asking while the server is out of reach', async () => {
    const { id } = await upload(file());
    const { onDone } = await renderScreen(id);
    mockApi.setMode('offline');
    for (let s = 0; s < 3; s += 1) await pass(1000);
    expect(shown()).toBe('parsing file -');
    mockApi.setMode('normal');
    for (let s = 0; s < 3; s += 1) await pass(1000);
    await pass(800);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a statement the server doesn’t have: the unknown error', async () => {
    await renderScreen('statement-none');
    expect(shown()).toBe('unknown file');
  });
});

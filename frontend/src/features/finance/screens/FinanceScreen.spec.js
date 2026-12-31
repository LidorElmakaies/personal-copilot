import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../../account/store/authSlice';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Provider } from 'react-redux';
import languageReducer, {
  setLanguage,
} from '../../../shared/i18n/languageSlice';
import api from '../services/api';
import financeReducer, {
  createEntry,
  refreshFinance,
  sendOutbox,
} from '../store/financeSlice';
import { setToday } from '../utils/today';
import FinanceScreen from './FinanceScreen';

setToday('2026-10-27'); // the example data's day

// Screen 1 over the finance slice and the fake API (no delay): what it shows while loading, once
// loaded, when it can't load, and on another month. The parts it's made of have their own specs and
// stories; here they say only what they were given.
jest.mock('../services/api', () => {
  const { createFakeFinanceApi } = jest.requireActual(
    '../services/financeApi.fake',
  );
  return { __esModule: true, default: createFakeFinanceApi({ delayMs: 0 }) };
});
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useIsFocused: () => true,
}));
jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    isDark: true,
  }),
}));
jest.mock('../../../shared/components/composite/AmbientBackground', () => {
  return ({ children }) => children;
});
jest.mock('../../../shared/components/base/layout/GlowCard', () => {
  const { View } = jest.requireActual('react-native');
  return ({ children }) => <View>{children}</View>;
});
jest.mock('../../../shared/components/base/buttons/GradientButton', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ label, onPress }) => <Text onPress={onPress}>{label}</Text>;
});
jest.mock(
  '../../../shared/components/base/buttons/FloatingButton',
  () => () => null,
);
jest.mock('../components/ReviewBanner', () => {
  const { Text } = jest.requireActual('react-native');
  return () => <Text>review banner</Text>;
});
jest.mock('../components/SpentCard', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ spent, totals }) => (
    <Text testID="spent">{`${spent} · ${totals[0]?.name}`}</Text>
  );
});
jest.mock('../components/EntryList', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ entries }) => <Text testID="entries">{entries.length}</Text>;
});
jest.mock('../components/QuickAddSheet', () => () => null);
jest.mock('../components/FilterSheet', () => () => null);
jest.mock('../components/NewCategorySheet', () => () => null);

async function renderScreen() {
  const store = configureStore({
    reducer: {
      language: languageReducer,
      finance: financeReducer,
      auth: authReducer,
    },
  });
  store.dispatch(setLanguage('en'));
  await render(
    <Provider store={store}>
      <FinanceScreen />
    </Provider>,
  );
  return store;
}

describe('FinanceScreen', () => {
  beforeEach(() => api.setMode('normal'));

  it('loads October: loading first, then its total, bars and entries', async () => {
    await renderScreen();
    expect(await screen.findByTestId('spent')).toHaveTextContent(
      '784000 · Housing',
    );
    expect(screen.getByTestId('entries')).toHaveTextContent(/^\d{2}$/);
    expect(screen.getByText('review banner')).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('shows Loading… until the month is here', async () => {
    let answer;
    const list = jest
      .spyOn(api, 'listEntries')
      .mockImplementation(() => new Promise((r) => (answer = r)));
    await renderScreen();
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(screen.queryByTestId('entries')).toBeNull();
    await answer([]);
    expect(await screen.findByText('Nothing yet this month')).toBeTruthy();
    list.mockRestore();
  });

  it('"fails": the error with Retry, which loads it once it works', async () => {
    api.setMode('fails');
    await renderScreen();
    expect(await screen.findByText("Couldn't load this month.")).toBeTruthy();
    api.setMode('normal');
    await fireEvent.press(screen.getByText('Retry'));
    expect(await screen.findByTestId('spent')).toBeTruthy();
    expect(screen.queryByText('Retry')).toBeNull();
  });

  it('"offline": says the server is out of reach', async () => {
    api.setMode('offline');
    await renderScreen();
    expect(
      await screen.findByText("Can't reach the server — you can still add"),
    ).toBeTruthy();
    expect(screen.getByText('Retry')).toBeTruthy();
  });

  it('a Save that waits: the notice says the server is out of reach, then counts it, then goes', async () => {
    const store = await renderScreen();
    await screen.findByTestId('spent');
    expect(screen.queryByText(/waiting for the server|Can't reach/)).toBeNull();
    api.setMode('offline');
    await act(() =>
      store.dispatch(
        createEntry({
          clientId: 'fs-l4',
          occurredOn: '2026-10-27',
          amountAgorot: 100,
          direction: 'expense',
          categoryId: 'cat-other',
          paidWith: 'cash',
          cardLast4: null,
          description: 'Gum',
        }),
      ),
    );
    expect(
      await screen.findByText("Can't reach the server — you can still add"),
    ).toBeTruthy();
    api.setMode('normal');
    await act(() => store.dispatch(refreshFinance())); // the server answers again; it still waits
    expect(
      await screen.findByText('1 entry waiting for the server'),
    ).toBeTruthy();
    await act(() => store.dispatch(sendOutbox()));
    await waitFor(() =>
      expect(
        screen.queryByText(/waiting for the server|Can't reach/),
      ).toBeNull(),
    );
  });

  it('‹ loads September: empty, no banner; › back to October', async () => {
    await renderScreen();
    await screen.findByTestId('spent');
    await fireEvent.press(screen.getByLabelText(/previous month/i));
    expect(await screen.findByText('Nothing yet this month')).toBeTruthy();
    expect(screen.getByText('September 2026')).toBeTruthy();
    expect(screen.queryByText('review banner')).toBeNull();
    await fireEvent.press(screen.getByLabelText(/next month/i));
    expect(await screen.findByTestId('spent')).toBeTruthy();
  });
});

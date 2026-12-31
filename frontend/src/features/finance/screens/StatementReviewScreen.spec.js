import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { Provider } from 'react-redux';
import { router } from 'expo-router';
import languageReducer, {
  setLanguage,
} from '../../../shared/i18n/languageSlice';
import { createFakeFinanceApi } from '../services/financeApi.fake';
import financeReducer from '../store/financeSlice';
import { setToday } from '../utils/today';
import StatementReviewScreen from './StatementReviewScreen';

setToday('2026-10-27'); // the example data's day

// Screen 6 over a real store and a fresh fake API each test (October's example statement): what it shows,
// and that each Yes, Neither and answer reaches the server.
let mockApi;
jest.mock('../services/api', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_, key) => mockApi[key] }),
}));
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), dismissTo: jest.fn() },
}));
// Only what's on screen is tested here, not the motion.
jest.mock('react-native-reanimated', () => {
  const { Text, View } = jest.requireActual('react-native');
  const motion = { duration: () => undefined };
  return {
    __esModule: true,
    default: { Text, View },
    FadeIn: motion,
    FadeOut: motion,
    LinearTransition: motion,
  };
});
jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    isDark: true,
  }),
}));
jest.mock(
  '../../../shared/components/base/buttons/BackButton',
  () => () => null,
);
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

// It has its own spec: here, which charge it's on and its two ways on. Save answers it as "Something".
let mockAnswers = 0;
jest.mock('../components/QuickAddSheet', () => {
  const { Text, View } = jest.requireActual('react-native');
  return ({ charge, onSave, onSkip }) =>
    charge ? (
      <View>
        <Text testID="answering">
          {`${charge.n}/${charge.total} ${charge.line.merchantRaw}`}
        </Text>
        <Text
          testID="answer-save"
          onPress={() => {
            mockAnswers += 1;
            onSave(
              {
                clientId: `answer-${mockAnswers}`,
                description: 'Something',
                categoryId: 'cat-other',
              },
              [],
            ).catch(() => {});
          }}
        />
        <Text testID="answer-skip" onPress={onSkip} />
      </View>
    ) : null;
});

const ID = 'statement-2026-10-4821';
// The fake answers on the next turns: let them land.
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
const press = async (target) => {
  await fireEvent.press(target);
  await settle();
  await settle();
};

async function renderScreen() {
  const store = configureStore({
    reducer: { language: languageReducer, finance: financeReducer },
  });
  store.dispatch(setLanguage('en'));
  await render(
    <Provider store={store}>
      <StatementReviewScreen id={ID} />
    </Provider>,
  );
  await settle();
  await settle();
}

const rows = () => screen.queryAllByTestId(/^unreported-/).length;
const onServer = async () => (await mockApi.getToReview(null, ID)).lines;

describe('StatementReviewScreen', () => {
  beforeEach(() => {
    mockApi = createFakeFinanceApi({ delayMs: 0 });
  });

  it('is as drawn', async () => {
    await renderScreen();
    expect(screen.getByText(/October · .*MAX ••4821/)).toBeTruthy();
    expect(screen.getByText(/42 lines · 36 already reported ✓/)).toBeTruthy();
    expect(screen.getByText('Is this yours? · 1')).toBeTruthy();
    expect(screen.getByText('Not reported · 5')).toBeTruthy();
    expect(rows()).toBe(5);
  });

  it('Yes counts it as reported, and its card goes — on the server too', async () => {
    await renderScreen();
    await press(screen.getByTestId('match-yes'));
    expect(screen.getByText(/37 already reported/)).toBeTruthy();
    expect(screen.queryByText(/Is this yours/)).toBeNull();
    expect(rows()).toBe(5);
    expect((await onServer()).some((l) => l.matchStatus === 'suggested')).toBe(
      false,
    );
  });

  it('Neither moves it to the list, for good', async () => {
    await renderScreen();
    await press(screen.getByTestId('match-neither'));
    expect(screen.getByText(/36 already reported/)).toBeTruthy();
    expect(screen.queryByText(/Is this yours/)).toBeNull();
    expect(screen.getByText('Not reported · 6')).toBeTruthy();
    expect(rows()).toBe(6);
    expect((await onServer()).filter((l) => l.suggestion)).toEqual([]);
  });

  it('the server out of reach: says so, and nothing changes', async () => {
    await renderScreen();
    mockApi.setMode('offline');
    await press(screen.getByTestId('match-yes'));
    expect(
      screen.getByText("Can't reach the server — not sent. Try again"),
    ).toBeTruthy();
    expect(screen.getByText('Is this yours? · 1')).toBeTruthy();
    mockApi.setMode('normal');
    await press(screen.getByTestId('match-yes'));
    expect(screen.queryByText(/Can't reach the server/)).toBeNull();
    expect(screen.queryByText(/Is this yours/)).toBeNull();
  });

  it('a row answers from it on and around; skipped ones stay', async () => {
    await renderScreen();
    const at = () => screen.queryByTestId('answering')?.props.children;
    const tap = (id) => press(screen.getByTestId(id));
    await press(screen.getAllByTestId(/^unreported-/)[3]);
    expect(at()).toBe('1/5 KSP');
    await tap('answer-save');
    expect(at()).toBe('2/5 AMAZON');
    expect(rows()).toBe(4);
    await tap('answer-skip');
    expect(at()).toBe('3/5 שופרסל דיל');
    for (let i = 0; i < 3; i += 1) await tap('answer-save');
    expect(at()).toBeUndefined();
    expect(screen.getByText('Not reported · 1')).toBeTruthy();
    expect((await onServer()).map((l) => l.merchantRaw)).toEqual([
      'BIT',
      'AMAZON',
    ]);
    await press(screen.getAllByTestId(/^unreported-/)[0]);
    expect(at()).toBe('1/1 AMAZON');
  });

  it('closes the month once everything is answered, and goes back to Finance', async () => {
    await renderScreen();
    await press(screen.getByTestId('match-yes'));
    await press(screen.getAllByTestId(/^unreported-/)[0]);
    for (let i = 0; i < 5; i += 1) {
      expect(screen.queryByText('October is closed')).toBeNull();
      await press(screen.getByTestId('answer-save'));
    }
    expect(screen.getByText('October is closed')).toBeTruthy();
    expect(screen.getByText(/42 charges · ₪7,840/)).toBeTruthy();
    expect(screen.getByText('36 you reported during the month')).toBeTruthy();
    expect(screen.getByText('6 answered now')).toBeTruthy();
    expect((await mockApi.getStatement(null, ID)).status).toBe('closed');
    await fireEvent.press(screen.getByText('Back to Finance'));
    expect(router.dismissTo).toHaveBeenCalledWith('/finance');
  });

  it("Android's back goes to Finance once the month is closed, not before", async () => {
    const handlers = [];
    const spy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_, handler) => {
        handlers.push(handler);
        return { remove: () => handlers.splice(handlers.indexOf(handler), 1) };
      });
    router.dismissTo.mockClear();
    await renderScreen();
    expect(handlers).toHaveLength(0);
    await press(screen.getByTestId('match-yes'));
    await press(screen.getAllByTestId(/^unreported-/)[0]);
    for (let i = 0; i < 5; i += 1) {
      await press(screen.getByTestId('answer-save'));
    }
    expect(handlers).toHaveLength(1);
    expect(handlers[0]()).toBe(true);
    expect(router.dismissTo).toHaveBeenCalledWith('/finance');
    spy.mockRestore();
  });

  it('can’t load it: says why, and Retry loads it', async () => {
    mockApi.setMode('offline');
    await renderScreen();
    expect(screen.getByText("Can't reach the server.")).toBeTruthy();
    mockApi.setMode('normal');
    await press(screen.getByText('Retry'));
    expect(screen.getByText('Not reported · 5')).toBeTruthy();
  });
});

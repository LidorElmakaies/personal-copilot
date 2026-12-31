import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import authReducer, { clearAuth } from '../../account/store/authSlice';
import languageReducer, { setLanguage } from '../../../shared/i18n/languageSlice';
import FinanceTab from './FinanceTab';

// B1: the Finance tab is the one that needs login — its month logged in, screen 9 logged out.

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('./FinanceScreen', () => {
  const { Text } = jest.requireActual('react-native');
  return () => <Text>the month</Text>;
});
jest.mock('../../../shared/components/composite/AmbientBackground', () => {
  const { View } = jest.requireActual('react-native');
  return ({ children }) => <View>{children}</View>;
});
jest.mock('../../../shared/components/base/layout/GlowCard', () => {
  const { View } = jest.requireActual('react-native');
  return ({ children }) => <View>{children}</View>;
});
jest.mock('../../../shared/components/base/buttons/GradientButton', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ label, onPress }) => <Text onPress={onPress}>{label}</Text>;
});
jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));

async function renderTab({ accessToken = null, notice, language = 'en' } = {}) {
  const store = configureStore({
    reducer: { language: languageReducer, auth: authReducer },
  });
  store.dispatch(setLanguage(language));
  if (notice) store.dispatch(clearAuth({ notice }));
  if (accessToken) {
    store.dispatch({
      type: 'auth/login/fulfilled',
      payload: { access_token: accessToken, refresh_token: 'r' },
    });
  }
  await render(
    <Provider store={store}>
      <FinanceTab />
    </Provider>,
  );
}

beforeEach(() => mockPush.mockClear());

it('logged in: the month', async () => {
  await renderTab({ accessToken: 'a.b.c' });
  expect(screen.getByText('the month')).toBeTruthy();
});

it('logged out: why, and buttons to log in and to register', async () => {
  await renderTab();
  expect(screen.queryByText('the month')).toBeNull();
  expect(screen.getByText(/kept on our server/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Log In'));
  expect(mockPush).toHaveBeenLastCalledWith('/login');
  await fireEvent.press(screen.getByText('Register'));
  expect(mockPush).toHaveBeenLastCalledWith('/register');
});

it('a session the server ended says so here, not by sending you to login', async () => {
  await renderTab({ notice: 'auth.sessionEnded' });
  expect(screen.getByText(/Your session ended/)).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

it('in Hebrew', async () => {
  await renderTab({ language: 'he' });
  expect(screen.getByText('כספים')).toBeTruthy();
  expect(screen.getByText(/התחברו כדי להשתמש בהן/)).toBeTruthy();
});

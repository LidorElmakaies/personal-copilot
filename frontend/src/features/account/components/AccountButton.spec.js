import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import languageReducer, { setLanguage } from '../../../shared/i18n/languageSlice';
import authReducer from '../store/authSlice';
import AccountButton from './AccountButton';

// The corner button (app-frame F2): a guest sees a person icon that opens login; logged in, your
// initial opens Account.

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a) => mockPush(...a) } }));
jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));

const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
const token = (email) =>
  `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', email, role: 'user', exp: 4102444800 })}.s`;

async function show({ email, language = 'en' } = {}) {
  const store = configureStore({
    reducer: { language: languageReducer, auth: authReducer },
  });
  store.dispatch(setLanguage(language));
  if (email) {
    store.dispatch({
      type: 'auth/login/fulfilled',
      payload: { access_token: token(email), refresh_token: 'r' },
    });
  }
  await render(
    <Provider store={store}>
      <AccountButton />
    </Provider>,
  );
}

beforeEach(() => mockPush.mockClear());

it('a guest: "Log in", opening login', async () => {
  await show();
  const button = screen.getByLabelText('Log In');
  expect(screen.queryByText(/^[A-Z]$/)).toBeNull();
  await fireEvent.press(button);
  expect(mockPush).toHaveBeenCalledWith('/login');
});

it('logged in: your initial, opening Account', async () => {
  await show({ email: 'dana@example.com' });
  expect(screen.getByText('D')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Account'));
  expect(mockPush).toHaveBeenCalledWith('/account');
});

it('named in Hebrew too', async () => {
  await show({ language: 'he' });
  expect(screen.getByLabelText('התחברות')).toBeTruthy();
});

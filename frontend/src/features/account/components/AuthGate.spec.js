import { configureStore } from '@reduxjs/toolkit';
import { act, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import authReducer, { clearAuth } from '../store/authSlice';
import AuthGate from './AuthGate';

// Once logged in, AuthGate takes the visitor out of login/register, back to the screen that asked
// (the Finance tab); a session the server ended never sends anyone to login.

const mockRouter = {
  back: jest.fn(),
  replace: jest.fn(),
  push: jest.fn(),
  canGoBack: jest.fn(() => true),
};
let mockSegments = ['(tabs)', 'finance'];
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useSegments: () => mockSegments,
}));
jest.mock('../services/authService', () => ({ refresh: jest.fn() }));

// A token that's still good for an hour (AuthGate never checks the signature).
const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
const TOKEN = `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

async function setup() {
  const store = configureStore({ reducer: { auth: authReducer } });
  await render(
    <Provider store={store}>
      <AuthGate />
    </Provider>,
  );
  return store;
}
const logIn = (store) =>
  act(() => {
    store.dispatch({
      type: 'auth/login/fulfilled',
      payload: { access_token: TOKEN, refresh_token: 'r' },
    });
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
});

it('after logging in on the login screen: one step back, to the tab that asked', async () => {
  mockSegments = ['(auth)', 'login'];
  const store = await setup();
  expect(mockRouter.back).not.toHaveBeenCalled();
  await logIn(store);
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

it('with nothing to go back to (login opened directly): Home', async () => {
  mockSegments = ['(auth)', 'register'];
  mockRouter.canGoBack.mockReturnValue(false);
  const store = await setup();
  await logIn(store);
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
});

it('logged in outside login: stays put', async () => {
  mockSegments = ['(tabs)', 'finance'];
  const store = await setup();
  await logIn(store);
  expect(mockRouter.back).not.toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

it('a session the server ended never opens login (Home and Calendar never ask)', async () => {
  mockSegments = ['(tabs)', 'index'];
  const store = await setup();
  await logIn(store);
  await act(() => {
    store.dispatch(clearAuth({ notice: 'auth.sessionEnded' }));
  });
  expect(mockRouter.push).not.toHaveBeenCalled();
});

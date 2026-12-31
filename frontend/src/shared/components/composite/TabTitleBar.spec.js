import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import languageReducer, { setLanguage } from '../../i18n/languageSlice';
import TabTitleBar from './TabTitleBar';

// The app-frame plan's look B: each tab's name, and the gear opening Settings (a screen, not a tab).

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a) => mockPush(...a) } }));
jest.mock('../../theme/useAppTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));

async function show(language = 'en', children) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage(language));
  await render(
    <Provider store={store}>
      <TabTitleBar title="Calendar">{children}</TabTitleBar>
    </Provider>,
  );
}

it('shows the title; the gear opens Settings', async () => {
  await show();
  expect(screen.getByRole('header')).toHaveTextContent('Calendar');
  await fireEvent.press(screen.getByLabelText('Settings'));
  expect(mockPush).toHaveBeenCalledWith('/settings');
});

it('the gear is named in Hebrew too, and room is left beside it (F2)', async () => {
  await show('he', <Text>me</Text>);
  expect(screen.getByLabelText('הגדרות')).toBeTruthy();
  expect(screen.getByText('me')).toBeTruthy();
});

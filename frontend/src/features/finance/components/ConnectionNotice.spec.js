import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import languageReducer, {
  setLanguage,
} from '../../../shared/i18n/languageSlice';
import ConnectionNotice from './ConnectionNotice';

jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000' }),
    isDark: true,
  }),
}));

async function renderIn(language, props) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage(language));
  await render(
    <Provider store={store}>
      <ConnectionNotice {...props} />
    </Provider>,
  );
}

describe('ConnectionNotice', () => {
  it('says the server is unreachable, even with entries waiting', async () => {
    await renderIn('en', { reachable: false, waiting: 2 });
    expect(
      screen.getByText("Can't reach the server — you can still add"),
    ).toBeTruthy();
  });

  it('counts the entries waiting once the server is reachable', async () => {
    await renderIn('en', { reachable: true, waiting: 2 });
    expect(screen.getByText('2 entries waiting for the server')).toBeTruthy();
  });

  it('says it in Hebrew, one entry in the singular', async () => {
    await renderIn('he', { reachable: true, waiting: 1 });
    expect(screen.getByText('רשומה אחת ממתינה לשרת')).toBeTruthy();
  });

  it('shows nothing when reachable with nothing waiting', async () => {
    await renderIn('en', { reachable: true, waiting: 0 });
    expect(screen.toJSON()).toBeNull();
  });

  it('the entries the server refused: their own notice, which opens one; with the waiting one too', async () => {
    const onOpenRefused = jest.fn();
    await renderIn('en', {
      reachable: true,
      waiting: 2,
      refused: 1,
      onOpenRefused,
    });
    expect(screen.getByText('2 entries waiting for the server')).toBeTruthy();
    await fireEvent.press(
      screen.getByText("1 entry the server didn't take — open it to fix"),
    );
    expect(onOpenRefused).toHaveBeenCalled();
  });

  it('refused only, in Hebrew, two of them', async () => {
    await renderIn('he', { reachable: true, waiting: 0, refused: 2 });
    expect(
      screen.getByText('השרת לא קיבל 2 רשומות — אפשר לפתוח ולתקן'),
    ).toBeTruthy();
  });
});

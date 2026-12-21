import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import languageReducer, {
  setLanguage,
} from '../../../shared/i18n/languageSlice';
import EntryRow from './EntryRow';

jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: (_, key) => key }) }),
}));

const ENTRY = {
  id: 'e1',
  description: 'Weekly groceries',
  amountAgorot: 28490,
  direction: 'expense',
  paidWith: 'cash',
  cardLast4: null,
  attachmentIds: ['a1'],
  statementLine: null,
};

async function renderRow(entry, language = 'en') {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage(language));
  await render(
    <Provider store={store}>
      <EntryRow entry={entry} category="Groceries" />
    </Provider>,
  );
}

describe('EntryRow', () => {
  it('counts its photos', async () => {
    await renderRow(ENTRY);
    expect(screen.getByText(/1 pic$/)).toBeTruthy();
    expect(screen.queryByText(/wait|fail/)).toBeNull();
  });

  it('with photos still to go: "2 pics · 1 wait · 1 fail", the wait orange, the fail red', async () => {
    await renderRow({
      ...ENTRY,
      photoCounts: { total: 3, waiting: 1, failed: 1 },
    });
    expect(screen.getByText(/3 pics/)).toBeTruthy();
    expect(screen.getByText('· 1 wait').props.style).toEqual({
      color: 'pending',
    });
    expect(screen.getByText('· 1 fail').props.style).toEqual({
      color: 'error',
    });
  });

  it('in Hebrew', async () => {
    await renderRow(
      { ...ENTRY, photoCounts: { total: 2, waiting: 2, failed: 0 } },
      'he',
    );
    expect(screen.getByText('· 2 ממתינות')).toBeTruthy();
    expect(screen.queryByText(/נכשל/)).toBeNull();
  });
});

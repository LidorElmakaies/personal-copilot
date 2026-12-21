import { configureStore } from '@reduxjs/toolkit';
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
import { OCTOBER_ENTRIES, photosOf, TODAY } from '../mocks';
import EntryDetails from './EntryDetails';

jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    isDark: true,
  }),
}));
// Its gestures are native; it has its own spec.
jest.mock('../../../shared/components/composite/PhotoViewer', () => () => null);
// Its title or message, its confirm label (pressed to confirm), why it failed, and Close.
jest.mock('../../../shared/components/composite/ConfirmModal', () => {
  const { Text, View } = jest.requireActual('react-native');
  return ({
    visible,
    title,
    message,
    confirmLabel = 'Yes',
    error,
    busy,
    onConfirm,
    onClose,
  }) =>
    visible ? (
      <View testID={busy ? 'confirm-busy' : 'confirm'}>
        <Text>{title ?? message}</Text>
        {error ? <Text>{error}</Text> : null}
        <Text onPress={onConfirm}>{confirmLabel}</Text>
        <Text onPress={onClose}>Close</Text>
      </View>
    ) : null;
});
jest.mock('../../../shared/components/base/buttons/GradientButton', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ label, onPress }) => <Text onPress={onPress}>{label}</Text>;
});
jest.mock('../../../shared/components/base/layout/GlowCard', () => {
  const { View } = jest.requireActual('react-native');
  return ({ children }) => <View>{children}</View>;
});

const groceries = OCTOBER_ENTRIES.find(
  (e) => e.description === 'Weekly groceries' && e.occurredOn === TODAY,
);

async function renderDetails(props) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage('en'));
  const onDelete = jest.fn();
  await render(
    <Provider store={store}>
      <EntryDetails
        entry={groceries}
        category="Groceries"
        today={TODAY}
        statementMonth={10}
        photos={photosOf(groceries)}
        onChangePhotos={() => {}}
        pickPhotos={() => []}
        onDelete={onDelete}
        onBack={() => {}}
        {...props}
      />
    </Provider>,
  );
  return onDelete;
}

describe('EntryDetails', () => {
  it('shows the entry as on screen 3', async () => {
    await renderDetails();
    for (const text of [
      'Weekly groceries',
      '₪284.90',
      'Today',
      'Groceries',
      'Card ••4821',
      /^✓ matched · October, line \d+$/,
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getAllByRole('imagebutton')).toHaveLength(2);
  });

  it('a card entry no statement has matched says so; cash has no statement', async () => {
    const entry = { ...groceries, statementLine: null };
    await renderDetails({ entry });
    expect(screen.getByText('Not matched yet')).toBeTruthy();
    await screen.unmount();
    await renderDetails({
      entry: { ...entry, paidWith: 'cash', cardLast4: null },
    });
    expect(screen.queryByText('Statement')).toBeNull();
  });

  it('Delete asks, then asks again: Yes, delete deletes', async () => {
    const onDelete = await renderDetails();
    await fireEvent.press(screen.getByTestId('entry-delete'));
    expect(screen.getByText(/^Delete “.*Weekly groceries.*”\?$/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Yes'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('Are you sure?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Yes, delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('Close at either step closes it, and Delete starts over', async () => {
    const onDelete = await renderDetails();
    await fireEvent.press(screen.getByTestId('entry-delete'));
    await fireEvent.press(screen.getByText('Close'));
    expect(screen.queryByTestId('confirm')).toBeNull();
    await fireEvent.press(screen.getByTestId('entry-delete'));
    await fireEvent.press(screen.getByText('Yes'));
    await fireEvent.press(screen.getByText('Close'));
    expect(screen.queryByTestId('confirm')).toBeNull();
    await fireEvent.press(screen.getByTestId('entry-delete'));
    expect(screen.getByText(/^Delete “/)).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('waits on the delete: busy, a second tap ignored', async () => {
    let finish;
    const onDelete = jest.fn(
      () => new Promise((resolve) => (finish = resolve)),
    );
    await renderDetails({ onDelete });
    await fireEvent.press(screen.getByTestId('entry-delete'));
    await fireEvent.press(screen.getByText('Yes'));
    await fireEvent.press(screen.getByText('Yes, delete'));
    expect(screen.getByTestId('confirm-busy')).toBeTruthy();
    await fireEvent.press(screen.getByText('Yes, delete'));
    expect(onDelete).toHaveBeenCalledTimes(1);
    await act(async () => finish());
  });

  it.each([
    [{ unreachable: true }, "Can't reach the server — not deleted. Try again"],
    [{ unreachable: false }, "Couldn't delete it. Try again"],
  ])(
    'a delete that fails stays open and says why (%o)',
    async (error, says) => {
      const onDelete = jest.fn().mockRejectedValueOnce(error);
      await renderDetails({ onDelete });
      await fireEvent.press(screen.getByTestId('entry-delete'));
      await fireEvent.press(screen.getByText('Yes'));
      await fireEvent.press(screen.getByText('Yes, delete'));
      expect(await screen.findByText(says)).toBeTruthy();
      expect(screen.getByText('Are you sure?')).toBeTruthy();
      await fireEvent.press(screen.getByText('Yes, delete')); // tries again
      expect(onDelete).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(screen.queryByText(says)).toBeNull());
    },
  );

  it('refused by the server: "not saved", why, and Edit it and Try again (artboard 37)', async () => {
    const onEdit = jest.fn();
    const onRetry = jest.fn();
    await renderDetails({
      entry: {
        ...groceries,
        cardLast4: '5520',
        notSent: true,
        refused: { status: 400 },
      },
      refusedReason: {
        key: 'finance.refusedCard',
        params: { last4: '5520' },
      },
      onEdit,
      onRetry,
    });
    expect(screen.getByText('not saved')).toBeTruthy();
    expect(screen.queryByText('not sent')).toBeNull();
    expect(screen.getByText("The server didn't take this entry")).toBeTruthy();
    expect(
      screen.getByText(/Card ••5520 isn't one of your cards/),
    ).toBeTruthy();
    await fireEvent.press(screen.getByText('Edit it'));
    expect(onEdit).toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('Try again on its way: a spinner, a second tap ignored', async () => {
    const onRetry = jest.fn();
    await renderDetails({
      entry: { ...groceries, notSent: true, refused: { status: 400 } },
      refusedReason: { key: 'finance.refusedOther', params: {} },
      onRetry,
      retrying: true,
    });
    expect(screen.queryByText('Try again')).toBeNull();
    await fireEvent.press(screen.getByTestId('refused-retry'));
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('only waiting: "not sent", no red box', async () => {
    await renderDetails({ entry: { ...groceries, notSent: true } });
    expect(screen.getByText('not sent')).toBeTruthy();
    expect(screen.queryByText("The server didn't take this entry")).toBeNull();
  });
});

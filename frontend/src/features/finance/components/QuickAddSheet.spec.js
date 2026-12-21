import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { Provider } from 'react-redux';
import languageReducer, {
  setLanguage,
} from '../../../shared/i18n/languageSlice';
import {
  STATEMENT_CARDS,
  CATEGORIES,
  pickExamplePhotos,
  TODAY,
} from '../mocks';
import QuickAddSheet from './QuickAddSheet';

jest.mock('../../../shared/theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000' }),
    isDark: true,
  }),
}));
// Only the form is tested here, not the sliding.
jest.mock('../../../shared/components/base/layout/BottomSheet', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return ({ children }) => <MockView>{children}</MockView>;
});
// The refused camera's Open settings.
const mockOpenSettings = jest.fn(async () => {});
jest.mock('../../../shared/device/photoPickerService', () => ({
  openSettings: () => mockOpenSettings(),
}));
// Its gestures are native; it has its own spec.
jest.mock('../../../shared/components/composite/PhotoViewer', () => () => null);
jest.mock('../../../shared/components/base/buttons/GradientButton', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ label, onPress }) => <Text onPress={onPress}>{label}</Text>;
});

async function renderSheet(props) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage('en'));
  const onClose = jest.fn();
  await render(
    <Provider store={store}>
      <View>
        <QuickAddSheet
          visible
          onClose={onClose}
          categories={CATEGORIES}
          cards={STATEMENT_CARDS}
          today={TODAY}
          pickPhotos={pickExamplePhotos}
          {...props}
        />
      </View>
    </Provider>,
  );
  return onClose;
}

const save = () => fireEvent.press(screen.getByText('Save'));
const typeAmount = (text) =>
  fireEvent.changeText(screen.getByTestId('amount-input'), text);

describe('QuickAddSheet', () => {
  it('asks for what is missing, one thing at a time, then closes', async () => {
    const onClose = await renderSheet();
    expect(screen.queryByText('Enter an amount')).toBeNull();
    await save();
    expect(screen.getByText('Enter an amount')).toBeTruthy();
    await typeAmount('150');
    expect(screen.queryByText('Enter an amount')).toBeNull();
    expect(screen.getByText('Choose a category')).toBeTruthy();
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    expect(screen.queryByText('Choose a category')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await save();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('picking another category replaces the first', async () => {
    const onSave = jest.fn();
    await renderSheet({ onSave });
    await typeAmount('80');
    await fireEvent.press(screen.getByTestId('paid-with-cash'));
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    await fireEvent.press(screen.getByText(CATEGORIES[1].name));
    await save();
    expect(onSave.mock.calls[0][0].categoryId).toBe(CATEGORIES[1].id);
  });

  it('by card: no digits field, your last used card picked to start', async () => {
    const onSave = jest.fn();
    await renderSheet({ onSave });
    expect(screen.queryByTestId('card-digits')).toBeNull();
    expect(
      screen.getByTestId('card-4821').props.accessibilityState.selected,
    ).toBe(true);
    await typeAmount('50');
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    await fireEvent.press(screen.getByTestId('card-5520'));
    await act(save);
    expect(onSave.mock.calls[0][0].cardLast4).toBe('5520');
  });

  it('with no cards yet, asks to choose one', async () => {
    await renderSheet({ cards: [] });
    await typeAmount('50');
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    await act(save);
    expect(screen.getByText('Choose a card')).toBeTruthy();
  });

  it('"+ Another card": the 4th digit adds it to your cards, then picks it', async () => {
    const onAddCard = jest.fn().mockResolvedValue({});
    const onSave = jest.fn();
    await renderSheet({ onAddCard, onSave });
    await fireEvent.press(screen.getByTestId('card-another'));
    await act(() =>
      fireEvent.changeText(screen.getByTestId('card-digits'), '3030'),
    );
    expect(onAddCard).toHaveBeenCalledWith('3030');
    expect(screen.queryByTestId('card-digits')).toBeNull();
    await typeAmount('50');
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    await act(save);
    expect(onSave.mock.calls[0][0].cardLast4).toBe('3030');
  });

  it('a card that couldn’t be added stays in the field, and says so', async () => {
    const onAddCard = jest.fn().mockRejectedValue({ unreachable: true });
    await renderSheet({ onAddCard });
    await fireEvent.press(screen.getByTestId('card-another'));
    await act(() =>
      fireEvent.changeText(screen.getByTestId('card-digits'), '3030'),
    );
    expect(screen.getByText("Couldn't add the card. Try again")).toBeTruthy();
    expect(screen.getByTestId('card-digits').props.value).toBe('3030');
  });

  // A cash entry, ready to save.
  const fillIn = async () => {
    await typeAmount('80');
    await fireEvent.press(screen.getByTestId('paid-with-cash'));
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
  };

  it('a new entry carries one clientId per opening, kept when Save is tried again', async () => {
    const onSave = jest
      .fn()
      .mockRejectedValueOnce({ unreachable: true })
      .mockResolvedValueOnce();
    const onClose = await renderSheet({ onSave });
    await fillIn();
    await act(save);
    await act(save);
    const [first, second] = onSave.mock.calls.map(([fields]) => fields);
    expect(first.clientId).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
    expect(second.clientId).toBe(first.clientId);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('waits on Save: a second tap meanwhile does nothing; it closes once saved', async () => {
    let done;
    const onSave = jest.fn(
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    const onClose = await renderSheet({ onSave });
    await fillIn();
    // Not awaited: the save stays pending until done().
    const { onPress } = screen.getByText('Save').props;
    await act(async () => {
      onPress();
      onPress();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => done());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a Save that fails stays open and says why', async () => {
    const onSave = jest
      .fn()
      .mockRejectedValueOnce({ unreachable: true })
      .mockRejectedValueOnce({ unreachable: false });
    const onClose = await renderSheet({ onSave });
    await fillIn();
    await act(save);
    expect(
      screen.getByText("Can't reach the server — not saved yet. Try again"),
    ).toBeTruthy();
    await act(save);
    expect(screen.getByText("Couldn't save it. Try again")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('amount-input').props.value).toBe('80');
  });

  const line = {
    id: 'line-1',
    merchantRaw: 'BIT',
    occurredOn: '2026-10-09',
    amountAgorot: 8000,
  };
  const charge = { line, cardLast4: '4821', n: 1, total: 2 };

  it('answering a charge asks only what it was for, then goes on without closing', async () => {
    const onSave = jest.fn();
    const onClose = await renderSheet({ charge, onSave });
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(screen.getByText('BIT')).toBeTruthy();
    expect(screen.getByText('₪80')).toBeTruthy();
    expect(screen.queryByTestId('amount-input')).toBeNull();
    expect(screen.queryByTestId('paid-with-card')).toBeNull();
    await fireEvent.press(screen.getByText('Save · next'));
    expect(screen.getByText('Say what it was for')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('quick-add-description'),
      'Gift for Noa',
    );
    expect(screen.getByText('Choose a category')).toBeTruthy();
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    await fireEvent.press(screen.getByText('Save · next'));
    expect(onSave.mock.calls[0][0]).toEqual({
      clientId: expect.any(String),
      amountAgorot: 8000,
      description: 'Gift for Noa',
      categoryId: CATEGORIES[0].id,
      direction: 'expense',
      paidWith: 'bit',
      cardLast4: null,
      occurredOn: '2026-10-09',
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('the last charge just saves; Skip skips', async () => {
    const onSkip = jest.fn();
    await renderSheet({ charge: { ...charge, n: 2 }, onSkip });
    expect(screen.getByText('Save')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('charge-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('money received has no card', async () => {
    const onClose = await renderSheet();
    await fireEvent.press(screen.getByTestId('direction-income'));
    expect(screen.queryByTestId('paid-with-card')).toBeNull();
    expect(screen.queryByTestId('card-digits')).toBeNull();
    expect(
      screen.getByTestId('paid-with-bit').props.accessibilityState.checked,
    ).toBe(true);
    await typeAmount('80');
    await save();
    expect(screen.getByText('Choose a category')).toBeTruthy();
    await fireEvent.press(screen.getByText(CATEGORIES[0].name));
    await save();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the add tile asks camera or gallery, then adds what was picked', async () => {
    await renderSheet();
    const shown = () => screen.queryAllByRole('imagebutton').length;
    expect(screen.queryByText('Camera')).toBeNull();
    await fireEvent.press(screen.getByTestId('photos-add'));
    await fireEvent.press(screen.getByText('Camera'));
    expect(shown()).toBe(1);
    expect(screen.queryByText('Camera')).toBeNull();
    await fireEvent.press(screen.getByTestId('photos-add'));
    await fireEvent.press(screen.getByText('Gallery'));
    expect(shown()).toBe(3);
    await fireEvent.press(screen.getByLabelText('Remove photo 2'));
    expect(shown()).toBe(2);
  });

  it('adds what the real picker resolves, once it comes back', async () => {
    let resolve;
    const pickPhotos = jest.fn(() => new Promise((r) => (resolve = r)));
    await renderSheet({ pickPhotos });
    const shown = () => screen.queryAllByRole('imagebutton').length;
    await fireEvent.press(screen.getByTestId('photos-add'));
    // The press waits on the picker: resolved before it's awaited.
    const pressed = fireEvent.press(screen.getByText('Gallery'));
    expect(pickPhotos).toHaveBeenCalledWith('gallery');
    expect(shown()).toBe(0);
    resolve([
      { id: 'p1', source: { uri: 'file:///a.jpg' } },
      { id: 'p2', source: { uri: 'file:///b.jpg' } },
    ]);
    await pressed;
    expect(shown()).toBe(2);
  });

  it('adds nothing when the picker is cancelled or the camera refused', async () => {
    const pickPhotos = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce({ denied: true });
    await renderSheet({ pickPhotos });
    const shown = () => screen.queryAllByRole('imagebutton').length;
    await fireEvent.press(screen.getByTestId('photos-add'));
    await act(async () => fireEvent.press(screen.getByText('Gallery')));
    await fireEvent.press(screen.getByTestId('photos-add'));
    await act(async () => fireEvent.press(screen.getByText('Camera')));
    expect(pickPhotos).toHaveBeenCalledTimes(2);
    expect(shown()).toBe(0);
  });

  const blockedText = /No access to the camera/;

  it('a cancel says nothing; a refused camera shows the notice, and Open settings opens them', async () => {
    const pickPhotos = jest
      .fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce({ denied: true });
    await renderSheet({ pickPhotos });
    await fireEvent.press(screen.getByTestId('photos-add'));
    await act(async () => fireEvent.press(screen.getByText('Camera')));
    expect(screen.queryByText(blockedText)).toBeNull();
    await fireEvent.press(screen.getByTestId('photos-add'));
    await act(async () => fireEvent.press(screen.getByText('Camera')));
    expect(screen.getByText(blockedText)).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByText('Open settings')));
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('the notice goes with the next pick', async () => {
    const pickPhotos = jest
      .fn()
      .mockRejectedValueOnce({ denied: true })
      .mockResolvedValueOnce([{ id: 'p1', source: { uri: 'file:///a.jpg' } }]);
    await renderSheet({ pickPhotos });
    await fireEvent.press(screen.getByTestId('photos-add'));
    await act(async () => fireEvent.press(screen.getByText('Camera')));
    expect(screen.getByText(blockedText)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('photos-add'));
    expect(screen.queryByText(blockedText)).toBeNull();
    await act(async () => fireEvent.press(screen.getByText('Gallery')));
    expect(screen.queryAllByRole('imagebutton')).toHaveLength(1);
    expect(screen.queryByText(blockedText)).toBeNull();
  });

  it('pressing the add tile again closes the question', async () => {
    await renderSheet();
    await fireEvent.press(screen.getByTestId('photos-add'));
    await fireEvent.press(screen.getByTestId('photos-add'));
    expect(screen.queryByText('Camera')).toBeNull();
  });

  const fuel = {
    amountAgorot: 31000,
    description: 'Fuel',
    categoryId: CATEGORIES[0].id,
    direction: 'expense',
    paidWith: 'card',
    cardLast4: '5520',
    occurredOn: '2026-10-25',
  };

  it('editing starts from the entry, and saves what changed', async () => {
    const onSave = jest.fn();
    const photos = [{ id: 'a', source: { uri: 'file:///a.jpg' } }];
    const onClose = await renderSheet({
      entry: fuel,
      entryPhotos: photos,
      onSave,
    });
    expect(screen.getByText('Edit entry')).toBeTruthy();
    expect(screen.getByTestId('amount-input').props.value).toBe('310');
    expect(screen.getByText('Oct 25')).toBeTruthy();
    await save();
    expect(onSave.mock.calls[0]).toEqual([fuel, photos]);
    await typeAmount('99.90');
    await fireEvent.press(screen.getByTestId('paid-with-cash'));
    await save();
    expect(onSave.mock.calls[1][0]).toEqual({
      ...fuel,
      amountAgorot: 9990,
      paidWith: 'cash',
      cardLast4: null,
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('editing money received keeps how it was received', async () => {
    const onSave = jest.fn();
    const entry = {
      ...fuel,
      direction: 'income',
      paidWith: 'paybox',
      cardLast4: null,
    };
    await renderSheet({ entry, onSave });
    await save();
    expect(onSave.mock.calls[0][0]).toEqual(entry);
  });

  it('switching back to spent keeps how it was paid', async () => {
    await renderSheet();
    await fireEvent.press(screen.getByTestId('paid-with-cash'));
    await fireEvent.press(screen.getByTestId('direction-income'));
    await fireEvent.press(screen.getByTestId('direction-expense'));
    expect(
      screen.getByTestId('paid-with-cash').props.accessibilityState.checked,
    ).toBe(true);
  });
});

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { View } from 'react-native';
import { Provider } from 'react-redux';
import languageReducer, {
  setLanguage,
} from '../../../shared/i18n/languageSlice';
import { CATEGORIES } from '../mocks';
import NewCategorySheet from './NewCategorySheet';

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
jest.mock('../../../shared/components/base/buttons/GradientButton', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ label, onPress, disabled }) => (
    <Text onPress={disabled ? undefined : onPress}>{label}</Text>
  );
});

async function renderSheet(onSave) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage('en'));
  await render(
    <Provider store={store}>
      <View>
        <NewCategorySheet
          visible
          onClose={jest.fn()}
          categories={CATEGORIES}
          onSave={onSave}
        />
      </View>
    </Provider>,
  );
}

const name = (text) =>
  fireEvent.changeText(screen.getByTestId('new-category-name'), text);
const add = () => fireEvent.press(screen.getByText('Add category'));

describe('NewCategorySheet', () => {
  it('sends the name and icon, and waits: a second tap meanwhile does nothing', async () => {
    let done;
    const onSave = jest.fn(
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    await renderSheet(onSave);
    await name('Pets');
    const { onPress } = screen.getByText('Add category').props;
    await act(async () => {
      onPress();
      onPress();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toEqual({
      name: 'Pets',
      icon: expect.any(String),
    });
    await act(async () => done());
  });

  it('a name the server says is taken is said under it, until it changes', async () => {
    await renderSheet(jest.fn().mockRejectedValue({ status: 409 }));
    await name('Pets');
    await act(add);
    expect(
      screen.getByText("There's already a category called “⁨Pets⁩”", {
        exact: false,
      }),
    ).toBeTruthy();
    await name('Pets and vet');
    expect(screen.queryByText(/already a category/)).toBeNull();
  });

  it('a save that didn’t reach the server stays open and says so', async () => {
    await renderSheet(jest.fn().mockRejectedValue({ unreachable: true }));
    await name('Pets');
    await act(add);
    expect(
      screen.getByText("Can't reach the server — not saved yet. Try again"),
    ).toBeTruthy();
    expect(screen.getByTestId('new-category-name').props.value).toBe('Pets');
  });
});

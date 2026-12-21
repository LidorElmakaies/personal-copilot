import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import languageReducer, { setLanguage } from '../../i18n/languageSlice';
import ConfirmModal from './ConfirmModal';

jest.mock('../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    isDark: true,
  }),
}));
jest.mock('../base/buttons/GradientButton', () => {
  const { Text } = jest.requireActual('react-native');
  return ({ label, onPress, loading, testID }) => (
    <Text onPress={loading ? undefined : onPress} testID={testID}>
      {loading ? 'spinner' : label}
    </Text>
  );
});
jest.mock('../base/layout/GlowCard', () => {
  const { View } = jest.requireActual('react-native');
  return ({ children }) => <View>{children}</View>;
});

async function renderModal(props) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage('en'));
  const handlers = { onConfirm: jest.fn(), onCancel: jest.fn() };
  await render(
    <Provider store={store}>
      <ConfirmModal visible message="Delete it?" {...handlers} {...props} />
    </Provider>,
  );
  return handlers;
}

describe('ConfirmModal', () => {
  it('Yes and No, unless told otherwise', async () => {
    const { onConfirm, onCancel } = await renderModal();
    await fireEvent.press(screen.getByText('Yes'));
    await fireEvent.press(screen.getByText('No'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-close')).toBeNull();
  });

  it('with onClose: no No; the X or a tap outside closes it', async () => {
    const onClose = jest.fn();
    await renderModal({ onClose });
    expect(screen.queryByText('No')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Close'));
    await fireEvent.press(screen.getByTestId('confirm-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('busy: the spinner, and nothing closes it', async () => {
    const onClose = jest.fn();
    await renderModal({ onClose, busy: true });
    expect(screen.getByText('spinner')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('confirm-backdrop'));
    await fireEvent.press(screen.getByLabelText('Close'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows why the last try failed, with its title and own confirm label', async () => {
    await renderModal({
      onClose: () => {},
      title: 'Are you sure?',
      confirmLabel: 'Yes, delete',
      error: "Can't reach the server — not deleted. Try again",
    });
    for (const text of [
      'Are you sure?',
      'Delete it?',
      'Yes, delete',
      "Can't reach the server — not deleted. Try again",
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
});

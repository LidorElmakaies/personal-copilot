import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import languageReducer, { setLanguage } from '../../../i18n/languageSlice';
import PhotoStrip from './PhotoStrip';

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({ colors: new Proxy({}, { get: () => '#000' }) }),
}));

const PHOTOS = ['a', 'b', 'c'].map((id) => ({
  id,
  source: { uri: `file:///${id}.jpg` },
}));

async function renderStrip(props) {
  const store = configureStore({ reducer: { language: languageReducer } });
  store.dispatch(setLanguage('en'));
  await render(
    <Provider store={store}>
      <PhotoStrip photos={PHOTOS} {...props} />
    </Provider>,
  );
}

describe('PhotoStrip', () => {
  it("a photo's × removes that photo", async () => {
    const onRemove = jest.fn();
    await renderStrip({ onRemove });
    await fireEvent.press(screen.getByLabelText('Remove photo 2'));
    expect(onRemove.mock.calls).toEqual([['b']]);
  });

  it('with no photos, only the add tile', async () => {
    const onAdd = jest.fn();
    await renderStrip({ photos: [], onAdd, onRemove: jest.fn() });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await fireEvent.press(screen.getByLabelText('Add photos'));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('a tap on a photo opens that one', async () => {
    const onPressPhoto = jest.fn();
    await renderStrip({ onPressPhoto });
    await fireEvent.press(screen.getByLabelText('Photo 2'));
    expect(onPressPhoto.mock.calls).toEqual([[1]]);
  });

  it('without handlers the photos are only shown', async () => {
    await renderStrip();
    expect(screen.getAllByRole('image')).toHaveLength(3);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('veils a photo by its state: waiting, sending with its %, refused with Try again (large)', async () => {
    const onRetry = jest.fn();
    await renderStrip({
      large: true,
      onRetry,
      photos: [
        { id: 'w', source: null, state: 'waiting' },
        { id: 's', source: null, state: 'sending', progress: 0.42 },
        { id: 'r', source: null, state: 'refused' },
      ],
    });
    expect(screen.getByText('Waiting for the server')).toBeTruthy();
    expect(screen.getByText('42%')).toBeTruthy();
    expect(
      screen.getByRole('progressbar').props.accessibilityValue,
    ).toMatchObject({ now: 42 });
    expect(screen.getByText("The server didn't take this photo")).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(onRetry.mock.calls).toEqual([['r']]);
  });

  it('small tiles show the state without words', async () => {
    await renderStrip({
      photos: [{ id: 'w', source: null, state: 'waiting' }],
    });
    expect(screen.queryByText('Waiting for the server')).toBeNull();
    expect(screen.getByLabelText('Waiting for the server')).toBeTruthy();
  });

  it('large tiles have the × too', async () => {
    const onRemove = jest.fn();
    await renderStrip({ large: true, onRemove });
    await fireEvent.press(screen.getByLabelText('Remove photo 3'));
    expect(onRemove.mock.calls).toEqual([['c']]);
  });
});

import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useDispatch } from 'react-redux';
import { sendOutbox, sendPhotos } from '../store/financeSlice';

const EVERY_MS = 60 * 1000;

// App-wide, no UI: sends Finance's outbox, then its photo queue, on start, back in the foreground, and every
// minute while the app is in front (each does nothing when it's empty or already sending; sendOutbox sends
// the photos again once it's done).
const sendAll = (dispatch) => {
  dispatch(sendOutbox());
  dispatch(sendPhotos());
};
export default function OutboxSender() {
  const dispatch = useDispatch();
  useEffect(() => {
    sendAll(dispatch);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sendAll(dispatch);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') sendAll(dispatch);
    }, EVERY_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [dispatch]);
  return null;
}

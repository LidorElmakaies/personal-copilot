import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { selectUserId } from '../../account';
import { accountChanged, sendOutbox, sendPhotos } from '../store/financeSlice';

const EVERY_MS = 60 * 1000;

// App-wide, no UI: sends Finance's outbox, then its photo queue, on start, back in the foreground, and every
// minute while the app is in front (each does nothing when it's empty or already sending; sendOutbox sends
// the photos again once it's done). Tells the finance slice whose they are first, whenever the account changes.
const sendAll = (dispatch) => {
  dispatch(sendOutbox());
  dispatch(sendPhotos());
};
export default function OutboxSender() {
  const dispatch = useDispatch();
  const user = useSelector(selectUserId) ?? null;
  useEffect(() => {
    dispatch(accountChanged(user));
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
  }, [dispatch, user]);
  return null;
}

import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useDispatch } from 'react-redux';
import { sendOutbox } from '../store/financeSlice';

const EVERY_MS = 60 * 1000;

// App-wide, no UI: sends Finance's outbox on start, back in the foreground, and every minute while the
// app is in front (sendOutbox itself does nothing when it's empty or already sending).
export default function OutboxSender() {
  const dispatch = useDispatch();
  useEffect(() => {
    dispatch(sendOutbox());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') dispatch(sendOutbox());
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') dispatch(sendOutbox());
    }, EVERY_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [dispatch]);
  return null;
}

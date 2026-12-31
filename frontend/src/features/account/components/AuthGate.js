import { useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { isTokenExpired, msUntilExpiry } from '../../../shared/utils/jwt';
import {
  RENEW_BEFORE_EXPIRY_MS,
  RENEW_RETRY_MS,
  renewSessionIfDue,
} from '../store/authSlice';

// Mounted app-wide (app/_layout.js). Login is needed only by the Finance tab and Account (and the hidden
// Admin): this renews the session a minute before it expires (at once if it already has, e.g.
// on start), and once logged in takes the visitor out of (auth), back to where they came from.
// A session the server ended never sends anyone to login: the tab that needs it shows the notice.
export default function AuthGate() {
  const router = useRouter();
  const segments = useSegments();
  const dispatch = useDispatch();
  const accessToken = useSelector((state) => state.auth.accessToken);

  // A renewal or sign-out changes accessToken and restarts this; one the server didn't answer
  // (offline) leaves it, so it's tried again later.
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    let timer;
    const renew = async () => {
      const renewed = await dispatch(renewSessionIfDue());
      if (!renewed && !cancelled) timer = setTimeout(renew, RENEW_RETRY_MS);
    };
    timer = setTimeout(
      renew,
      Math.max(0, msUntilExpiry(accessToken) - RENEW_BEFORE_EXPIRY_MS),
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [accessToken, dispatch]);

  // Timers don't run while a phone app is in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') dispatch(renewSessionIfDue());
    });
    return () => sub.remove();
  }, [dispatch]);

  useEffect(() => {
    const inAuthGroup = segments[0] === '(auth)';
    const hasValidSession = !!accessToken && !isTokenExpired(accessToken);
    if (!hasValidSession || !inAuthGroup) return;
    // Login and register replace each other, so one step back is the screen that asked.
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [accessToken, segments, router]);

  return null;
}

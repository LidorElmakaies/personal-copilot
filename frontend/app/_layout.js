import { Stack } from 'expo-router';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { AuthGate } from '../src/features/account';
import { AppUpdateManager } from '../src/features/app-update';
import { OutboxSender } from '../src/features/finance';
import {
  NotificationsPrompt,
  ReminderScheduleManager,
} from '../src/features/reminders';
import ThemedStatusBar from '../src/shared/theme/ThemedStatusBar';
import { persistor, store } from '../src/store';

// The order is load-bearing — see .claude/agents/frontend.md. AuthGate (token renewal; out of login
// once logged in) sits after Stack, as it navigates. ReminderScheduleManager sits inside
// PersistGate (it schedules from the saved reminders) and after Stack (a tapped notification
// navigates once the navigator is mounted). OutboxSender sits inside PersistGate too (it sends the saved
// outbox). NotificationsPrompt follows them, over any tab; AppUpdateManager is last so its UpdateSheet
// renders over any screen.
export default function RootLayout() {
  return (
    <Provider store={store}>
      <PersistGate persistor={persistor}>
        <ThemedStatusBar />
        <Stack screenOptions={{ headerShown: false }} />
        <AuthGate />
        <ReminderScheduleManager />
        <OutboxSender />
        <NotificationsPrompt />
        <AppUpdateManager />
      </PersistGate>
    </Provider>
  );
}

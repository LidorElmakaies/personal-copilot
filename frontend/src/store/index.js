import AsyncStorage from '@react-native-async-storage/async-storage';
import { configureStore } from '@reduxjs/toolkit';
import {
  createTransform,
  FLUSH,
  PAUSE,
  PERSIST,
  persistReducer,
  persistStore,
  PURGE,
  REGISTER,
  REHYDRATE,
} from 'redux-persist';
import {
  adminReducer,
  authReducer,
  profileReducer,
  refreshSession,
  selectUserId,
} from '../features/account';
import { appUpdateReducer } from '../features/app-update';
import { calendarReducer } from '../features/calendar';
import { financeReducer } from '../features/finance';
import { customRemindersReducer } from '../features/reminders';
import { remindersReducer } from '../features/shabbat';
import locationReducer from '../shared/device/locationSlice';
import notificationsReducer from '../shared/device/notificationsSlice';
import { setUnauthorizedHandler } from '../shared/http/httpClient';
import languageReducer from '../shared/i18n/languageSlice';
import themeReducer from '../shared/theme/themeSlice';
import { getUserFromToken } from '../shared/utils/jwt';

// The root store: each feature's reducer (from its index.js) and shared/'s, with what persists.
// Not in shared/ — it imports every feature.

const themePersistConfig = {
  key: 'theme',
  storage: AsyncStorage,
};

const languagePersistConfig = {
  key: 'language',
  storage: AsyncStorage,
};

const locationPersistConfig = {
  key: 'location',
  storage: AsyncStorage,
  whitelist: ['coords'], // last known location survives a reload; status doesn't
};

const calendarPersistConfig = {
  key: 'calendar',
  storage: AsyncStorage,
  whitelist: ['shabbat'],
};

const remindersPersistConfig = {
  key: 'reminders',
  storage: AsyncStorage,
  whitelist: ['candles', 'candleFirings'], // the candle-lighting reminder lives on the phone
};

const customRemindersPersistConfig = {
  key: 'customReminders',
  storage: AsyncStorage,
  whitelist: ['items'], // the user's own reminders; the months shown are set by the Calendar tab
};

const notificationsPersistConfig = {
  key: 'notifications',
  storage: AsyncStorage,
  whitelist: ['promptDismissed'], // the permission is read from Android on every start
};

const appUpdatePersistConfig = {
  key: 'appUpdate',
  storage: AsyncStorage,
  whitelist: ['dismissedVersionCode'], // the release itself is re-read on every start
};

// Only what was loaded, not how: a saved 'loading' would keep it from loading again.
const itemsOnly = createTransform(
  ({ items }) => ({ items, status: 'idle', error: null }),
  null,
  { whitelist: ['categories', 'cards'] },
);

const financePersistConfig = {
  key: 'finance',
  storage: AsyncStorage,
  // Changes the server didn't get yet, and whose they are; the reminders' switch, time and cards (the phone
  // schedules them); your categories and cards, to add an entry with the server out of reach. The rest the API keeps.
  whitelist: [
    'owner',
    'parked',
    'outbox',
    'photoQueue',
    'reminderSettings',
    'reminderCards',
    'categories',
    'cards',
  ],
  transforms: [itemsOnly],
};

const authPersistConfig = {
  key: 'auth',
  storage: AsyncStorage,
  blacklist: ['status', 'error', 'notice'], // ephemeral per-submission state
};

export const store = configureStore({
  reducer: {
    theme: persistReducer(themePersistConfig, themeReducer),
    language: persistReducer(languagePersistConfig, languageReducer),
    auth: persistReducer(authPersistConfig, authReducer),
    location: persistReducer(locationPersistConfig, locationReducer),
    calendar: persistReducer(calendarPersistConfig, calendarReducer),
    profile: profileReducer, // not persisted — fetched when needed (profileSlice)
    reminders: persistReducer(remindersPersistConfig, remindersReducer),
    customReminders: persistReducer(
      customRemindersPersistConfig,
      customRemindersReducer,
    ),
    admin: adminReducer, // not persisted — fetched when the Admin tab opens
    notifications: persistReducer(
      notificationsPersistConfig,
      notificationsReducer,
    ),
    appUpdate: persistReducer(appUpdatePersistConfig, appUpdateReducer),
    finance: persistReducer(financePersistConfig, financeReducer),
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      // A thunk that restarts the app writes the saved state first (changeLanguage).
      thunk: { extraArgument: { flushState: () => persistor.flush() } },
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export const persistor = persistStore(store);

// A 401 for the current token renews it (refreshSession signs out if the server refuses); one for
// an older token is retried with its replacement — only the same user's, never the next one's.
setUnauthorizedHandler((token) => {
  const state = store.getState();
  if (state.auth.accessToken === token) return store.dispatch(refreshSession());
  const sameUser = getUserFromToken(token)?.id === selectUserId(state);
  return Promise.resolve(sameUser ? state.auth.accessToken : null);
});

// How Finance's fake API behaves (the Finance plan's Phase L), from the dev server's
// EXPO_PUBLIC_FAKE_API — see docs/frontend/environment.md. Anything else, an APK included: 'normal'.
const MODES = ['slow', 'offline', 'saves-offline', 'fails'];
const mode = process.env.EXPO_PUBLIC_FAKE_API;

export const FAKE_API_MODE = MODES.includes(mode) ? mode : 'normal';

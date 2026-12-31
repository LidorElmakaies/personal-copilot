// Baked in at build time — see docs/specs/services.md#frontend. Gateway (EXPO_PUBLIC_GATEWAY_ORIGIN)
// is optional: only logging in (the Finance tab), Account and the hidden Admin call it, and they fail without it.
const BASE_URL = process.env.EXPO_PUBLIC_GATEWAY_ORIGIN || null;

export const URLS = {
  gateway: BASE_URL, // every API call; null when the build has none
  // The APK registry's folder (latest.json), baked in by `apk.js build` — null in a dev server.
  apkRegistry: process.env.EXPO_PUBLIC_APK_REGISTRY_URL || null,
};

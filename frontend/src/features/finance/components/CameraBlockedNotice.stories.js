import CameraBlockedNotice from './CameraBlockedNotice';

// Artboards 34–35. Open settings opens the app's page in Android's settings.
export default {
  component: CameraBlockedNotice,
  parameters: { language: 'en' },
};

export const Default = {};
export const Hebrew = { parameters: { language: 'he' } };

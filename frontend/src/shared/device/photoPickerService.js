import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';

// The camera and the gallery, no Redux knowledge — called only from thunks.
export class CameraDeniedError extends Error {}

// `source`: 'camera' (one photo; asks for the camera permission first) or 'gallery' (Android's photo
// picker, several at once, no permission). Resolves `[{ uri, width, height }]` — `[]` when cancelled.
// Full size, no EXIF asked for; shrinking is the caller's.
export async function pickPhotos(source) {
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new CameraDeniedError('Camera permission denied');
  }
  const options = { mediaTypes: ['images'], quality: 1, exif: false };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: true,
          orderedSelection: true,
        });
  if (result.canceled) return [];
  return result.assets.map(({ uri, width, height }) => ({
    uri,
    width,
    height,
  }));
}

// The app's page in Android's settings, where a refused camera is allowed again.
export function openSettings() {
  return Linking.openSettings();
}

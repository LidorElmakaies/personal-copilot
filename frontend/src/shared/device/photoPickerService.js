import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import { shrinkResize } from '../utils/photoSize';

// The camera and the gallery, no Redux knowledge — called only from thunks.
export class CameraDeniedError extends Error {}

// The shrunk JPEG's quality: a receipt stays readable at ~250–400 KB.
const JPEG_QUALITY = 0.8;

// `source`: 'camera' (one photo; asks for the camera permission first) or 'gallery' (Android's photo
// picker, several at once, no permission). Resolves `[{ uri, width, height }]` — `[]` when cancelled.
// Full size, no EXIF asked for; `shrinkPhoto` each before anything else.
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

// A picked photo as a new JPEG in the cache, its longest side at most 1600 (never enlarged), upright:
// decoding applies its EXIF rotation, and the new file has no EXIF at all — the location goes. The
// picker's full-size copy in the cache is deleted. Resolves `{ uri, width, height }`.
export async function shrinkPhoto(uri) {
  const context = ImageManipulator.manipulate(uri);
  const refs = [];
  try {
    // Rendered once for its real size (rotation applied); the resize reuses the same decode.
    refs.push(await context.renderAsync());
    const resize = shrinkResize(refs[0].width, refs[0].height);
    if (resize) {
      context.resize(resize);
      refs.push(await context.renderAsync());
    }
    const saved = await refs[refs.length - 1].saveAsync({
      compress: JPEG_QUALITY,
      format: SaveFormat.JPEG,
    });
    deleteCachedOriginal(uri);
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } finally {
    // The decoded images are large: freed now, not when collected.
    refs.forEach((ref) => ref.release());
    context.release();
  }
}

// Only a copy the picker made in the app's own cache — never a file elsewhere.
function deleteCachedOriginal(uri) {
  if (!uri.startsWith(Paths.cache.uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Left for Android to clear with the rest of the cache.
  }
}

// The app's page in Android's settings, where a refused camera is allowed again.
export function openSettings() {
  return Linking.openSettings();
}

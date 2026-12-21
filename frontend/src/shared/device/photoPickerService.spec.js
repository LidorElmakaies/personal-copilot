// The camera and gallery over expo-image-picker: the camera asks its permission first (refused → a
// CameraDeniedError, the camera never opened); the gallery picks several, with no permission; a
// cancel is `[]`; only uri, width and height come back.
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import {
  CameraDeniedError,
  openSettings,
  pickPhotos,
} from './photoPickerService';

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const asset = (n) => ({
  uri: `file:///cache/${n}.jpg`,
  width: 4000,
  height: 3000,
  exif: { GPSLatitude: 32 },
  fileName: `${n}.jpg`,
});

beforeEach(() => jest.clearAllMocks());

describe('pickPhotos', () => {
  it('takes one photo with the camera once its permission is granted', async () => {
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: true,
    });
    ImagePicker.launchCameraAsync.mockResolvedValue({
      canceled: false,
      assets: [asset(1)],
    });
    await expect(pickPhotos('camera')).resolves.toEqual([
      { uri: 'file:///cache/1.jpg', width: 4000, height: 3000 },
    ]);
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    });
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it("throws CameraDeniedError and doesn't open the camera when refused", async () => {
    ImagePicker.requestCameraPermissionsAsync.mockResolvedValue({
      granted: false,
    });
    await expect(pickPhotos('camera')).rejects.toBeInstanceOf(
      CameraDeniedError,
    );
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('picks several from the gallery in the order chosen, with no permission', async () => {
    ImagePicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [asset(1), asset(2), asset(3)],
    });
    const photos = await pickPhotos('gallery');
    expect(photos.map((p) => p.uri)).toEqual([
      'file:///cache/1.jpg',
      'file:///cache/2.jpg',
      'file:///cache/3.jpg',
    ]);
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        allowsMultipleSelection: true,
        orderedSelection: true,
        exif: false,
      }),
    );
    expect(ImagePicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  });

  it('returns nothing when cancelled', async () => {
    ImagePicker.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
      assets: null,
    });
    await expect(pickPhotos('gallery')).resolves.toEqual([]);
  });
});

describe('openSettings', () => {
  it("opens the app's page in Android's settings", async () => {
    const spy = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    await openSettings();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

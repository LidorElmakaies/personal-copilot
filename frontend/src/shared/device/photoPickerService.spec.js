// The camera and gallery over expo-image-picker: the camera asks its permission first (refused → a
// CameraDeniedError, the camera never opened); the gallery picks several, with no permission; a
// cancel is `[]`; only uri, width and height come back. shrinkPhoto: ~1600 px JPEG from the upright
// decode, never enlarged, always saved again (no EXIF); the picker's cached copy deleted; decodes freed.
import { ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Linking } from 'react-native';
import {
  CameraDeniedError,
  openSettings,
  pickPhotos,
  shrinkPhoto,
} from './photoPickerService';

const CACHE = 'file:///data/user/0/app/cache/';
const mockDeleted = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///data/user/0/app/cache/' } },
  File: jest.fn().mockImplementation((uri) => ({
    exists: true,
    delete: () => mockDeleted.push(uri),
  })),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: jest.fn() },
}));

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

// One decoded image of `width`×`height` (rotation applied) behind ImageManipulator.manipulate: what it
// renders, resized as asked, and what was saved and released.
function decoded(width, height, { failSave } = {}) {
  const made = { resizes: [], released: [], saved: [] };
  let size = { width, height };
  const ref = (w, h) => {
    const r = {
      width: w,
      height: h,
      saveAsync: jest.fn(async (options) => {
        if (failSave) throw new Error('No space');
        made.saved.push({ w, h, options });
        return { uri: `${CACHE}ImageManipulator/out.jpg`, width: w, height: h };
      }),
      release: () => made.released.push(`${w}x${h}`),
    };
    return r;
  };
  const context = {
    renderAsync: jest.fn(async () => ref(size.width, size.height)),
    resize: jest.fn((r) => {
      made.resizes.push(r);
      size = r.width
        ? {
            width: r.width,
            height: Math.round((size.height * r.width) / size.width),
          }
        : {
            width: Math.round((size.width * r.height) / size.height),
            height: r.height,
          };
      return context;
    }),
    release: () => made.released.push('context'),
  };
  ImageManipulator.manipulate.mockReturnValue(context);
  return made;
}

describe('shrinkPhoto', () => {
  beforeEach(() => {
    mockDeleted.length = 0;
  });

  it('a large photo: longest side to 1600, saved as an 80% JPEG', async () => {
    const made = decoded(3000, 4000);
    const shrunk = await shrinkPhoto(`${CACHE}ImagePicker/big.jpeg`);
    expect(ImageManipulator.manipulate).toHaveBeenCalledWith(
      `${CACHE}ImagePicker/big.jpeg`,
    );
    expect(made.resizes).toEqual([{ height: 1600 }]);
    expect(made.saved).toEqual([
      { w: 1200, h: 1600, options: { compress: 0.8, format: 'jpeg' } },
    ]);
    expect(shrunk).toEqual({
      uri: `${CACHE}ImageManipulator/out.jpg`,
      width: 1200,
      height: 1600,
    });
  });

  it('sizes from the decoded, upright image — not what the picker said', async () => {
    // A camera photo stored sideways: the picker said 4000×3000, upright it's 3000×4000.
    const made = decoded(3000, 4000);
    await shrinkPhoto(`${CACHE}ImagePicker/sideways.jpeg`);
    expect(made.resizes).toEqual([{ height: 1600 }]);
  });

  it('a small photo is not enlarged, but still saved again — no EXIF left', async () => {
    const made = decoded(1200, 900);
    await shrinkPhoto(`${CACHE}ImagePicker/small.jpeg`);
    expect(made.resizes).toEqual([]);
    expect(made.saved).toEqual([
      { w: 1200, h: 900, options: { compress: 0.8, format: 'jpeg' } },
    ]);
  });

  it("deletes the picker's full-size copy in the cache — only there", async () => {
    decoded(4000, 3000);
    await shrinkPhoto(`${CACHE}ImagePicker/a.jpeg`);
    decoded(4000, 3000);
    await shrinkPhoto('file:///storage/emulated/0/DCIM/Camera/b.jpg');
    expect(mockDeleted).toEqual([`${CACHE}ImagePicker/a.jpeg`]);
  });

  it('frees every decoded image, even when saving fails; the original stays', async () => {
    const made = decoded(4000, 3000, { failSave: true });
    await expect(shrinkPhoto(`${CACHE}ImagePicker/a.jpeg`)).rejects.toThrow(
      'No space',
    );
    expect(made.released).toEqual(['4000x3000', '1600x1200', 'context']);
    expect(mockDeleted).toEqual([]);
  });
});

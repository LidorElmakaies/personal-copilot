// Android's file picker over expo-document-picker: one file of the types asked, copied into the cache;
// a cancel is null; only uri, name, mimeType and size come back.
import * as DocumentPicker from 'expo-document-picker';
import { XLSX, pickDocument } from './documentPickerService';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

describe('pickDocument', () => {
  beforeEach(() => DocumentPicker.getDocumentAsync.mockReset());

  it('asks for one file of the given types, copied into the cache', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: true });
    await pickDocument([XLSX]);
    expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith({
      type: [XLSX],
      copyToCacheDirectory: true,
      multiple: false,
    });
  });

  it('resolves null when cancelled', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({
      canceled: true,
      assets: null,
    });
    await expect(pickDocument([XLSX])).resolves.toBeNull();
  });

  it('resolves the picked file', async () => {
    DocumentPicker.getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///cache/DocumentPicker/a.xlsx',
          name: 'MAX-November-2026.xlsx',
          mimeType: XLSX,
          size: 18432,
          lastModified: 1,
        },
      ],
    });
    await expect(pickDocument([XLSX])).resolves.toEqual({
      uri: 'file:///cache/DocumentPicker/a.xlsx',
      name: 'MAX-November-2026.xlsx',
      mimeType: XLSX,
      size: 18432,
    });
  });
});

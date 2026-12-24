import * as DocumentPicker from 'expo-document-picker';

// Android's file picker, no Redux knowledge — called only from thunks.
export const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// One file of the given MIME types, copied into the app's cache (a file:// uri a multipart upload
// can send). Resolves `{ uri, name, mimeType, size }`, or null when cancelled.
export async function pickDocument(types) {
  const result = await DocumentPicker.getDocumentAsync({
    type: types,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled) return null;
  const { uri, name, mimeType, size } = result.assets[0];
  return { uri, name, mimeType, size };
}

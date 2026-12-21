import { Directory, File, Paths } from 'expo-file-system';

// Photos waiting to be sent, kept in the app's own storage (not the cache, which Android may empty) until
// the server has them. No Redux knowledge — called only from thunks.
const folder = () => new Directory(Paths.document, 'finance-photos');

// A copy of `uri` under `name` in the folder; the one in the cache (the shrunk photo) is deleted.
// Resolves the kept file's uri.
export async function keepPhoto(uri, name) {
  const dir = folder();
  if (!dir.exists) dir.create({ intermediates: true });
  const kept = new File(dir, name);
  if (kept.exists) kept.delete();
  const from = new File(uri);
  from.copy(kept);
  if (uri.startsWith(Paths.cache.uri)) from.delete();
  return kept.uri;
}

// Deletes a kept photo (sent, or removed before it was); anything outside the folder is left alone.
export async function dropPhoto(uri) {
  if (!uri?.startsWith(folder().uri)) return;
  const file = new File(uri);
  if (file.exists) file.delete();
}

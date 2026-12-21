import { File } from 'expo-file-system';
import { dropPhoto, keepPhoto } from './photoStore';

// A stand-in file system: which files exist, and what was copied where.
const mockFiles = new Set();
const mockCopies = [];
jest.mock('expo-file-system', () => {
  const join = (dir, name) => `${dir.uri ?? dir}${name}`;
  class MockFile {
    constructor(dirOrUri, name) {
      this.uri = name ? join(dirOrUri, name) : dirOrUri;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    copy(to) {
      mockCopies.push([this.uri, to.uri]);
      mockFiles.add(to.uri);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  class MockDirectory {
    constructor(parent, name) {
      this.uri = `${parent.uri}${name}/`;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {
      mockFiles.add(this.uri);
    }
  }
  return {
    File: MockFile,
    Directory: MockDirectory,
    Paths: {
      cache: { uri: 'file:///cache/' },
      document: { uri: 'file:///docs/' },
    },
  };
});

describe('photoStore', () => {
  beforeEach(() => {
    mockFiles.clear();
    mockCopies.length = 0;
  });

  it('keeps a shrunk photo in the app’s own folder and deletes it from the cache', async () => {
    mockFiles.add('file:///cache/small.jpg');
    const kept = await keepPhoto('file:///cache/small.jpg', 'photo-1.jpg');
    expect(kept).toBe('file:///docs/finance-photos/photo-1.jpg');
    expect(mockCopies).toEqual([['file:///cache/small.jpg', kept]]);
    expect(mockFiles.has('file:///cache/small.jpg')).toBe(false);
    expect(new File(kept).exists).toBe(true);
  });

  it('leaves a file outside the cache where it is', async () => {
    mockFiles.add('file:///elsewhere/a.jpg');
    await keepPhoto('file:///elsewhere/a.jpg', 'photo-2.jpg');
    expect(mockFiles.has('file:///elsewhere/a.jpg')).toBe(true);
  });

  it('drops only its own photos', async () => {
    mockFiles.add('file:///docs/finance-photos/photo-3.jpg');
    mockFiles.add('file:///cache/other.jpg');
    await dropPhoto('file:///docs/finance-photos/photo-3.jpg');
    await dropPhoto('file:///cache/other.jpg');
    await dropPhoto(undefined);
    expect([...mockFiles]).toEqual(['file:///cache/other.jpg']);
  });
});

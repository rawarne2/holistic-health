import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { makeExport, removeExports, shareExport } from './export-file';

/** The files on a pretend phone, by address. */
const mockFiles = new Map<string, string>();
const mockShare = jest.fn(async (_content: object) => ({ action: 'sharedAction' }));
const mockText = jest.fn<() => Promise<string>>();
let mockStuck = false;

jest.mock('expo-file-system', () => {
  const join = (parts: (string | { uri: string })[]) => parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    create() {
      mockFiles.set(this.uri, 'folder');
    }
    delete() {
      if (mockStuck) throw new Error('disk');
      for (const uri of [...mockFiles.keys()]) if (uri === this.uri || uri.startsWith(`${this.uri}/`)) mockFiles.delete(uri);
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    async write(text: string) {
      mockFiles.set(this.uri, text);
    }
  }
  return { Directory, File, Paths: { cache: { uri: 'file:///cache' } } };
});
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, Share: { share: (content: object) => mockShare(content) } }));
jest.mock('@/lib/export-data', () => ({ exportText: () => mockText() }));

const PHOTO = 'file:///cache/ImagePicker/a.jpg';

beforeEach(() => {
  mockStuck = false;
  mockFiles.clear();
  mockFiles.set(PHOTO, 'photo');
  mockText.mockReset().mockResolvedValue('{}');
});

const exported = () => [...mockFiles.keys()].filter((uri) => uri.startsWith('file:///cache/Export/'));

describe('an exported file', () => {
  it('is written to its own folder in the cache, and replaces the one before', async () => {
    await makeExport('food');
    const uri = await makeExport('everything');
    expect(uri).toMatch(/^file:\/\/\/cache\/Export\/holistic-health-everything-.*\.json$/);
    expect(exported()).toEqual([uri]);
    expect(mockFiles.get(uri)).toBe('{}');
  });

  it('is removed without touching anything else in the cache', async () => {
    await makeExport('everything');
    removeExports();
    expect([...mockFiles.keys()]).toEqual([PHOTO]);
    expect(() => removeExports()).not.toThrow();
  });

  it('never fails because a file could not be removed', async () => {
    await makeExport('everything');
    mockStuck = true;
    expect(() => removeExports()).not.toThrow();
  });

  it('is not made when your data could not be read', async () => {
    mockText.mockRejectedValue(new Error('offline'));
    await expect(makeExport('everything')).rejects.toThrow('offline');
    expect(exported()).toEqual([]);
  });

  it('goes to the share sheet as a file', async () => {
    await shareExport('file:///cache/Export/a.json');
    expect(mockShare).toHaveBeenCalledWith({ url: 'file:///cache/Export/a.json' });
  });
});

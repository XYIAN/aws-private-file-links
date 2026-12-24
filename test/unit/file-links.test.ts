import { beforeEach, describe, expect, it } from 'vitest';
import { ownerOnly } from '../../src/files/access-policy.ts';
import { FileLinks, FileNotFoundError } from '../../src/files/file-links.ts';
import type { FileStore, SignedRequest } from '../../src/files/file-store.ts';
import type { NewFile, StoredFile } from '../../src/files/stored-file.ts';

class FakeFileStore implements FileStore {
  readonly signedUploads: NewFile[] = [];
  readonly signedDownloads: StoredFile[] = [];
  readonly files = new Map<string, StoredFile>();

  signUpload(file: NewFile): Promise<SignedRequest> {
    this.signedUploads.push(file);
    return Promise.resolve(signedRequest('PUT', file.id));
  }

  signDownload(file: StoredFile): Promise<SignedRequest> {
    this.signedDownloads.push(file);
    return Promise.resolve(signedRequest('GET', file.id));
  }

  find(id: string): Promise<StoredFile | undefined> {
    return Promise.resolve(this.files.get(id));
  }
}

function signedRequest(method: 'GET' | 'PUT', id: string): SignedRequest {
  return { method, url: `https://files.test/${id}`, headers: {}, expiresInSeconds: 300 };
}

const report = { name: 'report.pdf', contentType: 'application/pdf', sizeInBytes: 1024 };

describe('FileLinks', () => {
  let store: FakeFileStore;
  let links: FileLinks;

  beforeEach(() => {
    store = new FakeFileStore();
    links = new FileLinks(store, ownerOnly);
  });

  describe('createUpload', () => {
    it('signs an upload that belongs to the caller', async () => {
      const { fileId, upload } = await links.createUpload('ana', report);
      expect(store.signedUploads).toEqual([{ ...report, id: fileId, ownerId: 'ana' }]);
      expect(upload).toEqual(signedRequest('PUT', fileId));
    });

    it('gives every file its own id, even when the details are the same', async () => {
      const first = await links.createUpload('ana', report);
      const second = await links.createUpload('ana', report);
      expect(first.fileId).not.toBe(second.fileId);
    });
  });

  describe('createDownload', () => {
    const file = { id: 'file-1', ownerId: 'ana', name: 'report.pdf' };

    beforeEach(() => {
      store.files.set(file.id, file);
    });

    it('signs a download for the owner', async () => {
      expect(await links.createDownload('ana', file.id)).toEqual(signedRequest('GET', file.id));
      expect(store.signedDownloads).toEqual([file]);
    });

    it('signs nothing for anyone else', async () => {
      await expect(links.createDownload('ben', file.id)).rejects.toThrow(FileNotFoundError);
      expect(store.signedDownloads).toEqual([]);
    });

    it('answers the same for a file of someone else and a file that does not exist', async () => {
      const forbidden = await links.createDownload('ben', file.id).catch(String);
      const missing = await links.createDownload('ben', 'file-2').catch(String);
      expect(forbidden).toBe('FileNotFoundError: There is no file with id file-1.');
      expect(missing).toBe('FileNotFoundError: There is no file with id file-2.');
    });

    it('asks the access policy it was given', async () => {
      const everyone = new FileLinks(store, () => true);
      await everyone.createDownload('ben', file.id);
      expect(store.signedDownloads).toEqual([file]);
    });
  });
});

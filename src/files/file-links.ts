import { randomUUID } from 'node:crypto';
import type { AccessPolicy } from './access-policy.ts';
import type { FileStore, SignedRequest } from './file-store.ts';
import type { FileDetails } from './stored-file.ts';

/** Also used when the file exists but the caller may not read it, so ids cannot be probed. */
export class FileNotFoundError extends Error {
  override readonly name = 'FileNotFoundError';

  constructor(id: string) {
    super(`There is no file with id ${id}.`);
  }
}

export class FileLinks {
  readonly #store: FileStore;
  readonly #mayDownload: AccessPolicy;

  constructor(store: FileStore, mayDownload: AccessPolicy) {
    this.#store = store;
    this.#mayDownload = mayDownload;
  }

  async createUpload(
    userId: string,
    details: FileDetails,
  ): Promise<{ fileId: string; upload: SignedRequest }> {
    const fileId = randomUUID();
    const upload = await this.#store.signUpload({ ...details, id: fileId, ownerId: userId });
    return { fileId, upload };
  }

  async createDownload(userId: string, fileId: string): Promise<SignedRequest> {
    const file = await this.#store.find(fileId);
    if (!file || !this.#mayDownload(userId, file)) throw new FileNotFoundError(fileId);
    return this.#store.signDownload(file);
  }
}

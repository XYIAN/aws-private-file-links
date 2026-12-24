import type { NewFile, StoredFile } from './stored-file.ts';

/** A request the caller must send exactly as described, before it expires. */
export interface SignedRequest {
  method: 'GET' | 'PUT';
  url: string;
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface FileStore {
  signUpload(file: NewFile): Promise<SignedRequest>;
  signDownload(file: StoredFile): Promise<SignedRequest>;
  find(id: string): Promise<StoredFile | undefined>;
}

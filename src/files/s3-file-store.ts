import {
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { FileStore, SignedRequest } from './file-store.ts';
import type { NewFile, StoredFile } from './stored-file.ts';

const OWNER_ID = 'owner-id';
const FILE_NAME = 'file-name';

export class S3FileStore implements FileStore {
  readonly #client: S3Client;
  readonly #bucket: string;
  readonly #linkLifetimeInSeconds: number;

  constructor(client: S3Client, bucket: string, linkLifetimeInSeconds: number) {
    this.#client = client;
    this.#bucket = bucket;
    this.#linkLifetimeInSeconds = linkLifetimeInSeconds;
  }

  async signUpload(file: NewFile): Promise<SignedRequest> {
    const metadata = {
      [OWNER_ID]: encodeURIComponent(file.ownerId),
      [FILE_NAME]: encodeURIComponent(file.name),
    };
    const metadataHeaders = Object.fromEntries(
      Object.entries(metadata).map(([key, value]) => [`x-amz-meta-${key}`, value]),
    );
    const command = new PutObjectCommand({
      ...this.#locate(file.id),
      ContentType: file.contentType,
      ContentLength: file.sizeInBytes,
      IfNoneMatch: '*',
      Metadata: metadata,
    });
    const url = await getSignedUrl(this.#client, command, {
      expiresIn: this.#linkLifetimeInSeconds,
      signableHeaders: new Set(['content-type']),
      unhoistableHeaders: new Set(Object.keys(metadataHeaders)),
    });
    return {
      method: 'PUT',
      url,
      headers: { 'content-type': file.contentType, 'if-none-match': '*', ...metadataHeaders },
      expiresInSeconds: this.#linkLifetimeInSeconds,
    };
  }

  async signDownload(file: StoredFile): Promise<SignedRequest> {
    const command = new GetObjectCommand({
      ...this.#locate(file.id),
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeHeaderValue(file.name)}`,
    });
    const url = await getSignedUrl(this.#client, command, {
      expiresIn: this.#linkLifetimeInSeconds,
    });
    return { method: 'GET', url, headers: {}, expiresInSeconds: this.#linkLifetimeInSeconds };
  }

  async find(id: string): Promise<StoredFile | undefined> {
    const metadata = await this.#readMetadata(id);
    const ownerId = metadata?.[OWNER_ID];
    const name = metadata?.[FILE_NAME];
    if (ownerId === undefined || name === undefined) return undefined;
    return { id, ownerId: decodeURIComponent(ownerId), name: decodeURIComponent(name) };
  }

  async #readMetadata(id: string): Promise<Record<string, string> | undefined> {
    try {
      const { Metadata } = await this.#client.send(new HeadObjectCommand(this.#locate(id)));
      return Metadata;
    } catch (error) {
      if (error instanceof NotFound) return undefined;
      throw error;
    }
  }

  #locate(id: string): { Bucket: string; Key: string } {
    return { Bucket: this.#bucket, Key: `files/${id}` };
  }
}

/** Escapes the characters RFC 8187 reserves and encodeURIComponent leaves alone. */
function encodeHeaderValue(value: string): string {
  return encodeURIComponent(value).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

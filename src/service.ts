import type { S3Client } from '@aws-sdk/client-s3';
import { ownerOnly } from './files/access-policy.ts';
import { FileLinks } from './files/file-links.ts';
import { S3FileStore } from './files/s3-file-store.ts';
import { createHandler, type Handler } from './http/handler.ts';

const LINK_LIFETIME_IN_SECONDS = 300;

export function createService(client: S3Client, bucket: string): Handler {
  const store = new S3FileStore(client, bucket, LINK_LIFETIME_IN_SECONDS);
  return createHandler(new FileLinks(store, ownerOnly), console.error);
}

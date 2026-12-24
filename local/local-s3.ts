import {
  CreateBucketCommand,
  HeadBucketCommand,
  NotFound,
  type S3Client,
} from '@aws-sdk/client-s3';
import { createS3Client } from '../src/files/s3-client.ts';

export const LOCAL_BUCKET = 'private-files';

/** The keys match compose.yaml and open nothing but the stand-in on this machine. */
export function createLocalS3Client(): S3Client {
  return createS3Client({
    endpoint: 'http://localhost:7070',
    forcePathStyle: true,
    region: 'us-east-1',
    credentials: { accessKeyId: 'local', secretAccessKey: 'local-secret' },
  });
}

export async function ensureLocalBucket(client: S3Client): Promise<void> {
  try {
    await client.send(new HeadBucketCommand({ Bucket: LOCAL_BUCKET }));
  } catch (error) {
    if (!(error instanceof NotFound)) throw error;
    await client.send(new CreateBucketCommand({ Bucket: LOCAL_BUCKET }));
  }
}

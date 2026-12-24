import type { S3Client } from '@aws-sdk/client-s3';
import { createS3Client } from '../../src/files/s3-client.ts';

export interface SentRequest {
  method: string;
  hostname: string;
  path: string;
}

/** Runs the real AWS SDK, but answers its HTTP requests here instead of on the network. */
export function createFakeS3(answer: { statusCode: number; headers?: Record<string, string> }): {
  client: S3Client;
  sent: SentRequest[];
} {
  const sent: SentRequest[] = [];
  const requestHandler = {
    handle: (request: SentRequest) => {
      sent.push(request);
      return Promise.resolve({ response: { headers: {}, ...answer } });
    },
  };
  const client = createS3Client({
    region: 'eu-west-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    maxAttempts: 1,
    requestHandler,
  });
  return { client, sent };
}

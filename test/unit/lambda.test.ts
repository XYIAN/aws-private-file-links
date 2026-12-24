import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignedRequest } from '../../src/files/file-store.ts';

const uploadEvent = {
  routeKey: 'POST /files',
  body: JSON.stringify({ name: 'report.pdf', contentType: 'application/pdf', sizeInBytes: 1024 }),
  requestContext: { authorizer: { jwt: { claims: { sub: 'ana' } } } },
} as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

describe('lambda', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('AWS_REGION', 'eu-west-1');
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('issues five-minute links for the bucket it is configured with', async () => {
    vi.stubEnv('BUCKET_NAME', 'private-files');
    const { handler } = await import('../../src/lambda.ts');
    const response = await handler(uploadEvent);
    expect(response.statusCode).toBe(201);

    const { upload } = JSON.parse(response.body) as { upload: SignedRequest };
    expect(upload.expiresInSeconds).toBe(300);
    expect(new URL(upload.url).host).toBe('private-files.s3.eu-west-1.amazonaws.com');
  });

  it('fails to start without a bucket name', async () => {
    vi.stubEnv('BUCKET_NAME', undefined);
    await expect(import('../../src/lambda.ts')).rejects.toThrow('BUCKET_NAME is not set.');
  });
});

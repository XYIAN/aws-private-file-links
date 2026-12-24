import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createService } from '../../src/service.ts';
import { createFakeS3 } from './fake-s3.ts';

const fileOfAna = {
  statusCode: 200,
  headers: { 'x-amz-meta-owner-id': 'ana', 'x-amz-meta-file-name': 'report.pdf' },
};

function requestLink(userId: string): APIGatewayProxyEventV2WithJWTAuthorizer {
  return {
    routeKey: 'GET /files/{id}/link',
    pathParameters: { id: '0b9c1c1e-7a43-4c55-9d5c-1f2f0a3d8f10' },
    requestContext: { authorizer: { jwt: { claims: { sub: userId } } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

describe('createService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives a download link to the owner and to nobody else', async () => {
    const service = createService(createFakeS3(fileOfAna).client, 'private-files');
    expect((await service(requestLink('ana'))).statusCode).toBe(200);
    expect((await service(requestLink('ben'))).statusCode).toBe(404);
  });

  it('logs the cause when S3 refuses the service itself', async () => {
    const log = vi.spyOn(console, 'error').mockReturnValue();
    const service = createService(createFakeS3({ statusCode: 403 }).client, 'private-files');
    expect((await service(requestLink('ana'))).statusCode).toBe(500);
    expect(log).toHaveBeenCalledOnce();
  });
});

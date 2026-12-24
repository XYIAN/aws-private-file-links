import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileNotFoundError } from '../../src/files/file-links.ts';
import type { SignedRequest } from '../../src/files/file-store.ts';
import { createHandler, type FileLinkService } from '../../src/http/handler.ts';

const fileId = '0b9c1c1e-7a43-4c55-9d5c-1f2f0a3d8f10';
const link: SignedRequest = {
  method: 'GET',
  url: 'https://files.test/signed',
  headers: {},
  expiresInSeconds: 300,
};
const report = { name: 'report.pdf', contentType: 'application/pdf', sizeInBytes: 1024 };

interface EventOptions {
  routeKey: string;
  body?: string;
  isBase64Encoded?: boolean;
  id?: string;
  claims?: Record<string, string>;
}

function createEvent({ claims = { sub: 'ana' }, id, ...rest }: EventOptions) {
  return {
    ...rest,
    pathParameters: { id },
    requestContext: { authorizer: { jwt: { claims, scopes: [] } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

function createUploadEvent(details: unknown) {
  return createEvent({ routeKey: 'POST /files', body: JSON.stringify(details) });
}

describe('handler', () => {
  const links = {
    createUpload: vi.fn<FileLinkService['createUpload']>(),
    createDownload: vi.fn<FileLinkService['createDownload']>(),
  };
  const logError = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    links.createUpload.mockResolvedValue({ fileId, upload: { ...link, method: 'PUT' } });
    links.createDownload.mockResolvedValue(link);
  });

  async function send(event: APIGatewayProxyEventV2WithJWTAuthorizer) {
    const response = await createHandler(links, logError)(event);
    return { ...response, body: JSON.parse(response.body) as unknown };
  }

  describe('POST /files', () => {
    it('answers 201 with an upload link for the signed-in user', async () => {
      const response = await send(createUploadEvent(report));
      expect(response).toEqual({
        statusCode: 201,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
        body: { fileId, upload: { ...link, method: 'PUT' } },
      });
      expect(links.createUpload).toHaveBeenCalledExactlyOnceWith('ana', report);
    });

    it('reads a body that API Gateway encoded as base64', async () => {
      const body = Buffer.from(JSON.stringify(report)).toString('base64');
      const event = createEvent({ routeKey: 'POST /files', body, isBase64Encoded: true });
      expect((await send(event)).statusCode).toBe(201);
    });

    it.each([
      ['name', { ...report, name: '' }],
      ['name', { ...report, name: 'x'.repeat(121) }],
      ['name', { ...report, name: 'folder/report.pdf' }],
      ['name', { ...report, name: 'line\nbreak.pdf' }],
      ['name', { ...report, name: 'broken \ud800.pdf' }],
      ['contentType', { ...report, contentType: 'pdf' }],
      ['contentType', { ...report, contentType: `text/${'x'.repeat(123)}` }],
      ['contentType', { ...report, contentType: 'text/plain\r\nx-injected: 1' }],
      ['sizeInBytes', { ...report, sizeInBytes: 0 }],
      ['sizeInBytes', { ...report, sizeInBytes: 1.5 }],
      ['sizeInBytes', { ...report, sizeInBytes: 25 * 1024 * 1024 + 1 }],
    ])('answers 400 and names %s for %j', async (path, details) => {
      const response = await send(createUploadEvent(details));
      expect(response.statusCode).toBe(400);
      expect(response.headers['content-type']).toBe('application/problem+json');
      expect(response.body).toMatchObject({ status: 400, errors: [{ path }] });
      expect(links.createUpload).not.toHaveBeenCalled();
    });

    it('accepts the largest allowed file', async () => {
      const largest = { ...report, sizeInBytes: 25 * 1024 * 1024 };
      expect((await send(createUploadEvent(largest))).statusCode).toBe(201);
    });

    it('accepts the longest name and user id, which together fit in S3 metadata', async () => {
      const name = '文'.repeat(120);
      const sub = '|'.repeat(255);
      const body = JSON.stringify({ ...report, name });
      const response = await send(createEvent({ routeKey: 'POST /files', body, claims: { sub } }));
      expect(response.statusCode).toBe(201);

      const metadata = `owner-id${encodeURIComponent(sub)}file-name${encodeURIComponent(name)}`;
      expect(metadata.length).toBeLessThanOrEqual(2048);
    });

    it('refuses an owner chosen by the client', async () => {
      const response = await send(createUploadEvent({ ...report, ownerId: 'ben' }));
      expect(response.statusCode).toBe(400);
    });

    it.each([undefined, '', '{"name":'])('answers 400 when the body is %j', async (body) => {
      const event = createEvent({ routeKey: 'POST /files', ...(body !== undefined && { body }) });
      const response = await send(event);
      expect(response.statusCode).toBe(400);
      expect(response.body).toMatchObject({ detail: 'The request body is not valid JSON.' });
    });
  });

  describe('GET /files/{id}/link', () => {
    const routeKey = 'GET /files/{id}/link';

    it('answers 200 with a download link for the signed-in user', async () => {
      const response = await send(createEvent({ routeKey, id: fileId }));
      expect(response.statusCode).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual(link);
      expect(links.createDownload).toHaveBeenCalledExactlyOnceWith('ana', fileId);
    });

    it('answers 404 when the service finds no file for this user', async () => {
      links.createDownload.mockRejectedValue(new FileNotFoundError(fileId));
      const response = await send(createEvent({ routeKey, id: fileId }));
      expect(response.statusCode).toBe(404);
      expect(response.body).toEqual({
        type: 'about:blank',
        title: 'Not Found',
        status: 404,
        detail: `There is no file with id ${fileId}.`,
      });
    });

    it.each(['../secrets', 'file-1', undefined])(
      'answers 404 for the id %j without looking it up',
      async (id) => {
        const event = createEvent({ routeKey, ...(id !== undefined && { id }) });
        expect((await send(event)).statusCode).toBe(404);
        expect(links.createDownload).not.toHaveBeenCalled();
      },
    );
  });

  it.each([{}, { sub: '' }, { sub: 'x'.repeat(256) }, { sub: 'añа' }])(
    'answers 401 when the token names no user: %j',
    async (claims) => {
      const response = await send(
        createEvent({ routeKey: 'GET /files/{id}/link', id: fileId, claims }),
      );
      expect(response.statusCode).toBe(401);
      expect(links.createDownload).not.toHaveBeenCalled();
    },
  );

  it('answers 404 for a route it does not know', async () => {
    expect((await send(createEvent({ routeKey: 'DELETE /files' }))).statusCode).toBe(404);
  });

  it('logs an unexpected error and hides its message from the client', async () => {
    const failure = new Error('Access Denied for role file-links');
    links.createDownload.mockRejectedValue(failure);
    const response = await send(createEvent({ routeKey: 'GET /files/{id}/link', id: fileId }));
    expect(response.statusCode).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('Access Denied');
    expect(logError).toHaveBeenCalledExactlyOnceWith(failure);
  });

  it('does not log errors caused by the client', async () => {
    await send(createUploadEvent({}));
    expect(logError).not.toHaveBeenCalled();
  });
});

import { S3Client, type S3ClientConfig } from '@aws-sdk/client-s3';
import { describe, expect, it } from 'vitest';
import { S3FileStore } from '../../src/files/s3-file-store.ts';

interface SentRequest {
  method: string;
  hostname: string;
  path: string;
}

/** Runs the real AWS SDK, but answers its HTTP requests here instead of on the network. */
function createStore(answer: { statusCode: number; headers?: Record<string, string> }) {
  const sent: SentRequest[] = [];
  const requestHandler = {
    handle: (request: SentRequest) => {
      sent.push(request);
      return Promise.resolve({ response: { headers: {}, ...answer } });
    },
  };
  const client = new S3Client({
    region: 'eu-west-1',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    maxAttempts: 1,
    requestHandler: requestHandler as unknown as NonNullable<S3ClientConfig['requestHandler']>,
  });
  return { store: new S3FileStore(client, 'private-files', 300), sent };
}

const upload = {
  id: 'file-1',
  ownerId: 'ana',
  name: 'report.pdf',
  contentType: 'application/pdf',
  sizeInBytes: 1024,
};

describe('S3FileStore', () => {
  describe('signUpload', () => {
    it('signs a PUT for exactly one key, without calling S3', async () => {
      const { store, sent } = createStore({ statusCode: 500 });
      const { method, url, expiresInSeconds } = await store.signUpload(upload);
      const { host, pathname, searchParams } = new URL(url);

      expect(method).toBe('PUT');
      expect(host).toBe('private-files.s3.eu-west-1.amazonaws.com');
      expect(pathname).toBe('/files/file-1');
      expect(expiresInSeconds).toBe(300);
      expect(searchParams.get('X-Amz-Expires')).toBe('300');
      expect(sent).toEqual([]);
    });

    it('fixes the size, type, owner and name, and forbids overwriting', async () => {
      const { store } = createStore({ statusCode: 500 });
      const { url, headers } = await store.signUpload(upload);

      expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')?.split(';')).toEqual([
        'content-length',
        'content-type',
        'host',
        'if-none-match',
        'x-amz-meta-file-name',
        'x-amz-meta-owner-id',
      ]);
      expect(headers).toEqual({
        'content-type': 'application/pdf',
        'if-none-match': '*',
        'x-amz-meta-file-name': 'report.pdf',
        'x-amz-meta-owner-id': 'ana',
      });
    });

    it('does not sign a checksum of the empty body it has at signing time', async () => {
      const { store } = createStore({ statusCode: 500 });
      expect((await store.signUpload(upload)).url).not.toContain('checksum');
    });

    it('encodes names and owners that do not fit in a header', async () => {
      const { store } = createStore({ statusCode: 500 });
      const { headers } = await store.signUpload({ ...upload, name: 'résumé.pdf', ownerId: 'añа' });
      expect(headers).toMatchObject({
        'x-amz-meta-file-name': 'r%C3%A9sum%C3%A9.pdf',
        'x-amz-meta-owner-id': 'a%C3%B1%D0%B0',
      });
    });
  });

  describe('find', () => {
    it('reads the owner and the name without downloading the file', async () => {
      const { store, sent } = createStore({
        statusCode: 200,
        headers: {
          'x-amz-meta-owner-id': 'a%C3%B1a',
          'x-amz-meta-file-name': 'r%C3%A9sum%C3%A9.pdf',
        },
      });
      expect(await store.find('file-1')).toEqual({
        id: 'file-1',
        ownerId: 'aña',
        name: 'résumé.pdf',
      });
      expect(sent).toMatchObject([{ method: 'HEAD', path: '/files/file-1' }]);
    });

    it('returns undefined when S3 has no such object', async () => {
      const { store } = createStore({ statusCode: 404 });
      expect(await store.find('file-1')).toBeUndefined();
    });

    it('returns undefined for an object this service did not create', async () => {
      const { store } = createStore({ statusCode: 200 });
      expect(await store.find('file-1')).toBeUndefined();
    });

    it('does not hide missing permissions as a missing file', async () => {
      const { store } = createStore({ statusCode: 403 });
      await expect(store.find('file-1')).rejects.toMatchObject({
        $metadata: { httpStatusCode: 403 },
      });
    });
  });

  describe('signDownload', () => {
    const file = { id: 'file-1', ownerId: 'ana', name: 'report.pdf' };

    it('signs a GET for exactly one key, without calling S3', async () => {
      const { store, sent } = createStore({ statusCode: 500 });
      const { method, url, headers, expiresInSeconds } = await store.signDownload(file);
      const { pathname, searchParams } = new URL(url);

      expect(method).toBe('GET');
      expect(pathname).toBe('/files/file-1');
      expect(headers).toEqual({});
      expect(expiresInSeconds).toBe(300);
      expect(searchParams.get('X-Amz-Expires')).toBe('300');
      expect(sent).toEqual([]);
    });

    it('makes browsers save the file under its original name instead of opening it', async () => {
      const { store } = createStore({ statusCode: 500 });
      const { url } = await store.signDownload({ ...file, name: `Ana's résumé (1).pdf` });
      expect(new URL(url).searchParams.get('response-content-disposition')).toBe(
        "attachment; filename*=UTF-8''Ana%27s%20r%C3%A9sum%C3%A9%20%281%29.pdf",
      );
    });
  });
});

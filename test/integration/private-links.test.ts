import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startLocalApi } from '../../local/local-api.ts';
import { createLocalS3Client, ensureLocalBucket, LOCAL_BUCKET } from '../../local/local-s3.ts';
import type { SignedRequest } from '../../src/files/file-store.ts';
import { S3FileStore } from '../../src/files/s3-file-store.ts';
import { createService } from '../../src/service.ts';

const content = 'The quarterly numbers.';
const client = createLocalS3Client();

let server: Server;
let apiUrl: string;

beforeAll(async () => {
  await ensureLocalBucket(client);
  server = await startLocalApi(createService(client, LOCAL_BUCKET), 0);
  apiUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  client.destroy();
});

async function requestUpload(userId: string): Promise<{ fileId: string; upload: SignedRequest }> {
  const response = await fetch(`${apiUrl}/files`, {
    method: 'POST',
    headers: { 'x-user-id': userId },
    body: JSON.stringify({
      name: 'résumé (1).txt',
      contentType: 'text/plain',
      sizeInBytes: content.length,
    }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as { fileId: string; upload: SignedRequest };
}

function requestDownload(userId: string, fileId: string): Promise<Response> {
  return fetch(`${apiUrl}/files/${fileId}/link`, { headers: { 'x-user-id': userId } });
}

function put({ url, headers }: SignedRequest, body = content): Promise<Response> {
  return fetch(url, { method: 'PUT', headers, body });
}

describe('private file links against a real S3 API', () => {
  it('lets the owner upload a file and download it again', async () => {
    const { fileId, upload } = await requestUpload('ana');
    expect((await put(upload)).status).toBe(200);

    const link = (await (await requestDownload('ana', fileId)).json()) as SignedRequest;
    const download = await fetch(link.url);
    expect(download.status).toBe(200);
    expect(await download.text()).toBe(content);
    expect(download.headers.get('content-type')).toBe('text/plain');
    expect(download.headers.get('content-disposition')).toBe(
      "attachment; filename*=UTF-8''r%C3%A9sum%C3%A9%20%281%29.txt",
    );
  });

  it('gives no link to another user', async () => {
    const { fileId, upload } = await requestUpload('ana');
    await put(upload);
    expect((await requestDownload('ben', fileId)).status).toBe(404);
  });

  it('gives no download link before the file is uploaded', async () => {
    const { fileId } = await requestUpload('ana');
    expect((await requestDownload('ana', fileId)).status).toBe(404);
  });

  it('refuses a file of another size', async () => {
    const { upload } = await requestUpload('ana');
    expect((await put(upload, `${content} And more.`)).status).toBe(403);
  });

  it.each([
    ['content-type', 'text/html'],
    ['x-amz-meta-owner-id', 'ben'],
  ])('refuses an upload with another %s', async (header, value) => {
    const { upload } = await requestUpload('ana');
    const changed = { ...upload, headers: { ...upload.headers, [header]: value } };
    expect((await put(changed)).status).toBe(403);
  });

  it('refuses to overwrite a file with the same upload link', async () => {
    const { upload } = await requestUpload('ana');
    expect((await put(upload)).status).toBe(200);
    expect((await put(upload)).status).toBe(412);
  });

  it('refuses a download without a signature', async () => {
    const { fileId, upload } = await requestUpload('ana');
    await put(upload);
    const link = (await (await requestDownload('ana', fileId)).json()) as SignedRequest;
    expect((await fetch(link.url.split('?')[0] ?? '')).status).toBe(403);
  });

  it('refuses a link that has expired', async () => {
    const { fileId, upload } = await requestUpload('ana');
    await put(upload);
    const store = new S3FileStore(client, LOCAL_BUCKET, 1);
    const { url } = await store.signDownload({ id: fileId, ownerId: 'ana', name: 'a.txt' });
    expect((await fetch(url)).status).toBe(200);
    await sleep(2_500);
    expect((await fetch(url)).status).toBe(403);
  });
});

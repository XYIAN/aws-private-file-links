import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { FileLinksStack } from '../../infra/file-links-stack.ts';

const event = {
  routeKey: 'POST /files',
  body: JSON.stringify({ name: 'a.txt', contentType: 'text/plain', sizeInBytes: 1 }),
  requestContext: { authorizer: { jwt: { claims: { sub: 'ana' } } } },
};

let directory: string;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'file-links-'));
});

afterAll(() => {
  rmSync(directory, { recursive: true });
});

/** Uses a separate process outside this project, so nothing in node_modules can be found. */
function invokeBundle(path: string): string {
  const script = `
    const { handler } = await import(${JSON.stringify(pathToFileURL(path).href)});
    console.log(JSON.stringify(await handler(${JSON.stringify(event)})));
  `;
  return execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
    cwd: directory,
    encoding: 'utf8',
    env: {
      AWS_REGION: 'eu-west-1',
      AWS_ACCESS_KEY_ID: 'test',
      AWS_SECRET_ACCESS_KEY: 'test',
      BUCKET_NAME: 'private-files',
    },
  });
}

it('builds a function that contains everything it needs', () => {
  const app = new App({ outdir: directory });
  const stack = new FileLinksStack(app, 'FileLinks', {
    tokenIssuer: 'https://login.example.com/',
    tokenAudience: 'file-links',
  });
  const [lambda] = Object.values(Template.fromStack(stack).findResources('AWS::Lambda::Function'));
  const { S3Key } = (lambda as { Properties: { Code: { S3Key: string } } }).Properties.Code;
  const bundle = join(directory, `asset.${S3Key.replace('.zip', '')}`, 'index.mjs');

  expect(JSON.parse(invokeBundle(bundle))).toMatchObject({ statusCode: 201 });
}, 60_000);

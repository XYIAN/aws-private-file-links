# AWS Private File Links

[![CI](https://github.com/XYIAN/aws-private-file-links/actions/workflows/ci.yml/badge.svg)](https://github.com/XYIAN/aws-private-file-links/actions/workflows/ci.yml)

A small TypeScript service that hands out five-minute links to private files in S3. It checks who is
asking, then signs a link with the AWS SDK v3. The file goes straight between the client and S3.

It is an example project. **It has been tested on a local S3 stand-in and has never been deployed to
AWS.** You need no AWS account to build it, test it or run it.

## What it does

| Request                                                    | Answer                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| `POST /files` with `name`, `contentType` and `sizeInBytes` | 201 with a file id and an upload link                       |
| `GET /files/{id}/link`                                     | 200 with a download link if you own the file, otherwise 404 |

An upload link works for one file with the size, type and owner that were signed. S3 refuses anything
else.

## Test it

You need Node 24 or newer.

```bash
npm ci
npm test
```

The tests that move real files also need Docker:

```bash
docker compose up --detach --wait
npm run test:integration
```

| Command                                                                     | Does                                                             |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `npm run check`                                                             | Formatting, lint, types and unit tests. Fails under 95% coverage |
| `npm run test:integration`                                                  | Uploads and downloads through the S3 stand-in                    |
| `TOKEN_ISSUER=https://login.example.com/ TOKEN_AUDIENCE=demo npm run synth` | Writes the CloudFormation template to `cdk.out`                  |

## Run it on your machine

Start the S3 stand-in and the service:

```bash
docker compose up --detach --wait
npm run start:local
```

There is no sign-in on your machine: the `x-user-id` header says who you are. In another terminal,
ask for an upload link for a five-byte file:

```bash
curl -s localhost:3000/files -H 'x-user-id: ana' \
  -d '{"name":"hello.txt","contentType":"text/plain","sizeInBytes":5}'
```

The answer looks like this, shortened:

```json
{
  "fileId": "0b9c1c1e-7a43-4c55-9d5c-1f2f0a3d8f10",
  "upload": {
    "method": "PUT",
    "url": "http://localhost:7070/private-files/files/0b9c…&X-Amz-Signature=…",
    "headers": {
      "content-type": "text/plain",
      "if-none-match": "*",
      "x-amz-meta-owner-id": "ana",
      "x-amz-meta-file-name": "hello.txt"
    },
    "expiresInSeconds": 300
  }
}
```

Send the file with exactly those headers, then ask for a download link:

```bash
curl -X PUT '<upload url>' --data-binary 'hello' \
  -H 'content-type: text/plain' -H 'if-none-match: *' \
  -H 'x-amz-meta-owner-id: ana' -H 'x-amz-meta-file-name: hello.txt'

curl -s localhost:3000/files/<fileId>/link -H 'x-user-id: ana'
```

Ask again as `x-user-id: ben` and the answer is 404.

## Why it is built this way

- **Links, not a proxy.** The service never handles file contents.
  [Decision 1](docs/adr/0001-pre-signed-links-instead-of-a-proxy.md)
- **The owner is stored with the file.** There is no database to keep in step.
  [Decision 2](docs/adr/0002-owner-stored-with-the-file.md)
- **Tests use the real SDK.** Only the network is replaced.
  [Decision 3](docs/adr/0003-tests-without-an-aws-account.md)
- **Few permissions.** The function can read and write under `files/`, list the bucket
  ([why](docs/adr/0002-owner-stored-with-the-file.md)) and write its own log. A test fails if its
  role gets more.

[docs/architecture.md](docs/architecture.md) has a diagram and the job of each file.

## What is left out

- **A deployment.** The CDK stack is synthesised and checked, not deployed. It expects a token issuer
  that you already have, with the scopes `files:read` and `files:write`.
- **Uploads from a web page.** The bucket has no CORS rules, so browsers cannot send files to it yet.
- **Virus scanning.** Contents are not checked. The type is what the uploader says it is.
- **Listing, sharing and deleting files.**
- **Withdrawing a link.** It works until it expires, for anyone who has it.
- **Rate limits and alarms.** Add both before real use.

TypeScript stays on version 6 until typescript-eslint supports 7.

## Licence

[MIT](LICENSE)

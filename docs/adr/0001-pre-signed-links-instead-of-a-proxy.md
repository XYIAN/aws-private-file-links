# 1. Pre-signed links instead of passing files through the service

Date: 2026-12-23. Status: accepted.

## Context

Files are private and each belongs to one user. A user needs to upload and download them without AWS
credentials. The service could receive and forward the bytes, or it could check who is asking and
hand out a link that S3 accepts for a short time.

## Decision

The service signs links and never touches file contents. A link lasts five minutes.

An upload link is narrow. These values are part of the signature, so S3 refuses the upload when one
of them is different:

| Signed value          | Effect                                                          |
| --------------------- | --------------------------------------------------------------- |
| Key                   | The link works for one new file only                            |
| `content-length`      | The file has exactly the size that was announced, at most 25 MB |
| `content-type`        | The type cannot be changed later                                |
| `if-none-match: *`    | The file cannot be replaced, even with the same link            |
| `x-amz-meta-owner-id` | The uploader cannot give the file to somebody else              |

A download link always makes the browser save the file, so an uploaded HTML page never opens on the
S3 address.

## Consequences

- The function stays small and cheap, whatever the size of the files.
- **Anyone who has a link can use it until it expires.** It cannot be withdrawn one by one. Five
  minutes is the limit on that risk, and answers are sent with `cache-control: no-store`.
- A link can stop working earlier than five minutes, because it also ends when the temporary
  credentials of the function end.
- The client has to send the headers it is given, unchanged.
- The SDK adds a checksum of the body to uploads by default. At signing time the body is empty, so
  that checksum would be wrong for every real file. `src/files/s3-client.ts` turns it off for
  requests that do not need one, and a test guards it.

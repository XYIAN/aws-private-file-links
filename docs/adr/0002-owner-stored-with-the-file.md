# 2. The owner is stored with the file, not in a database

Date: 2026-12-23. Status: accepted.

## Context

Before signing a download, the service must know who owns the file. A table in DynamoDB could hold
that. So could the object itself, as S3 metadata.

## Decision

Store the owner and the original file name as object metadata, written by the signed upload. To
answer a download request, read them with a `HeadObject` call and ask the access policy.

The policy is a plain function, `(userId, file) => boolean`, passed to `FileLinks`. The default is
`ownerOnly`.

A file that belongs to somebody else and a file that does not exist get the same 404, so ids cannot
be probed.

## Consequences

- There is one place for the truth. A file cannot exist without an owner record, or the reverse.
- There is nothing to clean up when an upload link is never used.
- S3 answers 403 for a missing object unless the caller may list the bucket. The function therefore
  has `s3:ListBucket`, although it never lists. Otherwise a missing file and a missing permission
  would look the same.
- Listing the files of one user, or sharing a file with others, needs a real index. That is the
  point where a table becomes the better choice.

# 3. Three levels of tests, none of which needs AWS

Date: 2026-12-23. Status: accepted.

## Context

The project must be buildable and testable by anyone, with no AWS account. Mocking the AWS SDK
itself would mostly test the mock: signing, error parsing and header handling happen inside the SDK.

## Decision

1. **Unit tests** run the real SDK with a fake HTTP layer. Signing is pure computation, so the links
   are real; only their credentials are made up.
2. **Infrastructure tests** synthesise the CDK stack and check the template: public access, exact
   permissions, and a token check on every route. One test starts the bundled function in an empty
   folder, because a bundle can build and still fail to load.
3. **Integration tests** send real uploads and downloads to
   [Versity S3 Gateway](https://github.com/versity/versitygw) in Docker. It checks signatures, so it
   can show that a changed size, type or owner is refused.

## Consequences

- CI needs no secrets.
- The gateway is not S3. Permissions, the token check in API Gateway and temporary credentials are
  only described in the template. They have not been exercised on AWS.
- MinIO and LocalStack are the better-known stand-ins. Both of their public repositories are
  archived, so they were not chosen.

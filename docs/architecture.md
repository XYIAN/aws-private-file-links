# Architecture

The service decides who may have a link. The file itself goes straight between the client and S3.

```mermaid
sequenceDiagram
    actor Client
    participant Gateway as API Gateway
    participant Service as Lambda
    participant S3

    Client->>Gateway: POST /files (name, type, size)
    Gateway->>Gateway: check token
    Gateway->>Service: user id and details
    Service-->>Client: file id and upload link
    Client->>S3: PUT file with the given headers

    Client->>Gateway: GET /files/{id}/link
    Gateway->>Gateway: check token
    Gateway->>Service: user id and file id
    Service->>S3: HEAD file
    S3-->>Service: owner and name
    alt the caller owns the file
        Service-->>Client: download link
        Client->>S3: GET file
    else missing, or somebody else's
        Service-->>Client: 404
    end
```

| File                         | Job                                                            |
| ---------------------------- | -------------------------------------------------------------- |
| `src/lambda.ts`              | Entry point: reads the bucket name and starts the service      |
| `src/service.ts`             | Connects the parts and sets how long links last                |
| `src/http/`                  | API Gateway events in, JSON out. Input rules and error answers |
| `src/files/file-links.ts`    | The use cases: create an upload, create a download             |
| `src/files/access-policy.ts` | Who may download a file                                        |
| `src/files/file-store.ts`    | What the use cases need from storage, as an interface          |
| `src/files/s3-file-store.ts` | That interface on S3. The only file that signs links           |
| `infra/`                     | The CDK stack: bucket, function, API, permissions              |
| `local/`                     | A small server that replaces API Gateway on your machine       |

`src/files/file-links.ts` imports nothing from AWS, so the access rules can be read and tested
without knowing S3.

import { createService } from '../src/service.ts';
import { startLocalApi } from './local-api.ts';
import { createLocalS3Client, ensureLocalBucket, LOCAL_BUCKET } from './local-s3.ts';

const PORT = 3000;

const client = createLocalS3Client();
await ensureLocalBucket(client);
await startLocalApi(createService(client, LOCAL_BUCKET), PORT);
console.log(`Private file links is listening on http://localhost:${PORT}`);

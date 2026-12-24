import { createS3Client } from './files/s3-client.ts';
import { createService } from './service.ts';

const bucket = process.env.BUCKET_NAME;
if (!bucket) throw new Error('BUCKET_NAME is not set.');

export const handler = createService(createS3Client(), bucket);

import { S3Client, type S3ClientConfig } from '@aws-sdk/client-s3';

export function createS3Client(config: S3ClientConfig = {}): S3Client {
  return new S3Client({
    ...config,
    // By default the SDK would sign the checksum of an empty body, and S3 would refuse the upload.
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
}

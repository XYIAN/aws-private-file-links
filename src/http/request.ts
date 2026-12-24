import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { z } from 'zod';
import type { FileDetails } from '../files/stored-file.ts';
import { HttpProblem } from './problem.ts';

const MAX_SIZE_IN_BYTES = 25 * 1024 * 1024;

// The encoded name and user id share the 2 KB that S3 allows for metadata.
const MAX_NAME_LENGTH = 120;
const USER_ID = /^[\x20-\x7e]{1,255}$/;

const MAX_CONTENT_TYPE_LENGTH = 127;

const fileDetailsSchema = z.strictObject({
  name: z
    .string()
    .min(1)
    .max(MAX_NAME_LENGTH)
    .refine((name) => name.isWellFormed() && !/[\p{Cc}/\\]/u.test(name), {
      error: 'Must not contain slashes, control characters or broken characters.',
    }),
  contentType: z
    .string()
    .max(MAX_CONTENT_TYPE_LENGTH)
    .regex(/^[\w.+-]+\/[\w.+-]+$/, 'Must look like type/subtype.'),
  sizeInBytes: z.int().min(1).max(MAX_SIZE_IN_BYTES),
});

export function readUserId(event: APIGatewayProxyEventV2WithJWTAuthorizer): string {
  const { sub } = event.requestContext.authorizer.jwt.claims;
  if (typeof sub !== 'string' || !USER_ID.test(sub)) {
    throw new HttpProblem(401, 'The token does not name a valid user.');
  }
  return sub;
}

export function readFileId(event: APIGatewayProxyEventV2WithJWTAuthorizer): string {
  const id = event.pathParameters?.id ?? '';
  if (!z.uuid().safeParse(id).success)
    throw new HttpProblem(404, `There is no file with id ${id}.`);
  return id;
}

export function readFileDetails(event: APIGatewayProxyEventV2WithJWTAuthorizer): FileDetails {
  const { success, data, error } = fileDetailsSchema.safeParse(parseJsonBody(event));
  if (success) return data;
  const errors = error.issues.map(({ path, message }) => ({ path: path.join('.'), message }));
  throw new HttpProblem(400, 'The request is not valid.', errors);
}

function parseJsonBody({
  body = '',
  isBase64Encoded,
}: APIGatewayProxyEventV2WithJWTAuthorizer): unknown {
  try {
    return JSON.parse(isBase64Encoded ? Buffer.from(body, 'base64').toString() : body);
  } catch {
    throw new HttpProblem(400, 'The request body is not valid JSON.');
  }
}

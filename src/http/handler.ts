import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { type FileLinks, FileNotFoundError } from '../files/file-links.ts';
import { HttpProblem } from './problem.ts';
import { readFileDetails, readFileId, readUserId } from './request.ts';

export type FileLinkService = Pick<FileLinks, 'createUpload' | 'createDownload'>;

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export type Handler = (event: APIGatewayProxyEventV2WithJWTAuthorizer) => Promise<HttpResponse>;

export function createHandler(links: FileLinkService, logError: (error: unknown) => void): Handler {
  return async (event) => {
    try {
      return await route(links, event);
    } catch (error) {
      const problem = toProblem(error);
      if (problem.status >= 500) logError(error);
      return createResponse(problem.status, problem, 'application/problem+json');
    }
  };
}

async function route(
  links: FileLinkService,
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<HttpResponse> {
  switch (event.routeKey) {
    case 'POST /files':
      return createResponse(
        201,
        await links.createUpload(readUserId(event), readFileDetails(event)),
      );
    case 'GET /files/{id}/link':
      return createResponse(200, await links.createDownload(readUserId(event), readFileId(event)));
    default:
      throw new HttpProblem(404, `There is nothing at ${event.routeKey}.`);
  }
}

function toProblem(error: unknown): HttpProblem {
  if (error instanceof HttpProblem) return error;
  if (error instanceof FileNotFoundError) return new HttpProblem(404, error.message);
  return new HttpProblem(500, 'Something went wrong on the server.');
}

/** Links are secrets while they last, so no answer may be cached. */
function createResponse(
  statusCode: number,
  body: object,
  contentType = 'application/json',
): HttpResponse {
  return {
    statusCode,
    headers: { 'content-type': contentType, 'cache-control': 'no-store' },
    body: JSON.stringify(body),
  };
}

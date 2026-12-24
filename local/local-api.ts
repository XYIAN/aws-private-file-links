import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { text } from 'node:stream/consumers';
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import type { Handler } from '../src/http/handler.ts';

/**
 * Stands in for API Gateway. It trusts the x-user-id header instead of checking a token, so it only
 * listens on this machine.
 */
export async function startLocalApi(handler: Handler, port: number): Promise<Server> {
  const server = createServer((request, response) => {
    void toEvent(request)
      .then(handler)
      .then(({ statusCode, headers, body }) => response.writeHead(statusCode, headers).end(body));
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

async function toEvent(request: IncomingMessage): Promise<APIGatewayProxyEventV2WithJWTAuthorizer> {
  const { method = '', url = '' } = request;
  const id = /^\/files\/([^/]+)\/link$/.exec(url)?.[1];
  const event = {
    routeKey: `${method} ${id === undefined ? url : '/files/{id}/link'}`,
    pathParameters: { id },
    body: await text(request),
    isBase64Encoded: false,
    requestContext: { authorizer: { jwt: { claims: { sub: request.headers['x-user-id'] } } } },
  };
  return event as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { handleApiRequest } from './router';

async function apiCatchAll(request: HttpRequest, _context: InvocationContext): Promise<HttpResponseInit> {
  const headers: Record<string, string | undefined> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  const query: Record<string, string> = {};
  request.query.forEach((value, key) => {
    query[key] = value;
  });

  let body: Record<string, unknown> | null = null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    try {
      const text = await request.text();
      if (text) {
        body = JSON.parse(text) as Record<string, unknown>;
      }
    } catch {
      return {
        status: 400,
        jsonBody: { error: 'Cuerpo JSON malformado.' },
      };
    }
  }

  const routeParam = request.params.route || '';
  const path = `/${routeParam}`;

  const result = await handleApiRequest({
    method: request.method,
    path,
    query,
    headers,
    body,
  });

  return {
    status: result.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
    jsonBody: result.body,
  };
}

app.http('api', {
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  authLevel: 'anonymous',
  route: '{*route}',
  handler: apiCatchAll,
});

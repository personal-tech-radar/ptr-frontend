import { request, type Server } from 'node:http';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

process.env['PTR_BACKEND_API_KEY'] = 'server-only-test-key';

const backendRequests: { url: string; headers: HeadersInit | undefined }[] = [];
const originalFetch = globalThis.fetch;
let app: typeof import('./server').app;
let server: Server;

beforeAll(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      backendRequests.push({ url, headers: init?.headers });
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }),
  );
  ({ app } = await import('./server'));
  server = app.listen(0);
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  if (!server) return;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

function get(path: string): Promise<{ status: number; body: string }> {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start');
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: address.port, path }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('public API proxy routing', () => {
  it.each([
    [
      '/api/public/technology-interests?kind=technology',
      'http://127.0.0.1:3300/public/technology-interests?kind=technology',
    ],
    ['/api/public/feed?page=2', 'http://127.0.0.1:3300/public/feed?page=2'],
    ['/api/public/feed/statistics', 'http://127.0.0.1:3300/public/feed/statistics'],
  ])('maps %s to the API-key public route', async (path, target) => {
    backendRequests.length = 0;
    const response = await get(path);

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ ok: true });
    expect(backendRequests).toHaveLength(1);
    expect(backendRequests[0].url).toBe(target);
    expect(new Headers(backendRequests[0].headers).get('x-api-key')).toBe('server-only-test-key');
  });
});

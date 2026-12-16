import { request, type Server } from 'node:http';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sitemapResponse } from './seo/sitemap';

process.env['PTR_BACKEND_API_KEY'] = 'server-only-test-key';

const backendRequests: { url: string; headers: HeadersInit | undefined }[] = [];
const originalFetch = globalThis.fetch;
let fetchResponse = () =>
  Promise.resolve(
    new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
let app: typeof import('./server').app;
let server: Server;

beforeAll(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      backendRequests.push({ url, headers: init?.headers });
      return fetchResponse();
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

function get(path: string): Promise<{
  status: number;
  body: string;
  headers: Record<string, string | string[] | undefined>;
}> {
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not start');
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: address.port, path }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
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

describe('bounded sitemap routing', () => {
  const articleId = '11111111-1111-4111-8111-111111111111';
  const page = (data: unknown[], total: number, pageNumber: number, limit: number) =>
    new Response(
      JSON.stringify({
        data,
        meta: { total, totalPages: Math.ceil(total / limit), page: pageNumber, limit },
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );

  it.each([
    [56, 1],
    [101, 2],
  ])('computes %s articles into %s bounded children', async (total, children) => {
    backendRequests.length = 0;
    const responses = [page([{ id: articleId }], total, 1, 1), page([], 0, 1, 1)];
    fetchResponse = () => Promise.resolve(responses.shift()!);

    const result = await sitemapResponse('http://backend.test', 'secret', '/sitemap.xml');

    expect(result.status).toBe(200);
    expect(backendRequests).toHaveLength(2);
    expect((result.body.match(/sitemap-articles-/g) ?? []).length).toBe(children);
    expect(backendRequests.map(({ url }) => url)).toEqual([
      'http://backend.test/articles?page=1&limit=1',
      'http://backend.test/info-pages?page=1&limit=1',
    ]);
    expect(new Headers(backendRequests[0].headers).get('x-api-key')).toBe('secret');
  });

  it('fetches one bounded content page and emits public URLs with backend lastmod', async () => {
    backendRequests.length = 0;
    fetchResponse = () =>
      Promise.resolve(page([{ id: articleId, updatedAt: '2026-12-15T12:00:00.000Z' }], 1, 1, 100));

    const result = await sitemapResponse(
      'http://backend.test',
      'secret',
      '/sitemap-articles-1.xml',
    );

    expect(result.status).toBe(200);
    expect(backendRequests).toHaveLength(1);
    expect(backendRequests[0].url).toBe('http://backend.test/articles?page=1&limit=100');
    expect(result.body).toContain(`<loc>https://personalradar.dev/signals/${articleId}</loc>`);
    expect(result.body).not.toContain('<lastmod>');
  });

  it('does not fetch the static child and rejects malformed or out-of-bound children safely', async () => {
    backendRequests.length = 0;
    const staticResult = await sitemapResponse(
      'http://backend.test',
      'secret',
      '/sitemap-static.xml',
    );
    const invalidResult = await sitemapResponse(
      'http://backend.test',
      'secret',
      '/sitemap-articles-101.xml',
    );
    fetchResponse = () => Promise.resolve(new Response('{"data":{}}', { status: 200 }));
    const malformedResult = await sitemapResponse(
      'http://backend.test',
      'secret',
      '/sitemap-info-1.xml',
    );

    expect(staticResult.status).toBe(200);
    expect(staticResult.body).toContain('<loc>https://personalradar.dev/</loc>');
    expect(invalidResult.status).toBe(404);
    expect(malformedResult.status).toBe(503);
    expect(backendRequests).toHaveLength(1);
  });

  it('returns 503 instead of silently truncating unsupported child totals', async () => {
    backendRequests.length = 0;
    const responses = [page([{ id: articleId }], 10001, 1, 1), page([], 0, 1, 1)];
    fetchResponse = () => Promise.resolve(responses.shift()!);

    const result = await sitemapResponse('http://backend.test', 'secret', '/sitemap.xml');

    expect(result.status).toBe(503);
    expect(result.body).toContain('temporarily unavailable');
  });

  it('rejects injected IDs and returns 404 for an empty or nonexistent child', async () => {
    backendRequests.length = 0;
    fetchResponse = () => Promise.resolve(page([{ id: '../admin' }], 1, 1, 100));
    const malformed = await sitemapResponse(
      'http://backend.test',
      'secret',
      '/sitemap-articles-1.xml',
    );
    fetchResponse = () => Promise.resolve(page([], 0, 1, 100));
    const empty = await sitemapResponse('http://backend.test', 'secret', '/sitemap-articles-1.xml');

    expect(malformed.status).toBe(503);
    expect(empty.status).toBe(404);
  });
});

describe('crawler response caching', () => {
  it('marks robots and static sitemap responses as uncached', async () => {
    const robots = await get('/robots.txt');
    const sitemap = await get('/sitemap-static.xml');

    expect(robots.status).toBe(200);
    expect(robots.headers['cache-control']).toBe('no-store');
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers['cache-control']).toBe('no-store');
  });
});

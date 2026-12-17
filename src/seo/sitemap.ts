export const SITE_URL = 'https://personalradar.dev';
export const MAX_URLS_PER_SITEMAP = 100;
export const MAX_SITEMAP_CHILDREN = 100;
export const MAX_XML_BYTES = 1_000_000;

type SitemapKind = 'articles' | 'info';

interface PageMeta {
  total: number;
  totalPages: number;
  page: number;
  limit: number;
}

interface ArticleItem {
  id: string;
}

interface InfoItem {
  id: string;
  updatedAt: string;
}

interface PageResponse<T> {
  data: T[];
  meta: PageMeta;
}

class SitemapUpstreamError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidMeta(
  value: unknown,
  expectedPage: number,
  expectedLimit: number,
): value is PageMeta {
  if (!isRecord(value)) return false;
  const total = value['total'];
  const totalPages = value['totalPages'];
  return (
    typeof total === 'number' &&
    typeof totalPages === 'number' &&
    Number.isSafeInteger(total) &&
    Number.isSafeInteger(totalPages) &&
    value['page'] === expectedPage &&
    value['limit'] === expectedLimit &&
    total >= 0 &&
    totalPages === Math.ceil(total / expectedLimit)
  );
}

function isPageResponse<T>(
  value: unknown,
  item: (candidate: unknown) => candidate is T,
  page: number,
  limit: number,
): value is PageResponse<T> {
  if (!isRecord(value) || !Array.isArray(value['data'])) return false;
  if (!isValidMeta(value['meta'], page, limit) || value['data'].length > limit) return false;
  const meta = value['meta'];
  const hasExpectedRows =
    meta.total === 0
      ? value['data'].length === 0
      : page > meta.totalPages
        ? value['data'].length === 0
        : value['data'].length > 0;
  return hasExpectedRows && value['data'].every(item);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isArticle(value: unknown): value is ArticleItem {
  return isRecord(value) && typeof value['id'] === 'string' && UUID_PATTERN.test(value['id']);
}

function isInfoPage(value: unknown): value is InfoItem {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    UUID_PATTERN.test(value['id']) &&
    typeof value['updatedAt'] === 'string' &&
    lastModified(value['updatedAt']) !== null
  );
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (character) => {
    const entities: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      "'": '&apos;',
      '"': '&quot;',
    };
    return entities[character];
  });
}

function lastModified(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function sitemapUrl(path: string): string {
  return `${SITE_URL}${path}`;
}

function xmlDocument(body: string): string {
  const result = `<?xml version="1.0" encoding="UTF-8"?>${body}`;
  if (Buffer.byteLength(result, 'utf8') > MAX_XML_BYTES)
    throw new SitemapUpstreamError('Sitemap exceeds size limit');
  return result;
}

function urlSet(urls: { loc: string; lastmod?: string | null }[]): string {
  if (urls.length > MAX_URLS_PER_SITEMAP)
    throw new SitemapUpstreamError('Sitemap exceeds URL limit');
  return xmlDocument(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls
        .map(
          ({ loc, lastmod }) =>
            `<url><loc>${escapeXml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`,
        )
        .join('') +
      '</urlset>',
  );
}

function sitemapIndex(paths: string[]): string {
  return xmlDocument(
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      paths.map((path) => `<sitemap><loc>${escapeXml(sitemapUrl(path))}</loc></sitemap>`).join('') +
      '</sitemapindex>',
  );
}

async function getJson<T>(backendUrl: string, apiKey: string, path: string): Promise<T> {
  try {
    const response = await fetch(`${backendUrl}/${path}`, {
      headers: { accept: 'application/json', 'x-api-key': apiKey },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok)
      throw new SitemapUpstreamError(`Sitemap upstream returned ${response.status}`);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof SitemapUpstreamError) throw error;
    throw new SitemapUpstreamError('Sitemap upstream request failed');
  }
}

function childPaths(kind: SitemapKind, totalPages: number): string[] {
  if (!Number.isSafeInteger(totalPages) || totalPages < 0 || totalPages > MAX_SITEMAP_CHILDREN) {
    throw new SitemapUpstreamError('Sitemap exceeds child limit');
  }
  return Array.from({ length: totalPages }, (_, index) => `/sitemap-${kind}-${index + 1}.xml`);
}

function uniqueIds<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export async function sitemapResponse(
  backendUrl: string,
  apiKey: string | undefined,
  path: string,
): Promise<{ status: number; body: string }> {
  if (path === '/sitemap-static.xml') {
    return { status: 200, body: urlSet([{ loc: sitemapUrl('/') }]) };
  }
  if (path !== '/sitemap.xml' && !/^\/sitemap-(articles|info)-\d+\.xml$/.test(path)) {
    return { status: 404, body: 'Not found' };
  }
  if (!apiKey) return { status: 503, body: 'Sitemap upstream is not configured.' };
  try {
    if (path === '/sitemap.xml') {
      const [articles, info] = await Promise.all([
        getJson<unknown>(backendUrl, apiKey, 'articles?page=1&limit=1'),
        getJson<unknown>(backendUrl, apiKey, 'info-pages?page=1&limit=1'),
      ]);
      if (!isPageResponse(articles, isArticle, 1, 1) || !isPageResponse(info, isInfoPage, 1, 1)) {
        throw new SitemapUpstreamError('Sitemap upstream returned an invalid page');
      }
      return {
        status: 200,
        body: sitemapIndex([
          '/sitemap-static.xml',
          ...childPaths('articles', Math.ceil(articles.meta.total / MAX_URLS_PER_SITEMAP)),
          ...childPaths('info', Math.ceil(info.meta.total / MAX_URLS_PER_SITEMAP)),
        ]),
      };
    }

    const match = /^\/sitemap-(articles|info)-(\d+)\.xml$/.exec(path);
    if (!match) return { status: 404, body: 'Not found' };
    const kind = match[1] as SitemapKind;
    const page = Number(match[2]);
    if (!Number.isSafeInteger(page) || page < 1 || page > MAX_SITEMAP_CHILDREN) {
      return { status: 404, body: 'Not found' };
    }
    const response = await getJson<unknown>(
      backendUrl,
      apiKey,
      `${kind === 'articles' ? 'articles' : 'info-pages'}?page=${page}&limit=${MAX_URLS_PER_SITEMAP}`,
    );
    if (kind === 'articles') {
      if (!isPageResponse(response, isArticle, page, MAX_URLS_PER_SITEMAP))
        throw new SitemapUpstreamError('Sitemap upstream returned an invalid page');
      if (page > response.meta.totalPages) return { status: 404, body: 'Not found' };
      return {
        status: 200,
        // Article updatedAt is not a trustworthy content timestamp: public and personal
        // click counters are updated on the Article row and may advance UpdateDateColumn.
        body: urlSet(
          uniqueIds(response.data).map((item) => ({ loc: sitemapUrl(`/signals/${item.id}`) })),
        ),
      };
    }
    if (!isPageResponse(response, isInfoPage, page, MAX_URLS_PER_SITEMAP))
      throw new SitemapUpstreamError('Sitemap upstream returned an invalid page');
    if (page > response.meta.totalPages) return { status: 404, body: 'Not found' };
    return {
      status: 200,
      body: urlSet(
        uniqueIds(response.data).map((item) => ({
          loc: sitemapUrl(`/info/${item.id}`),
          lastmod: lastModified(item.updatedAt),
        })),
      ),
    };
  } catch {
    return { status: 503, body: 'Sitemap upstream is temporarily unavailable.' };
  }
}

export function handleRobots(): { body: string; headers: Record<string, string> } {
  return {
    body: [
      'User-agent: *',
      'Allow: /',
      'Disallow: /radar',
      'Disallow: /profile',
      'Disallow: /onboarding',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /forgot-password',
      'Disallow: /reset-password',
      'Disallow: /verify-email',
      'Disallow: /auth/',
      `Sitemap: ${sitemapUrl('/sitemap.xml')}`,
      '',
    ].join('\n'),
    headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' },
  };
}

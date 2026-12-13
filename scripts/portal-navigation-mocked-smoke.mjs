import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const browser = await chromium.launch();
const canonicalRadarState = (url) =>
  JSON.stringify(
    Object.fromEntries(
      ['date', 'technology', 'interest', 'saved', 'follow'].map((key) => [
        key,
        new URL(url).searchParams.get(key),
      ]),
    ),
  );

const user = {
  id: 'mock-user',
  email: 'mock@example.test',
  displayName: 'Mock User',
  timezone: 'UTC',
  githubUrl: null,
  emailVerifiedAt: '2026-01-01T00:00:00.000Z',
  onboardingCompletedAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const taxonomy = {
  technologyInterests: [
    { id: 'tech-1', kind: 'technology', name: 'TypeScript', aliases: [] },
    { id: 'tech-2', kind: 'technology', name: 'Angular', aliases: [] },
    { id: 'interest-1', kind: 'interest', name: 'Security', aliases: [] },
    { id: 'interest-2', kind: 'interest', name: 'Reliability', aliases: [] },
  ],
  onboardingCompletedAt: '2026-01-01T00:00:00.000Z',
};
const today = new Date().toISOString().slice(0, 10);
const day = (offset) => {
  const value = new Date(`${today}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};
const article = (id, saved = true, index = 0) => ({
  articleId: id,
  title: `Representative signal ${index + 1}`,
  url: `https://example.test/${id}`,
  sourceName: 'Representative source',
  publishedAt: `${today}T10:00:00.000Z`,
  shortSummary: 'Representative intercepted article summary.',
  saved,
  feedback: null,
  direction: index % 2 ? 'protect' : 'discover',
});
const feed = (savedOnly, dateFrom, dateTo) => {
  const articles = savedOnly
    ? Array.from({ length: 10 }, (_, index) => article(`article-saved-${index + 1}`, true, index))
    : Array.from({ length: 10 }, (_, index) => article(`article-${index + 1}`, index === 0, index));
  return {
    days: [{ date: dateFrom ?? today, articles }].concat(
      dateFrom && dateTo && dateFrom !== dateTo ? [{ date: dateTo, articles }] : [],
    ),
  };
};
const publicSignal = {
  id: 'article-1',
  articleId: 'article-1',
  title: 'Representative signal 1',
  originalUrl: 'https://example.test/article-1',
  publicRedirectUrl: 'https://example.test/article-1',
  source: { name: 'Representative source' },
  publishedAt: `${today}T10:00:00.000Z`,
  summary: 'Representative intercepted article summary.',
  longSummary: 'Representative intercepted article detail.',
  technologies: [{ id: 'tech-1', name: 'TypeScript' }],
  interests: [{ id: 'interest-1', name: 'Security' }],
  saved: true,
  feedback: null,
};

async function installFixtures(page, consoleErrors) {
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.route('**/api/backend/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/auth/login')) {
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ accessToken: 'mock-access', refreshToken: 'mock-refresh', user }),
      });
    }
    if (url.pathname.endsWith('/users/me'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(user) });
    if (url.pathname.endsWith('/users/me/taxonomy'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(taxonomy) });
    if (url.pathname.endsWith('/feed')) {
      const savedOnly = url.searchParams.get('saved') === 'true';
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(
          feed(savedOnly, url.searchParams.get('dateFrom'), url.searchParams.get('dateTo')),
        ),
      });
    }
    if (url.pathname.endsWith('/saved-articles/article-saved'))
      return route.fulfill({ status: 204 });
    if (url.pathname.endsWith('/saved-articles/article-1')) return route.fulfill({ status: 204 });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({}) });
  });
  await page.route('**/api/public/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('/signals/'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(publicSignal) });
    if (url.pathname.endsWith('/info-pages'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    if (url.pathname.endsWith('/feed/statistics'))
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({
          period: 'Last 24h',
          activeSources: 3,
          articlesCollected: 12,
          articlesAnalyzed: 10,
          selectedForRadar: 10,
          candidateSources: 1,
        }),
      });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: [] }) });
  });
}

async function runViewport(viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const consoleErrors = [];
  await installFixtures(page, consoleErrors);
  page.setDefaultTimeout(15_000);
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.locator('app-auth-page').waitFor();
  await page.waitForFunction(() => !!document.querySelector('app-auth-page')?.__ngContext__);
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Password', { exact: true }).fill('mock-password');
  await page.waitForFunction(() => !document.querySelector('button.submit')?.disabled);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL('**/radar**');
  const radar = page.locator('main.radar');
  await radar.waitFor();
  const navigators = page.locator('app-date-navigation');
  if ((await navigators.count()) !== 2) throw new Error('Expected two date navigators');

  await page.waitForFunction(() => new URL(location.href).searchParams.has('date'));
  await page.waitForTimeout(500);
  const defaultQuery = new URL(page.url()).search;
  await page.evaluate(() => {
    document.scrollingElement.scrollTop = 700;
  });
  await page.waitForTimeout(200);
  const defaultDeepLink = radar.locator('a[href^="/signals/"]').nth(5);
  await defaultDeepLink.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const defaultScrollBeforeDeparture = await page.evaluate(() => window.scrollY);
  const defaultDepartureQuery = new URL(page.url()).search;
  if (defaultScrollBeforeDeparture < 600)
    throw new Error(
      `Default Browser Back fixture did not create deep scroll (${defaultScrollBeforeDeparture}, ${page.url()})`,
    );
  await defaultDeepLink.click();
  await page.waitForURL('**/signals/**');
  if ((await page.evaluate(() => window.scrollY)) !== 0)
    throw new Error('Default detail did not start at scroll position 0');
  await page.goBack({ waitUntil: 'networkidle' });
  await radar.waitFor();
  await page.waitForTimeout(250);
  const defaultReturnQuery = new URL(page.url()).search;
  const defaultReturnUrl = new URL(page.url());
  const defaultReturnWithoutScroll = new URL(page.url());
  defaultReturnWithoutScroll.searchParams.delete('scroll');
  const defaultExpectedWithoutScroll = new URL(`${baseUrl}/radar${defaultQuery}`);
  defaultExpectedWithoutScroll.searchParams.delete('scroll');
  if (defaultReturnWithoutScroll.search !== defaultExpectedWithoutScroll.search)
    throw new Error(
      `Default Browser Back did not restore the canonical radar query (departure ${defaultDepartureQuery}, return ${defaultReturnQuery})`,
    );
  if (
    defaultReturnUrl.searchParams.get('scroll') !==
    new URL(defaultDepartureQuery, baseUrl).searchParams.get('scroll')
  )
    throw new Error(
      `Default Browser Back did not restore captured scroll query (${defaultDepartureQuery}, ${defaultReturnQuery})`,
    );
  const defaultScroll = await page.evaluate(() => window.scrollY);
  if (defaultScroll < 600)
    throw new Error(
      `Default Browser Back did not restore deep scroll (${defaultScroll}, ${page.url()}, departure ${defaultDepartureQuery})`,
    );
  const restoredDefault = new URL(page.url());
  if (
    !restoredDefault.searchParams.get('technology') ||
    !restoredDefault.searchParams.get('interest')
  )
    throw new Error('Default Browser Back did not restore taxonomy selections');

  await navigators.first().locator('.days button').nth(0).click();
  await page.evaluate(() => {
    document.scrollingElement.scrollTop = 500;
  });
  await navigators.nth(1).locator('.days button').nth(1).click();
  if ((await page.evaluate(() => window.scrollY)) < 400)
    throw new Error('Bottom day navigation lost scroll');
  await radar.locator('.filter-column p button').first().click();
  await radar.getByRole('button', { name: /Saved only/ }).click();
  await radar.locator('.signal-row').nth(5).waitFor();
  await page.evaluate(() => {
    document.scrollingElement.scrollTop = 700;
  });
  await page.waitForTimeout(100);
  const savedDeepLink = radar.locator('a[href^="/signals/"]').nth(5);
  await savedDeepLink.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const savedScrollBeforeDeparture = await page.evaluate(() => window.scrollY);
  if (savedScrollBeforeDeparture < 600)
    throw new Error(
      `Saved Browser Back fixture did not create deep scroll (${savedScrollBeforeDeparture})`,
    );
  const expectedState = canonicalRadarState(page.url());

  await savedDeepLink.click();
  await page.waitForURL('**/signals/**');
  if ((await page.evaluate(() => window.scrollY)) !== 0)
    throw new Error('Detail did not start at scroll position 0');
  await page.goBack({ waitUntil: 'networkidle' });
  await radar.waitFor();
  await page.waitForTimeout(250);
  const returnedUrl = new URL(page.url());
  const returnedState = canonicalRadarState(page.url());
  if (returnedState !== expectedState)
    throw new Error(
      `Browser Back did not restore canonical URL state (${expectedState} -> ${returnedState}; returned=${returnedUrl.search})`,
    );
  const returnedScroll = await page.evaluate(() => window.scrollY);
  if (Math.abs(returnedScroll - savedScrollBeforeDeparture) > 100)
    throw new Error(
      `Browser Back did not restore saved scroll (${savedScrollBeforeDeparture} -> ${returnedScroll}; returned=${returnedUrl.search})`,
    );

  const row = radar.locator('.signal-row').first();
  const before = await radar.locator('.signal-row').count();
  const unsave = row.locator('.actions button').last();
  if ((await unsave.getAttribute('aria-pressed')) !== 'true')
    throw new Error('Fixture did not expose saved card');
  await unsave.click();
  await page.waitForTimeout(100);
  if ((await radar.locator('.signal-row').count()) !== before - 1)
    throw new Error('Saved-only card remained after successful unsave');

  const links = await page
    .locator('footer a')
    .evaluateAll((items) => items.map((item) => item.getAttribute('href')));
  if (!links.includes('https://github.com/personal-tech-radar'))
    throw new Error('GitHub URL mismatch');
  if (!links.includes('https://www.linkedin.com/in/dmitrii-sidorov-b82a2334/'))
    throw new Error('LinkedIn URL mismatch');
  if (consoleErrors.length) throw new Error(`Console errors: ${consoleErrors.join(' | ')}`);
  await context.close();
}

try {
  await runViewport({ width: 1440, height: 1000 });
  await runViewport({ width: 390, height: 844 });
  console.log('Mocked portal navigation smoke passed (desktop/mobile, no console errors)');
} finally {
  await browser.close();
}

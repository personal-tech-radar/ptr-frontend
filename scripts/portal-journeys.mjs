import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const authEmail = process.env.PTR_AUTH_EMAIL;
const authPassword = process.env.PTR_AUTH_PASSWORD;
if (!authEmail || !authPassword) {
  throw new Error(
    'PTR_AUTH_EMAIL and PTR_AUTH_PASSWORD are required for authenticated portal journeys',
  );
}
const browser = await chromium.launch();

async function assertNoHorizontalOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  if (dimensions.scrollWidth > dimensions.width + 1) {
    throw new Error(
      `${label} has horizontal overflow (${dimensions.scrollWidth} > ${dimensions.width})`,
    );
  }
}

async function assertFlatFeed(page, label) {
  if (await page.locator('.signal-group').count()) {
    throw new Error(`${label} still renders retired stream group wrappers`);
  }
  const bodyText = await page.locator('body').innerText();
  if (/\b(?:streams?|content streams?)\b/i.test(bodyText)) {
    throw new Error(`${label} still exposes a retired stream label`);
  }
}

async function checkPublicPages(viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page
    .getByRole('heading', { name: /personal tech radar/i })
    .first()
    .waitFor();
  await assertNoHorizontalOverflow(page, `home ${viewport.width}px`);
  await assertFlatFeed(page, `home ${viewport.width}px`);

  const infoLinks = await page
    .locator('footer a[href^="/info/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')).filter(Boolean));
  if (!infoLinks.length) throw new Error('Home footer did not expose an active info page link');

  for (const href of [...new Set(infoLinks)]) {
    await page.goto(new URL(href, baseUrl).href, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.locator('article').waitFor();
    await assertNoHorizontalOverflow(page, `info ${href} ${viewport.width}px`);
  }
  await context.close();
}

async function checkAuthenticatedPages(viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email', { exact: true }).fill(authEmail);
  await page.getByLabel('Password', { exact: true }).fill(authPassword);
  const loginResponse = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/auth/login'),
  );
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  const loginResult = await loginResponse;
  if (!loginResult.ok()) throw new Error(`Login returned ${loginResult.status()}`);
  const accessToken = (await loginResult.json()).accessToken;
  await page.waitForURL('**/radar');
  await page
    .locator('main.radar')
    .filter({ has: page.getByRole('button', { name: 'Technology' }) })
    .waitFor();
  await assertNoHorizontalOverflow(page, `radar ${viewport.width}px`);
  await assertFlatFeed(page, `radar ${viewport.width}px`);

  const articleLink = page.locator('a[href^="/signals/"]').first();
  let articleHref = await articleLink.getAttribute('href');
  if (!articleHref) {
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    articleHref = await page.locator('a[href^="/signals/"]').first().getAttribute('href');
  }
  if (!articleHref)
    throw new Error('No article link was available in the authenticated or public feed');
  await page.goto(new URL(articleHref, baseUrl).href, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1 }).waitFor();
  const actions = page.locator('[aria-label="Signal actions"]');
  await actions.waitFor();
  await assertNoHorizontalOverflow(page, `detail ${viewport.width}px`);

  const saveButton = actions.getByRole('button', { name: /save for later|remove from saved/i });
  const wasSaved = (await saveButton.getAttribute('aria-pressed')) === 'true';
  const saveResponse = page.waitForResponse(
    (response) =>
      ['POST', 'DELETE'].includes(response.request().method()) &&
      response.url().includes('/saved-articles/'),
  );
  await saveButton.click();
  const saveResult = await saveResponse;
  if (!saveResult.ok()) throw new Error(`Saved article request returned ${saveResult.status()}`);
  await page.waitForFunction((expected) => {
    const button = [...document.querySelectorAll('button')].find((candidate) =>
      /save for later|remove from saved|saved successfully/i.test(candidate.textContent ?? ''),
    );
    return button?.getAttribute('aria-pressed') === String(expected);
  }, !wasSaved);
  await page.reload({ waitUntil: 'networkidle' });
  await actions.waitFor();
  const articleId = articleHref.split('/').pop();
  const savedAfterReload = await page.evaluate(
    async ({ id, token }) => {
      const response = await fetch('/api/backend/feed?saved=true', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Saved feed returned ${response.status}`);
      const feed = await response.json();
      return (feed.days ?? [])
        .flatMap((day) => day.articles ?? [])
        .some((item) => [item.articleId, item.id].includes(id));
    },
    { id: articleId, token: accessToken },
  );
  if (savedAfterReload !== !wasSaved)
    throw new Error(`Saved state did not persist after reload (API returned ${savedAfterReload})`);

  if (!savedAfterReload) {
    const restoreResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().includes('/saved-articles/'),
    );
    await actions.getByRole('button', { name: /save for later/i }).click();
    const restoreResult = await restoreResponse;
    if (!restoreResult.ok())
      throw new Error(`Saved article restore returned ${restoreResult.status()}`);
    await page.reload({ waitUntil: 'networkidle' });
  }

  const useful = actions.getByRole('button', { name: /useful/i }).first();
  const feedbackResponse = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/feedback'),
  );
  await useful.click();
  const feedbackResult = await feedbackResponse;
  if (!feedbackResult.ok()) throw new Error(`Feedback request returned ${feedbackResult.status()}`);
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('[aria-label="Signal actions"] button')].find(
      (candidate) => /useful/i.test(candidate.textContent ?? ''),
    );
    return button?.getAttribute('aria-pressed') === 'true';
  });
  await page.reload({ waitUntil: 'networkidle' });
  await actions.waitFor();
  await actions
    .getByRole('button', { name: /useful/i })
    .first()
    .waitFor();
  await context.close();
  return true;
}

try {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    await checkPublicPages(viewport);
  }
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    await checkAuthenticatedPages(viewport);
  }
  console.log(
    'Portal journeys passed (public and authenticated desktop/mobile; saved and feedback persistence verified)',
  );
} finally {
  await browser.close();
}

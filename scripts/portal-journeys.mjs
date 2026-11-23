import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const authEmail = process.env.PTR_AUTH_EMAIL;
const authPassword = process.env.PTR_AUTH_PASSWORD;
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
  if (!authEmail || !authPassword) return false;
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email', { exact: true }).fill(authEmail);
  await page.getByLabel('Password', { exact: true }).fill(authPassword);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL('**/radar');
  await page.getByRole('heading', { name: /your radar/i }).waitFor();
  await page.locator('main').waitFor();
  await assertNoHorizontalOverflow(page, `radar ${viewport.width}px`);

  const articleLink = page.locator('a[href^="/signals/"]').first();
  if ((await articleLink.count()) === 0)
    throw new Error('Authenticated radar did not render an article link');
  const articleHref = await articleLink.getAttribute('href');
  await page.goto(new URL(articleHref, baseUrl).href, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1 }).waitFor();
  const actions = page.locator('[aria-label="Signal actions"]');
  await actions.waitFor();
  await assertNoHorizontalOverflow(page, `detail ${viewport.width}px`);

  const saveButton = actions.getByRole('button', { name: /save for later|remove from saved/i });
  const wasSaved = (await saveButton.getAttribute('aria-pressed')) === 'true';
  await saveButton.click();
  await page.waitForFunction((expected) => {
    const button = [...document.querySelectorAll('button')].find((candidate) =>
      /save for later|remove from saved|saved successfully/i.test(candidate.textContent ?? ''),
    );
    return button?.getAttribute('aria-pressed') === String(expected);
  }, !wasSaved);
  await page.reload({ waitUntil: 'networkidle' });
  await actions.waitFor();
  await page
    .getByRole('button', {
      name: !wasSaved ? /remove from saved|saved successfully/i : /save for later/i,
    })
    .waitFor();

  const useful = actions.getByRole('button', { name: /useful/i }).first();
  await useful.click();
  await page
    .getByRole('button', { name: /useful/i })
    .first()
    .waitFor();
  await page.reload({ waitUntil: 'networkidle' });
  await page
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
  const authenticated = [];
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    authenticated.push(await checkAuthenticatedPages(viewport));
  }
  console.log(
    `Portal journeys passed (public desktop/mobile; authenticated ${authenticated.every(Boolean) ? 'desktop/mobile' : 'not run — set PTR_AUTH_EMAIL and PTR_AUTH_PASSWORD'})`,
  );
} finally {
  await browser.close();
}

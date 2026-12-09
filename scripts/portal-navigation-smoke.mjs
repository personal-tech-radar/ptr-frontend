import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const email = process.env.PTR_AUTH_EMAIL;
const password = process.env.PTR_AUTH_PASSWORD;
if (!email || !password) throw new Error('PTR_AUTH_EMAIL and PTR_AUTH_PASSWORD are required');

const browser = await chromium.launch();
try {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(15_000);
    await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
    await page.locator('app-auth-page').waitFor();
    await page.waitForFunction(() => !!document.querySelector('app-auth-page')?.__ngContext__);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await page.waitForURL('**/radar**');
    const radar = page.locator('main.radar');
    await radar.waitFor();

    const navigators = page.locator('app-date-navigation');
    if ((await navigators.count()) !== 2)
      throw new Error('Expected top and bottom date navigators');
    const dayButtons = navigators.first().locator('.days button');
    if ((await dayButtons.count()) < 2) throw new Error('Expected multiple publication days');
    await dayButtons.nth(0).click();
    const firstDayUrl = new URL(page.url());
    if (!firstDayUrl.searchParams.get('date')) throw new Error('Day navigation did not update URL');
    await page.evaluate(() => window.scrollTo(0, 500));
    const bottomDays = navigators.nth(1).locator('.days button');
    await bottomDays.nth(1).click();
    if ((await page.evaluate(() => window.scrollY)) < 400)
      throw new Error('Day navigation did not preserve scroll position');

    const firstFilter = radar.locator('.filter-column button').first();
    await firstFilter.click();
    await radar.getByRole('button', { name: /Saved only/ }).click();
    await page.evaluate(() => window.scrollTo(0, 700));
    const detailLink = radar.locator('a[href^="/signals/"]').first();
    if (!(await detailLink.count())) throw new Error('No signal available for detail navigation');
    await detailLink.click();
    await page.waitForURL('**/signals/**');
    if ((await page.evaluate(() => window.scrollY)) !== 0)
      throw new Error('Detail did not start at top');
    await page.goBack({ waitUntil: 'networkidle' });
    await radar.waitFor();
    await page.waitForTimeout(250);
    const restoredUrl = new URL(page.url());
    if (!restoredUrl.searchParams.get('date') || restoredUrl.searchParams.get('saved') !== '1')
      throw new Error('Browser Back did not restore URL radar state');
    if ((await page.evaluate(() => window.scrollY)) < 600)
      throw new Error('Browser Back did not restore deep scroll');

    const savedButton = radar.locator('.actions button[aria-pressed="true"]').last();
    if (await savedButton.count()) {
      const before = await radar.locator('.signal-row').count();
      const response = page.waitForResponse(
        (candidate) =>
          candidate.request().method() === 'DELETE' && candidate.url().includes('/saved-articles/'),
      );
      await savedButton.click();
      if (!(await response).ok()) throw new Error('Unsave request failed');
      await page.waitForTimeout(100);
      if ((await radar.locator('.signal-row').count()) !== before - 1)
        throw new Error('Unsaved item remained in Saved-only list');
    }

    const footerLinks = await page
      .locator('footer a')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    if (!footerLinks.includes('https://github.com/personal-tech-radar'))
      throw new Error('GitHub footer link is incorrect');
    if (!footerLinks.includes('https://www.linkedin.com/in/dmitrii-sidorov-b82a2334/'))
      throw new Error('LinkedIn footer link is incorrect');
    await page.close();
  }
  console.log('Portal navigation smoke passed (desktop and mobile)');
} finally {
  await browser.close();
}

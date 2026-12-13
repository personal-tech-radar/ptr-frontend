import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const landingResponse = await fetch(baseUrl);
if (!landingResponse.ok) throw new Error(`Public SSR returned ${landingResponse.status}`);
const landingHtml = await landingResponse.text();
if (!landingHtml.includes('<app-root')) throw new Error('Public SSR markup is missing');
const healthResponse = await fetch(`${baseUrl}/api/backend/health`);
if (!healthResponse.ok) throw new Error(`Backend proxy returned ${healthResponse.status}`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page
  .getByRole('button', { name: /Interests/ })
  .first()
  .click();
await page.getByRole('dialog', { name: 'Interests' }).waitFor();
const preview = page.waitForResponse(
  (response) =>
    response.request().method() === 'POST' && response.url().includes('/api/public/feed/preview'),
);
await page.getByRole('option').first().click();
if (!(await preview).ok()) throw new Error('Public preview request failed');
await page.screenshot({ path: 'reports/visual/landing-filter-open.png', fullPage: false });

await page.goto(`${baseUrl}/register`, { waitUntil: 'networkidle' });
await page.getByLabel('Email', { exact: true }).fill('invalid');
await page.getByLabel('Repeat email').fill('different@example.com');
await page.getByLabel('Password', { exact: true }).fill('short');
await page.getByLabel('Repeat password').fill('different');
await page.getByLabel('Repeat password').blur();
for (const text of [
  '! not a valid address',
  '! addresses do not match',
  '! use at least 8 characters',
  '! passwords do not match',
]) {
  await page.getByText(text, { exact: true }).waitFor();
}
await page.screenshot({ path: 'reports/visual/register-validation.png', fullPage: false });
await browser.close();

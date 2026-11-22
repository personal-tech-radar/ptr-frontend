import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const mailboxUrl = (process.env.PTR_MAILBOX_URL ?? 'http://localhost:3400').replace(/\/$/, '');
const email = `registration-smoke-${Date.now()}@example.com`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(15_000);
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
try {
  await page.goto(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Display name').fill('Registration Smoke');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Repeat email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('Test-password-2026');
  await page.getByLabel('Repeat password').fill('Test-password-2026');
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && response.url().endsWith('/auth/register'),
  );
  await page.getByRole('button', { name: 'Create account' }).click();
  const response = await responsePromise;
  if (response.status() !== 201) throw new Error(`Registration returned ${response.status()}`);
  let message;
  for (let attempt = 0; attempt < 20; attempt++) {
    const mailboxResponse = await fetch(
      `${mailboxUrl}/api/messages?to=${encodeURIComponent(email)}`,
    );
    if (!mailboxResponse.ok) throw new Error(`Mailbox returned ${mailboxResponse.status}`);
    message = (await mailboxResponse.json()).data.at(-1);
    if (message) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const linkMatch = message?.html?.match(/href="([^"]*\/auth\/verify-email\?token=[^"]+)"/);
  if (!linkMatch) throw new Error('Verification email did not contain a callback link');
  const verificationUrl = new URL(linkMatch[1].replaceAll('&amp;', '&'));
  if (verificationUrl.origin !== baseUrl || !verificationUrl.searchParams.get('token'))
    throw new Error('Verification callback did not target the portal');
  await page.goto(verificationUrl.href, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/onboarding');
  for (let index = 1; index <= 6; index++) {
    const input = page.getByRole('searchbox');
    await input.fill(`Smoke ${index}`);
    await page.getByRole('button', { name: new RegExp(`add "Smoke ${index}"`) }).click();
  }
  await page.getByRole('button', { name: 'Continue →' }).click();
  for (let index = 1; index <= 6; index++) {
    const input = page.getByRole('searchbox');
    await input.fill(`Stack ${index}`);
    await page.getByRole('button', { name: new RegExp(`add "Stack ${index}"`) }).click();
  }
  await page.getByRole('button', { name: 'Continue →' }).click();
  await page.getByRole('button', { name: 'Build my radar →' }).click();
  await page.waitForURL('**/radar');
  await page.goto(`${baseUrl}/profile`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Your profile' }).waitFor();
  if (await page.getByRole('button', { name: 'Streams' }).count())
    throw new Error('Obsolete Streams UI is still visible');
  if (await page.getByRole('button', { name: 'Digest' }).count())
    throw new Error('Obsolete Digest UI is still visible');
  await page.getByRole('button', { name: /Technologies/ }).click();
  await page.getByText('Stack 6').waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Technologies/ }).click();
  await page.getByText('Stack 6').waitFor();
  await page.screenshot({
    path: 'reports/visual/profile-discover-protect-live.png',
    fullPage: true,
  });
  console.log(`Registration UI passed (${response.status()})`);
} catch (error) {
  console.error(`URL: ${page.url()}`);
  console.error(`Browser errors: ${errors.join(' | ') || 'none'}`);
  console.error((await page.locator('body').innerText()).slice(0, 1200));
  throw error;
} finally {
  await browser.close();
}

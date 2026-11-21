import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const mailboxUrl = (process.env.PTR_MAILBOX_URL ?? 'http://localhost:3400').replace(/\/$/, '');
const email = `registration-smoke-${Date.now()}@example.com`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(15_000);
const errors = [];
const failedResponses = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});
page.on('response', (response) => {
  if (response.status() >= 400) {
    const url = new URL(response.url());
    url.searchParams.delete('token');
    failedResponses.push(`${response.status()} ${response.request().method()} ${url.href}`);
  }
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
  await page.getByText('Account created').waitFor();
  if (response.status() !== 201) throw new Error(`Registration returned ${response.status()}`);
  let message;
  for (let attempt = 0; attempt < 20; attempt++) {
    const mailboxResponse = await fetch(
      `${mailboxUrl}/api/messages?to=${encodeURIComponent(email)}`,
    );
    if (!mailboxResponse.ok) throw new Error(`Mailbox returned ${mailboxResponse.status}`);
    const mailbox = await mailboxResponse.json();
    message = mailbox.data.at(-1);
    if (message) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const linkMatch = message?.html?.match(/href="([^"]*\/auth\/verify-email\?token=[^"]+)"/);
  if (!linkMatch) throw new Error('Verification email did not contain a callback link');
  const verificationUrl = new URL(linkMatch[1].replaceAll('&amp;', '&'));
  if (verificationUrl.origin !== baseUrl || !verificationUrl.searchParams.get('token')) {
    throw new Error('Verification email callback did not target the portal');
  }
  await page.goto(verificationUrl.href, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForURL('**/onboarding');
  await page.goto(`${baseUrl}/profile`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Your profile' }).waitFor();
  await page.getByRole('button', { name: /Streams/ }).click();
  await page.getByRole('listbox', { name: 'Content streams' }).waitFor();
  await page.screenshot({ path: 'reports/visual/profile-streams-live.png', fullPage: true });
  await page.getByRole('button', { name: /Digest/ }).click();
  await page.getByText('Pick one or both — you can change the rhythm at any time.').waitFor();
  await page.getByRole('button', { name: /Security/ }).click();
  await page.getByLabel('Repeat new password').waitFor();
  await page.getByRole('button', { name: /Danger Zone/ }).click();
  await page.getByRole('button', { name: 'Delete account' }).waitFor();
  await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/profile');
  await page.goto(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/profile');
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/radar');
  await page.screenshot({ path: 'reports/visual/radar-signed-in-live.png', fullPage: true });
  await page.goto(`${baseUrl}/not-a-real-route`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/radar');
  console.log(`Registration UI passed (${response.status()})`);
} catch (error) {
  const errorUrl = new URL(page.url());
  errorUrl.searchParams.delete('token');
  console.error(`URL: ${errorUrl.href}`);
  console.error(`Browser errors: ${errors.join(' | ') || 'none'}`);
  console.error(`Failed responses: ${failedResponses.join(' | ') || 'none'}`);
  console.error((await page.locator('body').innerText()).slice(0, 1200));
  throw error;
} finally {
  await browser.close();
}

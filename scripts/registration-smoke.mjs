import { chromium } from 'playwright';

const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const mailboxUrl = (process.env.PTR_MAILBOX_URL ?? 'http://localhost:3400').replace(/\/$/, '');
const browser = await chromium.launch();
const errors = [];

async function verificationLink(email) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const mailboxResponse = await fetch(
      `${mailboxUrl}/api/messages?to=${encodeURIComponent(email)}`,
    );
    if (!mailboxResponse.ok) throw new Error(`Mailbox returned ${mailboxResponse.status}`);
    const messages = (await mailboxResponse.json()).data;
    const message = messages.find((candidate) => [].concat(candidate?.to || []).includes(email));
    const linkMatch = message?.html?.match(/href="([^"]*\/auth\/verify-email\?token=[^"]+)"/);
    if (linkMatch) return new URL(linkMatch[1].replaceAll('&amp;', '&'));
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Verification email did not contain a callback link');
}

async function addCustom(page, name) {
  await page.getByRole('searchbox').fill(name);
  const createButton = page.locator('button.create');
  try {
    await createButton.waitFor({ state: 'visible' });
  } catch (error) {
    throw new Error(
      `Custom option did not appear for ${name}: ${(await page.locator('body').innerText()).slice(0, 800)}`,
      { cause: error },
    );
  }
  await createButton.click();
}

async function runRegistration(page, suffix) {
  const runId = Date.now();
  const email = `registration-smoke-${runId}-${suffix.toLowerCase()}@example.com`;
  page.setDefaultTimeout(15_000);
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${suffix}: ${message.text()}`);
  });
  await page.goto(`${baseUrl}/register`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Create your account' }).waitFor();
  await page.getByLabel('Display name').fill(`Registration Smoke ${suffix}`);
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

  const verificationUrl = await verificationLink(email);
  if (verificationUrl.origin !== baseUrl || !verificationUrl.searchParams.get('token'))
    throw new Error('Verification callback did not target the portal');
  await page.goto(verificationUrl.href, { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/onboarding');
  await page.getByText('Your selections help the AI find releases', { exact: false }).waitFor();
  const timezone = await page.evaluate(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );

  for (let index = 1; index <= 6; index++)
    await addCustom(page, `${runId} ${suffix} Interest ${index}`);
  await page.getByText('Selected · 6 / 999', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Continue →' }).click();
  await page.getByText('security, reliability and maintenance signals', { exact: false }).waitFor();
  for (let index = 1; index <= 6; index++)
    await addCustom(page, `${runId} ${suffix} Stack ${index}`);
  await page.getByText('Selected · 6 / 999', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Continue →' }).click();
  await page.getByText(timezone, { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Build my radar →' }).click();
  await page.waitForURL('**/radar');
  await page.goto(`${baseUrl}/profile`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Your profile' }).waitFor();
  if (await page.getByRole('button', { name: 'Streams' }).count())
    throw new Error('Obsolete Streams UI is still visible');
  if (await page.getByRole('button', { name: 'Digest' }).count())
    throw new Error('Obsolete Digest UI is still visible');
  await page.waitForFunction(
    (expected) => document.querySelector('#timezone')?.value === expected,
    timezone,
  );
  await page.getByRole('button', { name: /Technologies/ }).click();
  await page.getByText('Selected · 6 / 999', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Interests/ }).click();
  await page.getByText('Selected · 6 / 999', { exact: true }).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Technologies/ }).click();
  await page.getByText('Selected · 6 / 999', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Interests/ }).click();
  await page.getByText('Selected · 6 / 999', { exact: true }).waitFor();
  const viewport = await page.evaluate(() => ({
    width: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  if (viewport.scrollWidth > viewport.width + 1)
    throw new Error(`Horizontal overflow at ${viewport.width}px`);
  return { status: response.status(), timezone, viewport };
}

try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const desktopResult = await runRegistration(await desktop.newPage(), 'Desktop');
  await desktop.close();
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
  });
  const mobileResult = await runRegistration(await mobile.newPage(), 'Mobile');
  await mobile.close();
  console.log(
    `Registration UI passed (desktop ${desktopResult.status}, mobile ${mobileResult.status})`,
  );
} catch (error) {
  console.error(`Browser errors: ${errors.join(' | ') || 'none'}`);
  throw error;
} finally {
  await browser.close();
}

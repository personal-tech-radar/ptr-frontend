import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const output = 'reports/visual';
const baseUrl = (process.env.PTR_FRONTEND_URL ?? 'http://localhost:4300').replace(/\/$/, '');
const designUrl = (process.env.PTR_DESIGN_URL ?? 'http://127.0.0.1:4100').replace(/\/$/, '');
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const pages = [
  ['landing', 'Personal%20Tech%20Radar.dc.html', ''],
  ['register', 'Registration.dc.html', 'register'],
  ['login', 'Login.dc.html', 'login'],
  ['onboarding', 'Onboarding.dc.html', 'onboarding'],
  ['profile', 'Profile.dc.html', 'profile'],
  ['radar', 'Personal%20Tech%20Radar%20-%20Signed%20In.dc.html', 'radar'],
];
for (const viewport of [
  { name: 'desktop', width: 1440, height: 1000 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  const context = await browser.newContext({ viewport });
  const appContext = await browser.newContext({ viewport, javaScriptEnabled: false });
  for (const [name, design, route] of pages) {
    const designPage = await context.newPage();
    await designPage.goto(`${designUrl}/${design}`, { waitUntil: 'networkidle' });
    await designPage.screenshot({
      path: `${output}/${name}-${viewport.name}-design.png`,
      fullPage: true,
    });
    const appPage = await appContext.newPage();
    await appPage.goto(`${baseUrl}/${route}`, { waitUntil: 'networkidle' });
    await appPage.screenshot({
      path: `${output}/${name}-${viewport.name}-app.png`,
      fullPage: true,
    });
    await Promise.all([designPage.close(), appPage.close()]);
  }
  await context.close();
  await appContext.close();
}
await browser.close();

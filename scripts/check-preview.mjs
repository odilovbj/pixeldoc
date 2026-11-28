/**
 * Verify the production build (PWA preview) renders the shell at a few sizes.
 * Usage: node scripts/check-preview.mjs
 */
import { chromium } from 'playwright';

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1280x600', width: 1280, height: 600 },
  { name: '1440x900', width: 1440, height: 900 },
];

const browser = await chromium.launch();
let failures = 0;

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('http://127.0.0.1:4180/', { waitUntil: 'networkidle' });
  await page.locator('#tap-start').click();
  await page.waitForSelector('.screen--hub');
  await page.waitForTimeout(600);

  const m = await page.evaluate(() => ({
    overflowY: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) - window.innerHeight,
    overflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
    sw: 'serviceWorker' in navigator,
  }));

  const ok = m.overflowY <= 2 && m.overflowX <= 2 && errors.length === 0;
  if (!ok) failures += 1;
  console.log(
    `${vp.name}  ovY=${m.overflowY}  ovX=${m.overflowX}  sw=${m.sw}  errors=${errors.length}  ${ok ? 'OK' : 'FAIL'}`,
  );
  if (errors.length) console.log('  ', errors.slice(0, 3).join(' | '));
  await ctx.close();
}

await browser.close();
process.exit(failures === 0 ? 0 : 1);

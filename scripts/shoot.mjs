/**
 * Baseline / regression screenshot + viewport-overflow harness.
 *
 * Usage: node scripts/shoot.mjs <outDir> [label]
 * Requires the Vite dev server at http://127.0.0.1:5180.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const outDir = process.argv[2] ?? '/tmp/shots';
const label = process.argv[3] ?? 'run';
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x600', width: 1280, height: 600 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
];

const measure = () => {
  const de = document.documentElement;
  const body = document.body;
  return {
    scrollH: Math.max(de.scrollHeight, body.scrollHeight),
    viewH: window.innerHeight,
    scrollW: Math.max(de.scrollWidth, body.scrollWidth),
    viewW: window.innerWidth,
    screen: document.querySelector('.screen')?.className ?? '',
  };
};

const browser = await chromium.launch();
const rows = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:5180/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);

  const shot = async (name) => {
    await page.screenshot({ path: `${outDir}/${label}-${vp.name}-${name}.png` });
    const m = await page.evaluate(measure);
    rows.push({
      vp: vp.name, screen: name,
      overflowY: Math.max(0, m.scrollH - m.viewH),
      overflowX: Math.max(0, m.scrollW - m.viewW),
      scrollH: m.scrollH, viewH: m.viewH,
    });
  };

  await shot('01-title');
  await page.locator('#tap-start').click();
  await page.waitForSelector('.screen--hub');
  await page.waitForTimeout(700);
  await shot('02-hub');

  const exam = page.locator('[data-room="exam"]');
  if (await exam.count()) {
    await exam.click();
    await page.waitForSelector('.screen--case');
    await page.waitForTimeout(600);
    await shot('03-case-observe');

    for (const spot of await page.locator('.hotspot').all()) {
      await spot.click({ force: true }).catch(() => {});
    }
    await page.waitForTimeout(250);
    await shot('04-case-observed');

    if (await page.locator('[data-goto="examine"]').count()) {
      await page.locator('[data-goto="examine"]').first().click();
      await page.waitForTimeout(250);
      await page.locator('[data-tool="thermometer"]').click().catch(() => {});
      await page.waitForTimeout(250);
      await shot('05-case-examine');
    }
    if (await page.locator('[data-goto="diagnose"]').count()) {
      await page.locator('[data-goto="diagnose"]').first().click();
      await page.waitForTimeout(250);
      await shot('06-case-diagnose');
    }
  }

  await page.goto('http://127.0.0.1:5180/', { waitUntil: 'networkidle' });
  await page.locator('#tap-start').click();
  await page.waitForSelector('.screen--hub');
  await page.locator('[data-hud="settings"]').click();
  await page.waitForSelector('.screen--settings');
  await page.waitForTimeout(400);
  await shot('07-settings');

  await page.locator('[data-hud="settings"]').click().catch(() => {});
  await page.goto('http://127.0.0.1:5180/', { waitUntil: 'networkidle' });
  await page.locator('#tap-start').click();
  await page.locator('.top-tabs__item', { hasText: 'Library' }).click();
  await page.waitForTimeout(500);
  await shot('08-library');

  await page.locator('.top-tabs__item', { hasText: 'CPR' }).click();
  await page.waitForTimeout(500);
  await shot('09-cpr');

  await ctx.close();
}

await browser.close();

const pad = (s, n) => String(s).padEnd(n);
console.log(pad('viewport', 10) + pad('screen', 20) + pad('scrollH', 9) + pad('viewH', 8) + pad('ovY', 7) + 'ovX');
for (const r of rows) {
  const flag = r.overflowY > 2 ? '  <-- SCROLLS' : r.overflowX > 2 ? '  <-- H-OVERFLOW' : '';
  console.log(pad(r.vp, 10) + pad(r.screen, 20) + pad(r.scrollH, 9) + pad(r.viewH, 8) + pad(r.overflowY, 7) + r.overflowX + flag);
}

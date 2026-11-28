/**
 * Screenshot the case debrief (results) screen after a full playthrough.
 * Usage: node scripts/shoot-results.mjs <outDir> [label]
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const outDir = process.argv[2] ?? '/tmp/shots';
const label = process.argv[3] ?? 'results';
mkdirSync(outDir, { recursive: true });

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '1280x600', width: 1280, height: 600 },
  { name: '1440x900', width: 1440, height: 900 },
];

const measure = () => {
  const de = document.documentElement;
  const body = document.body;
  return {
    scrollH: Math.max(de.scrollHeight, body.scrollHeight),
    viewH: window.innerHeight,
    overflowY: Math.max(de.scrollHeight, body.scrollHeight) - window.innerHeight,
  };
};

const browser = await chromium.launch();
const rows = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:5180/', { waitUntil: 'networkidle' });
  await page.locator('#tap-start').click();
  await page.waitForSelector('.screen--hub');
  await page.locator('[data-room="exam"]').click();
  await page.waitForSelector('.screen--case');

  for (const spot of await page.locator('.hotspot').all()) {
    await spot.click({ force: true }).catch(() => undefined);
  }
  await page.locator('[data-goto="examine"]').first().click();
  for (const tool of ['thermometer', 'stethoscope', 'pulse']) {
    const btn = page.locator(`[data-tool="${tool}"]`);
    if (await btn.count()) await btn.first().click();
  }
  await page.locator('[data-goto="diagnose"]').first().click();
  await page.locator('[data-diagnose]').first().click();
  await page.locator('[data-submit-dx]').click();
  await page.keyboard.press('Escape');
  if (await page.locator('[data-submit-dx]').count()) {
    await page.locator('[data-submit-dx]').click();
    await page.keyboard.press('Escape');
  }
  await page.locator('[data-goto="care"]').first().click();
  await page.locator('[data-care]').first().click();
  await page.locator('[data-confirm-care]').click();
  await page.waitForSelector('.screen--results', { timeout: 20_000 });
  await page.waitForTimeout(1400);

  await page.screenshot({ path: `${outDir}/${label}-${vp.name}-results.png` });
  const m = await page.evaluate(measure);
  rows.push({ vp: vp.name, overflowY: m.overflowY, scrollH: m.scrollH, viewH: m.viewH });
  await ctx.close();
}

await browser.close();
for (const r of rows) {
  console.log(String(r.vp).padEnd(10) + `overflowY=${r.overflowY}  (${r.scrollH}/${r.viewH})`);
}

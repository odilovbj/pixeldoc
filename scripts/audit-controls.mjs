/**
 * Interaction audit: every visible button on a screen must be tappable
 * (visible, stable, enabled and not covered by another element).
 * Usage: node scripts/audit-controls.mjs   (dev server on :5180)
 */
import { chromium } from 'playwright';

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x600', width: 1280, height: 600 },
  { name: '1440x900', width: 1440, height: 900 },
];

const browser = await chromium.launch();
let problems = 0;

async function audit(page, label) {
  const buttons = page.locator('button:visible');
  const count = await buttons.count();
  const failures = [];
  for (let i = 0; i < count; i++) {
    const b = buttons.nth(i);
    const box = await b.boundingBox();
    if (!box || box.width < 20 || box.height < 20) {
      failures.push(`tiny/zero-size: ${await b.evaluate((el) => el.outerHTML.slice(0, 90))}`);
      continue;
    }
    try {
      await b.click({ trial: true, timeout: 2500 });
    } catch (err) {
      failures.push(`${(err.message || '').split('\n')[0].slice(0, 140)} :: ${await b.evaluate((el) => el.outerHTML.slice(0, 80))}`);
    }
  }
  if (failures.length) {
    problems += failures.length;
    console.log(`  ${label}: ${failures.length}/${count} blocked`);
    for (const f of failures.slice(0, 6)) console.log('    -', f);
  } else {
    console.log(`  ${label}: ${count} controls OK`);
  }
}

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  console.log(vp.name);
  await page.goto('http://127.0.0.1:5180/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await audit(page, 'title');

  await page.locator('#tap-start').click();
  await page.waitForSelector('.screen--hub');
  await page.waitForTimeout(500);
  await audit(page, 'hub/map');
  if (vp.width <= 980) {
    await page.locator('[data-hub-pane="board"]').click();
    await page.waitForTimeout(350);
    await audit(page, 'hub/missions');
  }

  await page.locator('.top-tabs__item', { hasText: 'Hub' }).click();
  await page.waitForTimeout(300);
  if (vp.width <= 980) await page.locator('[data-hub-pane="map"]').click();
  await page.locator('[data-room="exam"]').click();
  await page.waitForSelector('.screen--case');
  await page.waitForTimeout(500);
  await audit(page, 'case/observe');

  for (const step of ['interview', 'examine', 'diagnose']) {
    const tab = page.locator(`[data-step="${step}"]`);
    if (await tab.count()) {
      await tab.click();
      await page.waitForTimeout(320);
      await audit(page, `case/${step}`);
    }
  }

  for (const [tab, screen] of [['Ward', 'ward'], ['CPR', 'cpr'], ['Library', 'library'], ['Shop', 'shop']]) {
    await page.locator('.top-tabs__item', { hasText: tab }).click();
    await page.waitForSelector(`.screen--${screen}`);
    await page.waitForTimeout(400);
    await audit(page, screen);
  }
  await page.locator('[data-hud="settings"]').click();
  await page.waitForSelector('.screen--settings');
  await page.waitForTimeout(350);
  await audit(page, 'settings');
  await ctx.close();
}

await browser.close();
console.log(problems === 0 ? '\nAUDIT PASS — no blocked controls' : `\nAUDIT: ${problems} blocked controls`);
process.exit(problems === 0 ? 0 : 1);

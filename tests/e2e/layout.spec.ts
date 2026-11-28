import { test, expect, type Page } from '@playwright/test';

/**
 * Viewport regression suite.
 *
 * The game shell must behave like a game screen: the document itself never
 * scrolls. Long optional content is allowed to scroll *inside* a panel, so a
 * vertical overflow of the document is always a layout bug, not a design choice.
 */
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

interface Metrics {
  overflowY: number;
  overflowX: number;
  docH: number;
  viewH: number;
}

async function metrics(page: Page): Promise<Metrics> {
  return page.evaluate(() => {
    const de = document.documentElement;
    const body = document.body;
    const docH = Math.max(de.scrollHeight, body.scrollHeight);
    const docW = Math.max(de.scrollWidth, body.scrollWidth);
    return {
      overflowY: docH - window.innerHeight,
      overflowX: docW - window.innerWidth,
      docH,
      viewH: window.innerHeight,
    };
  });
}

/** Assert the page never scrolls, with a 2px tolerance for sub-pixel rounding. */
async function expectNoPageScroll(page: Page, label: string): Promise<void> {
  const m = await metrics(page);
  expect(m.overflowY, `${label}: document scrolls ${m.overflowY}px past the viewport (${m.docH}/${m.viewH})`)
    .toBeLessThanOrEqual(2);
  expect(m.overflowX, `${label}: horizontal overflow ${m.overflowX}px`).toBeLessThanOrEqual(2);
}

/** Assert a control is inside the viewport and reachable (scrolling panels if needed). */
async function expectInViewport(page: Page, selector: string, label: string): Promise<void> {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded().catch(() => undefined);
  const box = await loc.boundingBox();
  expect(box, `${label}: element not found or hidden`).toBeTruthy();
  const vp = page.viewportSize()!;
  expect(box!.y, `${label}: clipped at the top`).toBeGreaterThanOrEqual(-1);
  expect(box!.y + box!.height, `${label}: clipped at the bottom`)
    .toBeLessThanOrEqual(vp.height + 2);
  expect(box!.x + box!.width, `${label}: clipped at the right`).toBeLessThanOrEqual(vp.width + 2);
}
test.describe('viewport contract', () => {
  for (const vp of VIEWPORTS) {
    test(`${vp.name}: main screens fit without page scroll`, async ({ page }, testInfo) => {
      // The suite drives its own viewport matrix, so one project is enough.
      test.skip(testInfo.project.name !== 'desktop', 'Runs once per matrix, not per project.');
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');

      // Title
      await expect(page.locator('#tap-start')).toBeVisible();
      await expectInViewport(page, '#tap-start', 'title CTA');
      await expectNoPageScroll(page, 'title');

      // Hub: rooms live on three floors behind elevator buttons.
      await page.locator('#tap-start').click();
      await expect(page.locator('.screen--hub')).toBeVisible();
      await page.waitForTimeout(320);
      await expectNoPageScroll(page, 'hub');
      await expectInViewport(page, '.hospital', 'hub map');
      expect(await page.locator('.roomcard').count()).toBeGreaterThanOrEqual(8);
      await expect(page.locator('.hospital__floor.is-active .roomcard').first()).toBeVisible();
      for (const floor of ['1', '2', '3']) {
        await page.locator(`[data-floor-tab="${floor}"]`).click();
        await expect(page.locator(`[data-floor-pane="${floor}"]`)).toHaveClass(/is-active/);
        await expectNoPageScroll(page, `hub/floor-${floor}`);
      }
      await page.locator('[data-floor-tab="2"]').click();

      // Case: scene, step tabs and play area all visible at once.
      await page.locator('[data-room="exam"]').click();
      await expect(page.locator('.screen--case')).toBeVisible();
      await page.waitForTimeout(320);
      await expectNoPageScroll(page, 'case/observe');
      await expectInViewport(page, '.patient-scene', 'case scene');
      await expectInViewport(page, '.step-tabs', 'case step tabs');
      await expectInViewport(page, '.stage', 'case stage');

      const spot = page.locator('.hotspot').first();
      await expect(spot).toBeVisible();
      const spotBox = await spot.boundingBox();
      expect(spotBox!.width, 'hotspot touch target').toBeGreaterThanOrEqual(40);

      for (const hotspot of await page.locator('.hotspot').all()) {
        await hotspot.click({ force: true }).catch(() => undefined);
      }
      await expectNoPageScroll(page, 'case/observed');

      await page.locator('[data-goto="interview"]').first().click();
      await expectNoPageScroll(page, 'case/interview');
      await expectInViewport(page, '[data-ask]', 'interview card');

      await page.locator('[data-goto="examine"]').first().click();
      await expectNoPageScroll(page, 'case/examine');
      await expectInViewport(page, '[data-tool="thermometer"]', 'tool');

      await page.locator('[data-goto="diagnose"]').first().click();
      await expectNoPageScroll(page, 'case/diagnose');
      await expectInViewport(page, '[data-diagnose]', 'diagnosis card');
      await expectInViewport(page, '[data-submit-dx]', 'submit diagnosis');

      // Chart: a column on wide screens, a sheet elsewhere — never clipped.
      const chartBtn = page.locator('#chart-toggle');
      if (await chartBtn.isVisible()) {
        await chartBtn.click();
        await expect(page.locator('#chart')).toHaveClass(/is-open/);
        await expectNoPageScroll(page, 'case/chart-open');
        await page.locator('#chart-close').click();
        await expect(page.locator('#chart')).not.toHaveClass(/is-open/);
      }

      // Small screens use panes for the hub; both panes must fit.
      if (vp.width <= 980) {
        await page.locator('.top-tabs__item', { hasText: 'Hub' }).click();
        await expect(page.locator('.screen--hub')).toBeVisible();
        await page.locator('[data-hub-pane="board"]').click();
        await expectNoPageScroll(page, 'hub/missions');
        await expectInViewport(page, '[data-pane="board"] [data-mission]', 'mission start button');
      }

      // Secondary screens fit too — they scroll inside their own panels.
      for (const [tab, screen] of [['Library', 'library'], ['Shop', 'shop'], ['CPR', 'cpr']] as const) {
        await page.locator('.top-tabs__item', { hasText: tab }).click();
        await expect(page.locator(`.screen--${screen}`)).toBeVisible();
        await page.waitForTimeout(240);
        await expectNoPageScroll(page, screen);
      }
      await page.locator('[data-hud="settings"]').click();
      await expect(page.locator('.screen--settings')).toBeVisible();
      await expectNoPageScroll(page, 'settings');
    });
  }
});


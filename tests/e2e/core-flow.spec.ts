import { test, expect, type Page } from '@playwright/test';

const isDesktop = (name: string): boolean => name === 'desktop';

/** Walk the complete case loop with real UI interactions. */
async function playCase(page: Page): Promise<void> {
  await page.locator('[data-room="exam"]').click();
  await expect(page.locator('.screen--case')).toBeVisible();

  // Observe: tap every hotspot.
  const hotspots = page.locator('.hotspot');
  await expect(hotspots.first()).toBeVisible();
  const spotCount = await hotspots.count();
  for (let i = 0; i < spotCount; i++) {
    await hotspots.nth(i).click();
  }
  await expect(page.locator('.clue').first()).toBeVisible();

  // Interview: ask questions (the stage re-renders, so re-query each time).
  await page.locator('[data-goto="interview"]').click();
  for (let i = 0; i < 3; i++) {
    const asks = page.locator('[data-ask]');
    if ((await asks.count()) <= i) break;
    await asks.nth(i).click();
  }

  // Examine: use three tools.
  await page.locator('[data-goto="examine"]').click();
  for (const tool of ['thermometer', 'pulse', 'breathing']) {
    const btn = page.locator(`[data-tool="${tool}"]`);
    if (await btn.count()) await btn.first().click();
  }
  await expect(page.locator('.tool-result').first()).toBeVisible();

  // Diagnose: pick a card and submit. A wrong pick can be retried once, and the
  // second attempt reveals the correct answer, so submit until care unlocks.
  await page.locator('[data-goto="diagnose"]').click();
  await page.locator('[data-diagnose]').first().click();
  await page.locator('[data-submit-dx]').click();
  await page.keyboard.press('Escape');
  if (await page.locator('[data-submit-dx]').count()) {
    await page.locator('[data-submit-dx]').click();
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('[data-goto="care"]')).toBeVisible();

  // Care: pick a step and finish.
  await page.locator('[data-goto="care"]').click();
  await page.locator('[data-care]').first().click();
  await page.locator('[data-confirm-care]').click();

  await expect(page.locator('.screen--results')).toBeVisible();
}

test.describe('Pixel Doc core flow', () => {
  test('title → hub → complete patient case → debrief', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo.project.name), 'Full loop is verified on desktop.');

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });

    await page.goto('/');
    await expect(page.locator('#tap-start')).toBeVisible();
    await page.locator('#tap-start').click();

    // Hub with a live hospital map. Rooms are grouped by floor.
    await expect(page.locator('.screen--hub')).toBeVisible();
    await expect(page.locator('.hospital__floor.is-active .roomcard').first()).toBeVisible();
    expect(await page.locator('.roomcard').count()).toBeGreaterThanOrEqual(8);
    await page.locator('[data-floor-tab="3"]').click();
    await expect(page.locator('[data-floor-pane="3"]')).toHaveClass(/is-active/);
    await expect(page.locator('[data-floor-pane="3"] .roomcard').first()).toBeVisible();
    await page.locator('[data-floor-tab="2"]').click();
    await expect(page.locator('#mission-board')).toBeVisible();

    await playCase(page);

    // Debrief content and rewards.
    await expect(page.locator('#score-num')).toBeVisible();
    await expect(page.locator('.care-review')).toBeVisible();
    await expect(page.locator('#to-hub')).toBeVisible();
    await page.locator('#to-hub').click();
    await expect(page.locator('.screen--hub')).toBeVisible();

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('locked rooms explain themselves instead of doing nothing', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo.project.name), 'Desktop only.');
    await page.goto('/');
    await page.locator('#tap-start').click();
    await expect(page.locator('.screen--hub')).toBeVisible();
    const locked = page.locator('.roomcard.is-locked').first();
    await expect(locked).toBeVisible();
    await locked.click();
    await expect(page.locator('.toast')).toContainText(/Locked/);
  });

  test('settings toggles persist visually', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo.project.name), 'Desktop only.');
    await page.goto('/');
    await page.locator('#tap-start').click();
    await page.locator('[data-hud="settings"]').click();
    await expect(page.locator('.screen--settings')).toBeVisible();
    const reduce = page.locator('#set-motion');
    await reduce.check();
    await expect(page.locator('html')).toHaveClass(/reduce-motion/);
    await reduce.uncheck();
    await expect(page.locator('html')).not.toHaveClass(/reduce-motion/);
  });

  test('mobile layout has no horizontal overflow and tappable hotspots', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo.project.name), 'Mobile project only.');
    await page.goto('/');
    await page.locator('#tap-start').click();
    await expect(page.locator('.screen--hub')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    await page.locator('[data-room="exam"]').click();
    const hotspot = page.locator('.hotspot').first();
    await expect(hotspot).toBeVisible();
    const box = await hotspot.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(40);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  });
});

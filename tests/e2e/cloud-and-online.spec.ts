import { expect, test } from '@playwright/test';
import { boot, waitOverlay, waitScene, waitState, watch } from './helpers';
import { click } from './campaign-helpers';

test('cloud account, global leaderboard, and online versus overlays open cleanly as guest', async ({ page }) => {
  const issues = watch(page);
  await boot(page);

  // Account overlay (top bar at 616, 94).
  await click(page, 616, 94);
  await waitOverlay(page, 'account');
  await page.keyboard.press('Escape');
  await waitOverlay(page, null);

  // Global leaderboard overlay (trophy icon at 1200, 92).
  await click(page, 1200, 92);
  await waitOverlay(page, 'global-leaderboard');
  await page.keyboard.press('Escape');
  await waitOverlay(page, null);

  // Modes -> Versus -> Online Room overlay (button at 1510, 900).
  await page.keyboard.press('KeyM');
  await waitScene(page, 'modes');
  await click(page, 960, 350); // Versus mode card
  await waitState(page, (s) => s.page === 'versus');
  await page.waitForTimeout(200);
  await click(page, 1510, 900); // Online Room button
  await waitOverlay(page, 'online-versus');
  await page.keyboard.press('Escape');
  await waitOverlay(page, null);

  expect(issues()).toEqual([]);
});

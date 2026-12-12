import { test, expect } from './lib/app';

/**
 * Tab-bar navigation: Home and the three other tabs switch routes in-place, the
 * + opens New Game as a modal over the tabs, and the side menu routes to the
 * pages beyond the tabs.
 */
test.describe('tab navigation', () => {
  test('switches between the primary tabs', async ({ app }) => {
    await app.boot('/tabs/home');

    await app.tapTab('stats');
    await expect(app.page).toHaveURL(/\/tabs\/stats/);
    await expect(app.active().locator('ion-title').first()).toContainText('Stats');

    await app.tapTab('history');
    await expect(app.page).toHaveURL(/\/tabs\/history/);
    await expect(app.active().locator('ion-title').first()).toContainText('History');

    await app.tapTab('league');
    await expect(app.page).toHaveURL(/\/tabs\/league/);
    await expect(app.active().locator('ion-title').first()).toContainText('Leagues');

    await app.tapTab('home');
    await expect(app.page).toHaveURL(/\/tabs\/home/);
    await expect(app.active().locator('ion-title').first()).toContainText('Lightning Bowl');
  });

  test('the + opens New Game as a modal, and its close returns to the tab', async ({ app }) => {
    await app.boot('/tabs/stats');

    await app.openScoreSheet();
    await expect(app.scoreSheet().locator('ion-title').first()).toContainText('New Game');
    await expect(app.page).toHaveURL(/\/tabs\/stats/);

    await app.closeScoreSheet();
    await expect(app.active().locator('ion-title').first()).toContainText('Stats');
  });

  test('the side menu routes to Settings', async ({ app }) => {
    await app.boot('/tabs/home');

    await app.openMenuEntry('Settings');

    await expect(app.page).toHaveURL(/\/tabs\/settings/);
    await expect(app.active().locator('ion-title').first()).toContainText('Settings');
  });

  test('the side menu routes to the Arsenal', async ({ app }) => {
    await app.boot('/tabs/home');

    await app.openMenuEntry('Arsenal');

    await expect(app.page).toHaveURL(/\/tabs\/arsenal/);
    await expect(app.active().locator('ion-title').first()).toContainText('Arsenal');
  });
});

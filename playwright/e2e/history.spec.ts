import { test, expect } from './lib/app';
import { HistoryPage } from '../screenshots/pages/history.page';

test.describe('game history', () => {
  test('renders the seeded games with a matching count badge', async ({ app }) => {
    await app.boot('/tabs/history');
    const history = new HistoryPage(app.page);
    await history.waitForGames();

    // The header badge is the total number of (filtered) games. The list itself
    // lazy-loads in batches (GameListComponent's `initialBatchSize`, 25 by
    // default), so the DOM holds a non-empty prefix of that total rather than
    // all of it — asserting DOM count === badge only held while every row fit
    // in the first batch.
    const badge = app.active().locator('ion-header ion-badge').first();
    await expect(badge).toHaveText(/^\d+$/);
    const total = Number(await badge.textContent());
    expect(total).toBeGreaterThan(0);

    const rendered = await app.active().locator('ion-accordion').count();
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThanOrEqual(total);

    // Each card surfaces a total score.
    await expect(app.active().locator('.score-text').first()).toContainText(/\d+/);
  });

  test('expanding a game reveals its scorecard', async ({ app }) => {
    await app.boot('/tabs/history');
    const history = new HistoryPage(app.page);

    await history.expandFirstGame();

    // The accordion content (the per-frame grid) is only mounted once expanded.
    await expect(app.active().locator('ion-accordion div[slot="content"]').first()).toBeVisible();
  });

  test("shows each game's balls as thumbnails, and their names once opened", async ({ app }) => {
    await app.boot('/tabs/history');
    const history = new HistoryPage(app.page);
    await history.waitForGames();

    // The seeded games each use two balls.
    const firstRow = app.active().locator('ion-accordion .expansion-header').first();
    await expect(firstRow.locator('.ball-thumbs img')).toHaveCount(2);
    await expect(firstRow.locator('.ball-thumbs')).toHaveAttribute('aria-label', /lbs, .+lbs/);

    // Opened, the balls stay one comma-separated line next to the ball icon.
    await history.expandFirstGame();
    const balls = app.active().locator('ion-accordion div[slot="content"] ion-item.arsenal').first();
    await expect(balls).toContainText(/lbs, .+lbs/);
  });

  test('shows the empty state when there are no games', async ({ app }) => {
    await app.boot('/tabs/history', { seed: 'empty' });

    await expect(app.active().getByText('Start playing a few games to see your history here!')).toBeVisible();
    await expect(app.active().locator('ion-accordion')).toHaveCount(0);
  });

  test('opens the filter modal', async ({ app }) => {
    await app.boot('/tabs/history');
    const history = new HistoryPage(app.page);
    await history.waitForGames();

    await history.openFilter();

    await expect(app.page.locator('ion-modal.show-modal')).toBeVisible();
  });
});

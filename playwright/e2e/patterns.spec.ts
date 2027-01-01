import { test, expect } from './lib/app';
import { PatternPage } from '../screenshots/pages/pattern.page';

/**
 * Pattern Library against a mocked pattern API (`boot('/tabs/pattern',
 * { mockApi: 'patterns' })` serves the fixture). Covers the list rendering and
 * the searchbar narrowing to a matching pattern.
 */
test.describe('pattern library (mocked API)', () => {
  test('renders patterns and search narrows them', async ({ app }) => {
    await app.boot('/tabs/pattern', { mockApi: 'patterns' });
    const patterns = new PatternPage(app.page);
    await patterns.waitForPatterns();

    const total = await patterns.active().locator('ion-card').count();
    expect(total).toBeGreaterThanOrEqual(3);

    await patterns.search('Cheetah');

    await expect(patterns.active().locator('ion-card').filter({ hasText: 'PBA Cheetah 35' }).first()).toBeVisible();
    expect(await patterns.active().locator('ion-card').count()).toBeLessThan(total);
  });

  test("opens a pattern with its oil data, which the list doesn't load", async ({ app }) => {
    const details: string[] = [];
    app.page.on('request', (r) => /\/api\/v2\/patterns\/[^?]+$/.test(r.url()) && details.push(r.url()));
    await app.boot('/tabs/pattern', { mockApi: 'patterns' });

    await new PatternPage(app.page).openFirstPattern();

    await expect(app.page.locator('ion-modal.show-modal app-pattern-info')).toBeVisible();
    expect(details).toHaveLength(1);
    expect(new URL(details[0]).pathname).toBe('/api/v2/patterns/kegel-main-street');
  });

  test('filters by distance like the ball filter, with the match count and an active-filter chip', async ({ app }) => {
    await app.boot('/tabs/pattern', { mockApi: 'patterns' });
    const patterns = new PatternPage(app.page);
    await patterns.waitForPatterns();

    await app.page.locator('ion-button:has(ion-icon[name="filter-outline"])').click();
    const modal = app.page.locator('ion-modal app-generic-filter');
    await expect(modal).toBeVisible();
    const minDistance = modal.getByRole('textbox', { name: 'Minimum Distance' }).first(); // on phones Ionic adds a cloned input while focused;
    await minDistance.fill('40');
    await minDistance.blur();
    await expect(modal.locator('.confirm-btn')).toHaveText(/\(1 Patterns\)/);
    await modal.locator('.confirm-btn').click();

    await expect(patterns.active().locator('ion-card').filter({ hasText: 'PBA Scorpion 41' })).toBeVisible();
    await expect(patterns.active().locator('ion-card')).toHaveCount(1);
    await expect(app.page.locator('app-generic-filter-active')).toContainText('Distance');
  });

  test('filters by category with the generic typeahead', async ({ app }) => {
    await app.boot('/tabs/pattern', { mockApi: 'patterns' });
    const patterns = new PatternPage(app.page);
    await patterns.waitForPatterns();

    await app.page.locator('ion-button:has(ion-icon[name="filter-outline"])').click();
    const filter = app.page.locator('ion-modal app-generic-filter');
    await filter.locator('#select-categories').click();
    const typeahead = app.page.locator('ion-modal app-generic-typeahead');
    await typeahead.locator('ion-checkbox', { hasText: 'Sport' }).click();
    await typeahead.getByRole('button', { name: 'Save' }).click();

    await expect(filter.locator('#select-categories')).toContainText('Sport');
    await expect(filter.locator('.confirm-btn')).toHaveText(/\(2 Patterns\)/);
    await filter.locator('.confirm-btn').click();

    await expect(patterns.active().locator('ion-card')).toHaveCount(2);
    await expect(app.page.locator('app-generic-filter-active')).toContainText('Sport');
  });
});

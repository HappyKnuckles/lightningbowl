import { test, expect } from './lib/app';
import { LeaguePage } from '../screenshots/pages/league.page';

test.describe('leagues', () => {
  test('lists the seeded leagues', async ({ app }) => {
    await app.boot('/tabs/league');
    const league = new LeaguePage(app.page);
    await league.waitForLeagues();

    await expect(app.active().getByText('Monday Night League').first()).toBeVisible();
    expect(await app.active().locator('ion-content ion-item').count()).toBeGreaterThan(0);
  });

  test('opens the "New Event" form', async ({ app }) => {
    await app.boot('/tabs/league');

    await new LeaguePage(app.page).openCreateForm();

    const form = app.page.locator('ion-modal.show-modal app-league-form');
    await expect(form.locator('ion-title')).toContainText('New Event');
    await expect(form.locator('input').first()).toBeVisible();
  });

  test('gives each season its own handicap and asks before a tournament drops the seasons', async ({ app }) => {
    await app.boot('/tabs/league');
    const league = new LeaguePage(app.page);
    await league.openEditForm();
    const form = app.page.locator('ion-modal.show-modal app-league-form');
    const handicap = form.locator('ion-toggle', { hasText: 'Add handicap to games' });

    await form.getByText('Start new season').click();
    await handicap.click();
    await expect(handicap).toHaveJSProperty('checked', true);
    await expect(form.locator('ion-input[label="Basis"]')).toBeVisible();

    // the season before stays scratch
    await form.locator('ion-select').click();
    await app.page.locator('ion-popover ion-item').nth(1).click();
    await expect(handicap).toHaveJSProperty('checked', false);
    await form.locator('ion-button', { hasText: 'Save' }).click();
    await expect(form).toHaveCount(0);

    await league.openEditForm();
    await expect(handicap).toHaveJSProperty('checked', true);
    await form.locator('ion-segment-button', { hasText: 'Tournament' }).click();
    await form.locator('ion-button', { hasText: 'Save' }).click();
    const alert = app.page.locator('ion-alert');
    await expect(alert).toContainText('Change to tournament?');
    await alert.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toBeVisible();
  });

  test('keeps the handicap of old games when the league rule changes', async ({ app }) => {
    const handicap = { basis: 220, percentage: 90, startingAverage: 180 };
    await app.boot('/tabs/league', {
      extraIdb: [['league_Monday Night League', { name: 'Monday Night League', type: 'league', seasons: [], createdAt: 1, handicap }]],
    });
    const league = new LeaguePage(app.page);
    await league.openFirstLeague();
    const modal = app.page.locator('ion-modal.show-modal').first();
    const current = modal.locator('.current-handicap .value');
    const before = await current.textContent();
    await league.openModalTab('Games');
    const scores = modal.locator('.score-hcp');
    await expect(scores.first()).toBeVisible();
    const old = await scores.allTextContents();

    await modal.getByRole('button', { name: 'Edit league' }).click();
    const form = app.page.locator('ion-modal.show-modal app-league-form');
    await form.locator('ion-input[label="Basis"] input').fill('240');
    await form.locator('ion-button', { hasText: 'Save' }).click();
    await expect(form).toHaveCount(0);

    expect(await scores.allTextContents()).toEqual(old);
    await league.openModalTab('Overall');
    await expect(current).not.toHaveText(before!);
  });

  test('opens a league detail modal', async ({ app }) => {
    await app.boot('/tabs/league');

    await new LeaguePage(app.page).openFirstLeague();

    const modal = app.page.locator('ion-modal.show-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('ion-segment-button', { hasText: 'Overall' })).toBeVisible();
  });

  test("moves a series to another league only once it's saved (#727)", async ({ app }) => {
    await app.boot('/tabs/league');
    const league = new LeaguePage(app.page);
    await league.openFirstLeague();
    await league.openModalTab('Games');
    const modal = app.page.locator('ion-modal.show-modal').first();
    const series = modal.locator('.series-container');
    const before = await series.count();
    expect(before).toBeGreaterThan(1);

    await league.longPress(series.first().locator('ion-item').first());
    const fields = modal.locator('.series-edit-fields');
    await fields.locator('app-league-selector ion-item').first().click();
    const picker = app.page.locator('ion-modal.show-modal').last();
    await picker.locator('ion-item', { hasText: 'City Classic' }).first().click();

    // still listed and still editable after picking the league
    await expect(fields.locator('app-league-selector')).toContainText('City Classic');
    await expect(series).toHaveCount(before);

    await fields.getByRole('button', { name: 'Save' }).click();

    await expect(series).toHaveCount(before - 1);
    await expect(fields).toHaveCount(0);
  });

  test('shows the empty state when there are no games', async ({ app }) => {
    await app.boot('/tabs/league', { seed: 'empty' });

    await expect(app.active().getByText('Start playing a few games to see your leagues here!')).toBeVisible();
  });
});

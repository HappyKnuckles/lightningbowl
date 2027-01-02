import type { Locator } from '@playwright/test';
import { test, expect } from './lib/app';
import { getSeedBundle } from '../screenshots/fixtures-data/seed-profiles';
import { REFERENCE_NOW } from '../screenshots/lib/constants';
import { LeaguePage } from '../screenshots/pages/league.page';
import type { Game } from '../../src/app/core/models/game.model';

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

    await league.openAction('Edit event');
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

  test.describe('merging and deleting', () => {
    /** Before the day the seeded games lead up to. */
    const daysAgo = (days: number) => REFERENCE_NOW - days * 24 * 60 * 60 * 1000;
    /** A league tracked before "Monday Night League", with one game. */
    const earlierLeague = (): [string, unknown][] => {
      const [, seeded] = getSeedBundle('rich').idb.find(([key]) => key.startsWith('game'))!;
      const game: Game = { ...(seeded as Game), gameId: 'earlier', date: daysAgo(350), league: 'Monday old', isPractice: false };
      return [
        ['game_earlier', { ...game, isSeries: false, seriesId: undefined }],
        [
          'league_Monday old',
          {
            name: 'Monday old',
            type: 'league',
            seasons: [{ id: 'first', name: 'First', start: daysAgo(400), end: daysAgo(300) }],
            createdAt: 1,
          },
        ],
        [
          'league_Monday Night League',
          { name: 'Monday Night League', type: 'league', seasons: [{ id: 'second', name: 'Second', start: daysAgo(90) }], createdAt: 2 },
        ],
      ];
    };

    test('merges a league into another one as a season', async ({ app }) => {
      await app.boot('/tabs/league', { extraIdb: earlierLeague() });
      const page = app.page;
      const rows = app.active().locator('ion-item-sliding');
      await rows.filter({ hasText: 'Monday old' }).locator('ion-item').click();
      const modal = page.locator('ion-modal.show-modal').first();
      await new LeaguePage(page).openAction('Merge into another league');

      const alert = page.locator('ion-alert');
      await expect(alert).toContainText('Merge "Monday old" into');
      await alert.getByRole('radio', { name: 'Monday Night League' }).click();
      await alert.getByRole('button', { name: 'Next' }).click();
      await expect(alert).toContainText('1 game of "Monday old" will move to "Monday Night League".');
      await expect(alert).toContainText('Seasons afterwards: First, Second.');
      await expect(alert).not.toContainText('overlap');
      await alert.getByRole('button', { name: 'Merge', exact: true }).click();

      // the opened league is the merged one now
      await expect(modal.locator('ion-title').first()).toHaveText('Monday Night League');
      await expect(modal.locator('ion-chip', { hasText: 'Second' })).toBeVisible();
      await modal.locator('ion-chip', { hasText: 'First' }).click();
      await new LeaguePage(page).openModalTab('Games');
      await expect(modal.locator('app-game-list ion-accordion')).toHaveCount(1);
      await modal.locator('ion-button:has(ion-icon[name="chevron-back"])').click();
      await expect(rows.filter({ hasText: 'Monday old' })).toHaveCount(0);
    });

    test('warns before merging leagues whose dates overlap', async ({ app }) => {
      await app.boot('/tabs/league');
      const league = new LeaguePage(app.page);
      await league.openFirstLeague();
      await league.openAction('Merge into another league');
      const alert = app.page.locator('ion-alert');
      await alert.getByRole('button', { name: 'Next' }).click();

      await expect(alert).toContainText('The dates overlap');
      await expect(alert.getByRole('button', { name: 'Merge anyway' })).toBeVisible();
      await alert.getByRole('button', { name: 'Cancel' }).click();
      await expect(alert).toHaveCount(0);
      await expect(app.page.locator('ion-modal.show-modal .league-title')).toBeVisible();
    });

    const swipeDelete = async (row: Locator) => {
      await row.evaluate((el: HTMLElement & { open?: (side: string) => Promise<void> }) => el.open?.('end'));
      await row.locator('ion-item-options[side="end"] ion-item-option').click();
    };

    test('asks what happens to the games of a deleted league, and moves them to another one', async ({ app }) => {
      await app.boot('/tabs/league');
      const row = app.active().locator('ion-item-sliding', { hasText: 'City Classic' });
      await swipeDelete(row);
      const alert = app.page.locator('ion-alert');
      await expect(alert).toContainText('What should happen to them?');
      await alert.getByRole('button', { name: 'Move to another event' }).click();
      await alert.getByRole('radio', { name: 'Monday Night League' }).click();
      const target = app.active().locator('ion-item-sliding', { hasText: 'Monday Night League' });
      const games = target.locator('.number', { hasText: 'Games' }).locator('.value');
      const before = Number(await games.textContent());
      await alert.getByRole('button', { name: 'Move and delete' }).click();

      await expect(row).toHaveCount(0);
      expect(Number(await games.textContent())).toBeGreaterThan(before);

      // and it stays gone
      await app.page.reload();
      await expect(target).toBeVisible();
      await expect(row).toHaveCount(0);
    });

    test('deletes the opened league from its menu and closes it', async ({ app }) => {
      await app.boot('/tabs/league');
      const league = new LeaguePage(app.page);
      await league.openFirstLeague();
      await league.openAction('Delete event');
      const alert = app.page.locator('ion-alert');
      await alert.getByRole('button', { name: 'Move to practice' }).click();

      await expect(app.page.locator('ion-modal.show-modal')).toHaveCount(0);
      await expect(app.active().locator('ion-item-sliding', { hasText: 'Monday Night League' })).toHaveCount(0);
    });

    test('moves the games of a deleted league to practice', async ({ app }) => {
      await app.boot('/tabs/league');
      const row = app.active().locator('ion-item-sliding', { hasText: 'City Classic' });
      const practice = app.active().locator('.sliding', { hasText: 'Practice' }).locator('.number', { hasText: 'Games' }).locator('.value');
      const before = Number(await practice.textContent());
      await swipeDelete(row);
      await app.page.locator('ion-alert').getByRole('button', { name: 'Move to practice' }).click();

      await expect(row).toHaveCount(0);
      expect(Number(await practice.textContent())).toBeGreaterThan(before);
    });
  });

  test('shows the empty state when there are no games', async ({ app }) => {
    await app.boot('/tabs/league', { seed: 'empty' });

    await expect(app.active().getByText('Start playing a few games to see your leagues here!')).toBeVisible();
  });
});

import { test, expect, type AppHarness } from './lib/app';
import { settle } from '../screenshots/lib/stabilize';
import { AddGamePage } from '../screenshots/pages/add-game.page';
import { makePinDraft } from '../screenshots/fixtures-data/drafts';
import { firstBall, op, sp, X } from '../screenshots/lib/scoring';
import REAL_BALLS from '../screenshots/fixtures-data/real-balls.json';

/**
 * The pin-by-pin scoring deck is the app's headline feature, so it gets the
 * deepest e2e coverage: toggling into it, playing a full game through the deck,
 * persisting it, and restoring an in-progress draft.
 */
test.describe('add game — pin input', () => {
  test('toggles between grid mode and the pin deck', async ({ app }) => {
    // The seed defaults pinInputMode to "false", so we start in grid mode.
    await app.boot('/tabs/add');
    await expect(app.page.locator('app-pin-input')).toHaveCount(0);
    await expect(app.active().locator('.grid-container ion-input').first()).toBeVisible();

    await new AddGamePage(app.page).enablePinInput();

    await expect(app.page.locator('app-pin-input')).toBeVisible();
  });

  test('plays a full game on the pin deck, saves it, and it appears in history', async ({ app }) => {
    await app.boot('/tabs/add', { seed: 'empty', extraLocal: { pinInputMode: 'true' } });
    await expect(app.page.locator('app-pin-input')).toBeVisible();

    // Gutter a complete game (total 0 — deterministic and alert-free), then save.
    const addGame = new AddGamePage(app.page);
    await addGame.recordGutterGame();
    expect(await addGame.isGameComplete()).toBe(true);
    await addGame.saveSingleGame();

    // The saved game shows up in history as the only game, scoring 0. Scope to
    // the active page: the now-hidden Add tab keeps its own accordion in the DOM.
    await app.tapTab('history');
    await expect(app.active().locator('ion-accordion')).toHaveCount(1);
    await expect(app.active().locator('.score-text').first()).toHaveText('0');
  });

  test('carries the selected ball over per throw index and stamps it on saved throws', async ({ app }) => {
    await app.boot('/tabs/add', { seed: 'rich', extraLocal: { pinInputMode: 'true' } });
    const pinInput = app.page.locator('app-pin-input');
    await expect(pinInput).toBeVisible();

    const thumb = pinInput.locator('.ball-selector-corner img.selected-ball-thumb');
    const gutterThrow = async () => {
      await pinInput.locator('.shortcut-btn', { hasText: /^\s*-\s*$/ }).click();
      await settle(app.page, 250);
    };

    // Frame 1: strike ball A on throw 1; frame 2 throw 2: spare ball B.
    const ballA = await pickArsenalBall(app, 0);
    const srcA = await thumb.getAttribute('src');
    await gutterThrow(); // F1 T1
    // The very first throw 2 has no ball of its own yet, so it borrows A.
    await expect(thumb).toHaveAttribute('src', srcA!);
    await gutterThrow(); // F1 T2
    await gutterThrow(); // F2 T1
    const ballB = await pickArsenalBall(app, 1);
    const srcB = await thumb.getAttribute('src');
    expect(srcB).not.toBe(srcA);
    await gutterThrow(); // F2 T2

    // From here on, throw 1 defaults to A and throw 2 defaults to B.
    await expect(thumb).toHaveAttribute('src', srcA!); // F3 T1
    await gutterThrow();
    await expect(thumb).toHaveAttribute('src', srcB!); // F3 T2

    // Finish and save, then check the persisted game: every throw carries its
    // ball, first throws stamped with A, second throws with B (frame 1's second
    // throw borrowed A before B existed).
    const addGame = new AddGamePage(app.page);
    await addGame.recordGutterGame();
    await addGame.saveSingleGame();

    // The rich seed pre-loads games, so grab the one we just saved: the newest.
    const games = await readSavedGames(app);
    const saved = games.reduce((a, b) => (a.date > b.date ? a : b));
    const frames = saved.frames as { throws: { ball?: { name: string } }[] }[];
    expect(frames[0].throws.map((t) => t.ball?.name)).toEqual([ballA, ballA]);
    for (const frame of frames.slice(1)) {
      expect(frame.throws[0].ball?.name).toBe(ballA);
      for (const bonus of frame.throws.slice(1)) {
        expect(bonus.ball?.name).toBe(ballB);
      }
    }
  });

  test('keeps pins tapped but not confirmed when the mobile sheet is put away', async ({ app }) => {
    test.skip(test.info().project.name !== 'mobile', 'only the phone layout shows the deck as a sheet');
    await app.boot('/tabs/add', { seed: 'empty', extraLocal: { pinInputMode: 'true', 'pin-input-mode': 'hit' } });
    const deck = app.page.locator('app-pin-input');
    const pin = (n: number) => deck.locator('ion-button.pin', { hasText: new RegExp(`^\\s*${n}\\s*$`) });

    await app.active().locator('.score-throw').first().click();
    await deck.waitFor({ state: 'visible' });
    await pin(4).click();
    await pin(9).click();

    // A tap outside the deck puts the sheet away; the score cell brings it back on the same throw.
    await app.active().locator('.middle.frame').nth(7).click();
    await expect(deck).toBeHidden();
    await app.active().locator('.score-throw').first().click();
    await deck.waitFor({ state: 'visible' });

    await expect(pin(4)).not.toHaveClass(/active/);
    await expect(pin(9)).not.toHaveClass(/active/);
    await expect(pin(1)).toHaveClass(/active/);
    await expect(deck.locator('.throw-outcome')).toContainText('2 down');
  });

  test('restores an in-progress pin-mode draft', async ({ app }) => {
    const draft = makePinDraft([X(), sp([7, 10]), op([10])], firstBall([10]));
    await app.boot('/tabs/add', { seed: 'empty', extraLocal: { bowling_game_draft: draft } });

    await new AddGamePage(app.page).resumeDraft();

    // Restored, thrown balls render mini pin-decks in the score grid; a fresh
    // game has none.
    await expect(app.page.locator('app-pin-input')).toBeVisible();
    expect(await app.active().locator('.grid-container app-pin-deck').count()).toBeGreaterThan(0);
  });
});

test.describe('add game — ball select', () => {
  // 8 balls × 4 weights: far more than fit on a phone.
  const bigArsenal = (REAL_BALLS as unknown as { ball_id: string }[]).flatMap((ball) =>
    [12, 13, 14, 15].map((weight) => [`arsenal_${ball.ball_id}_${weight}`, { ...ball, core_weight: String(weight) }] as [string, unknown]),
  );

  test('a long arsenal scrolls inside the select instead of growing it past the screen (#766)', async ({ app }) => {
    await app.page.setViewportSize({ width: 390, height: 844 });
    await app.boot('/tabs/add', { extraLocal: { pinInputMode: 'true' }, extraIdb: bigArsenal });
    await app.page.locator('app-pin-input .ball-selector-corner ion-button').click();
    const modal = app.page.locator('ion-modal.show-modal').last();
    await modal.locator('ion-item').first().waitFor({ state: 'visible' });
    await settle(app.page, 400);

    // The OK button stays on screen…
    await expect(modal.locator('ion-button', { hasText: 'OK' })).toBeInViewport();
    // …and the last ball is reached by scrolling the list, not the page.
    const last = modal.locator('ion-item').last();
    await expect(last).not.toBeInViewport();
    await modal.locator('ion-content').evaluate(async (content: HTMLIonContentElement) => content.scrollToBottom(0));
    await expect(last).toBeInViewport();
  });

  test('with no arsenal, the pin deck opens the all-balls picker as a card, not full screen (#766)', async ({ app }) => {
    await app.boot('/tabs/add', { seed: 'empty', mockApi: 'balls', extraLocal: { pinInputMode: 'true' } });
    await app.page.locator('app-pin-input .ball-selector-corner ion-button').last().click();

    await expect(app.page.locator('ion-modal.show-modal').last()).toHaveClass(/modal-card/);
  });
});

/**
 * Open the pin deck's corner ball selector and pick the arsenal ball at `index`.
 * Returns the ball's plain name (the "<weight>lbs" suffix of the list label stripped),
 * which is what gets stored on each throw.
 */
async function pickArsenalBall(app: AppHarness, index: number): Promise<string> {
  await app.page.locator('app-pin-input .ball-selector-corner ion-button').click();
  const modal = app.page.locator('ion-modal.show-modal').last();
  await modal.locator('ion-item ion-checkbox').first().waitFor({ state: 'visible' });
  const label = await modal.locator('ion-item h2').nth(index).innerText();
  await modal.locator('ion-item ion-checkbox').nth(index).click();
  await settle(app.page, 200);
  await modal.locator('ion-button', { hasText: 'OK' }).click();
  await settle(app.page, 400);
  return label.replace(/\s+\d+(\.\d+)?lbs$/, '');
}

/** Read all persisted games straight from the app's Ionic Storage IndexedDB. */
async function readSavedGames(app: AppHarness): Promise<Record<string, any>[]> {
  return app.page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('_ionicstorage', 1);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const entries = await new Promise<[string, any][]>((resolve, reject) => {
      const tx = db.transaction('_ionickv', 'readonly');
      const store = tx.objectStore('_ionickv');
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      tx.oncomplete = () => resolve(keysReq.result.map((k, i) => [String(k), valsReq.result[i]]));
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return entries.filter(([key]) => key.startsWith('game')).map(([, game]) => game);
  });
}

test.describe('add game — desktop deck', () => {
  test('a series has one deck under the games, and it enters into the game on screen', async ({ app }) => {
    test.skip(test.info().project.name === 'mobile', 'phones show the deck as a sheet');
    await app.boot('/tabs/add', { extraLocal: { pinInputMode: 'true' } });
    await new AddGamePage(app.page).selectMode('3-Series');

    await expect(app.page.locator('app-pin-input')).toHaveCount(1);
    await expect(app.page.locator('app-game app-pin-input')).toHaveCount(0);

    await app.active().locator('.game-line', { hasText: 'Game 2' }).click();
    await app.page.locator('app-pin-input .confirm-btn').click();

    const firstThrow = (game: number) => app.active().locator('app-game').nth(game).locator('.score-throw ion-input').first();
    await expect(firstThrow(1)).toHaveJSProperty('value', 'X');
    await expect(firstThrow(0)).toHaveJSProperty('value', '');
  });
});

test.describe('add game — series mode', () => {
  test('switches to a 3-game series', async ({ app }) => {
    await app.boot('/tabs/add');

    await new AddGamePage(app.page).selectMode('3-Series');

    // The game on screen gets the grid; the other two fold into one line each.
    await expect(app.active().locator('.game-line:visible')).toHaveCount(2);
    const bars = app.active().locator('ion-footer .score-bar-head');
    await expect(bars.nth(0)).toHaveText(/Game 1\s*0\s*max 300/);
    await expect(bars.nth(1)).toHaveText(/Series\s*0\s*max 900/);
    await expect(app.active().locator('ion-footer ion-button', { hasText: 'Save series' })).toBeVisible();
  });
});

test.describe('add game — switching games in a series', () => {
  test("tapping another game's line puts that game on screen", async ({ app }) => {
    await app.boot('/tabs/add');
    await new AddGamePage(app.page).selectMode('3-Series');

    await app.active().locator('.game-line', { hasText: 'Game 3' }).click();

    await expect(app.active().locator('.game-line-label:visible')).toHaveText(['Game 1', 'Game 2']);
    await expect(app.active().locator('app-game:visible')).toHaveCount(1);
  });
});

test.describe('add game — details', () => {
  test('the details line shows what is set and opens the sheet', async ({ app }) => {
    await app.boot('/tabs/add');
    const line = app.active().locator('.details-line');
    await expect(line.locator('.details-pattern')).toHaveText('No pattern');
    await expect(line.locator('.details-ball')).toHaveText('Add ball');
    await expect(line.locator('.details-note')).toHaveCount(0);

    await line.click();
    const sheet = app.page.locator('ion-modal.details-modal');
    await expect(sheet.locator('ion-title')).toHaveText('Game details');
    await sheet.locator('ion-textarea textarea').fill('lanes dry');
    await app.page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await expect(line.locator('.details-note')).toBeVisible();
  });

  test('shows the picked balls as a stack of thumbnails', async ({ app }) => {
    await app.boot('/tabs/add', { seed: 'rich' });
    const line = app.active().locator('.details-line');
    await line.click();
    const sheet = app.page.locator('ion-modal.details-modal');
    await sheet.locator('ion-item.ball-selector').click();

    const picker = app.page.locator('ion-modal.show-modal').last();
    const checkboxes = picker.locator('ion-item ion-checkbox');
    await checkboxes.first().waitFor({ state: 'visible' });
    for (let i = 0; i < 5; i++) await checkboxes.nth(i).click();
    await picker.locator('ion-button', { hasText: 'OK' }).click();
    await settle(app.page, 400);
    await app.page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await expect(line.locator('.details-balls img')).toHaveCount(5);
    await expect(line.locator('.details-ball')).toHaveCount(0);
  });

  test("in a series, each game's line opens that game's sheet", async ({ app }) => {
    await app.boot('/tabs/add');
    await new AddGamePage(app.page).selectMode('3-Series');
    await app.active().locator('.game-line', { hasText: 'Game 2' }).click();

    const lines = app.active().locator('.details-line');
    await lines.nth(1).click();
    const open = app.page.locator('ion-modal.details-modal.show-modal');
    await expect(open).toHaveCount(1);
    await open.locator('ion-textarea textarea').fill('second game');
    await app.page.keyboard.press('Escape');
    await expect(open).toHaveCount(0);

    await expect(lines.nth(1).locator('.details-note')).toBeVisible();
    await expect(lines.nth(0).locator('.details-note')).toHaveCount(0);
  });
});

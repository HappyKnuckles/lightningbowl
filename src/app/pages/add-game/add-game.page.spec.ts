import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { GamesStore } from 'src/app/core/stores/games.store';
import { numberArraysToFrames } from 'src/app/core/utils/game-utils/frame.utils';
import { makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';

import { AddGamePage } from './add-game.page';

const mockGamesStore = {
  games: vi.fn().mockReturnValue([]),
  saveGameToLocalStorage: vi.fn().mockReturnValue(Promise.resolve()),
};

describe('AddGamePage', () => {
  let component: AddGamePage;
  let fixture: ComponentFixture<AddGamePage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AddGamePage],
      providers: [{ provide: GamesStore, useValue: mockGamesStore }],
    }).compileComponents();

    fixture = TestBed.createComponent(AddGamePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('pin input sheet', () => {
    /**
     * A page tap landing on something nested inside `container` (a tag name or a
     * `.class`), the way a real tap hits a child of the element that matters.
     */
    const tapOn = (container: string): void => {
      const isClass = container.startsWith('.');
      const parent = document.createElement(isClass ? 'div' : container);
      if (isClass) parent.classList.add(container.slice(1));

      const target = document.createElement('span');
      parent.appendChild(target);

      component.onPageTap({ target } as unknown as MouseEvent);
    };

    it('starts closed', () => {
      expect(component.pinSheetOpen()).toBe(false);
    });

    it('opens on a reachable score cell and remembers the game tapped', () => {
      component.onScoreCellClick({ frameIndex: 0, throwIndex: 0 }, 0);

      expect(component.pinSheetOpen()).toBe(true);
      expect(component.getCurrentFrameIndex(0)).toBe(0);
      expect(component.getCurrentThrowIndex(0)).toBe(0);
    });

    it('stays shut for a cell the frame has not reached yet', () => {
      component.onScoreCellClick({ frameIndex: 0, throwIndex: 1 }, 0);

      expect(component.pinSheetOpen()).toBe(false);
    });

    it('stays shut in classic grid mode', () => {
      component.isPinInputMode.set(false);

      component.onScoreCellClick({ frameIndex: 0, throwIndex: 0 }, 0);

      expect(component.pinSheetOpen()).toBe(false);
    });

    it('moves the current throw to the cell that was tapped', () => {
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3] }, 0);
      component.onScoreCellClick({ frameIndex: 0, throwIndex: 1 }, 0);

      expect(component.pinSheetOpen()).toBe(true);
      expect(component.getCurrentFrameIndex(0)).toBe(0);
      expect(component.getCurrentThrowIndex(0)).toBe(1);
    });

    it('closes when the finished game leaves nothing to throw', () => {
      component.pinSheetOpen.set(true);
      vi.spyOn(component, 'isGameComplete').mockReturnValue(true);

      component.onPinThrowConfirmed({ pinsKnockedDown: [] }, 0);

      expect(component.pinSheetOpen()).toBe(false);
    });

    it('stays up between throws of an unfinished game', () => {
      component.pinSheetOpen.set(true);

      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3, 4, 5] }, 0);

      expect(component.pinSheetOpen()).toBe(true);
    });

    it('closes when the user taps elsewhere on the page', () => {
      component.pinSheetOpen.set(true);

      tapOn('.some-other-control');

      expect(component.pinSheetOpen()).toBe(false);
    });

    it('ignores taps inside the deck itself', () => {
      component.pinSheetOpen.set(true);

      tapOn('app-pin-input');

      expect(component.pinSheetOpen()).toBe(true);
    });

    it('ignores taps on a score cell, which opens the sheet on its own', () => {
      component.pinSheetOpen.set(true);

      tapOn('.score-throw');

      expect(component.pinSheetOpen()).toBe(true);
    });

    it('ignores taps on the rack under a score cell, which belongs to the cell', () => {
      component.pinSheetOpen.set(true);

      tapOn('.score-throw-rack');

      expect(component.pinSheetOpen()).toBe(true);
    });

    it('does nothing on a tap while the sheet is already down', () => {
      tapOn('.some-other-control');

      expect(component.pinSheetOpen()).toBe(false);
    });

    it('keeps pins tapped but not confirmed while the sheet is put away', () => {
      component.onPinSheetSelectionChange([4, 9]);
      component.pinSheetOpen.set(false);
      component.pinSheetOpen.set(true);

      expect(component.pinSheetSelection()).toEqual([4, 9]);
    });

    it('starts the next throw with nothing tapped', () => {
      component.onPinSheetSelectionChange([1, 2, 3]);
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3] }, 0);

      expect(component.pinSheetSelection()).toEqual([]);
    });

    it('gives a draft back when the user returns to its throw', () => {
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3] }, 0);
      component.onPinSheetSelectionChange([4]);
      component.onScoreCellClick({ frameIndex: 0, throwIndex: 0 }, 0);

      expect(component.pinSheetSelection()).toEqual([]);

      component.onScoreCellClick({ frameIndex: 0, throwIndex: 1 }, 0);

      expect(component.pinSheetSelection()).toEqual([4]);
    });

    it('closes when the series switches to another game', () => {
      component.gameCount.set(3);
      component.pinSheetOpen.set(true);

      component.selectGame(1);

      expect(component.pinSheetOpen()).toBe(false);
    });
  });

  describe('openGameIndex', () => {
    it('is the selected game of the series', () => {
      component.gameCount.set(3);
      component.selectGame(2);

      expect(component.gameVms()).toHaveLength(3);
      expect(component.openGameIndex()).toBe(2);
    });

    it('is saved with the draft when only the game on screen changes', () => {
      component.gameCount.set(3);
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3] }, 0);
      fixture.detectChanges();

      component.selectGame(1);
      fixture.detectChanges();

      const drafts = TestBed.inject(GameDraftService);
      expect(drafts.load()?.gameIndex).toBe(1);
      drafts.clear();
    });

    it('falls back to the first game when the new mode has fewer games', () => {
      component.gameCount.set(5);
      component.selectGame(4);
      component.gameCount.set(3);

      expect(component.openGameIndex()).toBe(0);
    });
  });

  describe('onBallsChange', () => {
    it('switches the game to one selection and drops its per-throw balls', () => {
      const frames = [makeFrame(0, [makeThrow(0, [], { ball: { name: 'Phaze II' } })]), ...makeFrames().slice(1)];
      component.games.update((games) => games.map((g, i) => (i === 0 ? makeGame({ frames, ballTracking: 'throw' }) : g)));

      component.onBallsChange([{ name: 'Hammer', weight: '15' }], 0);

      const game = component.games()[0];
      expect(game).toMatchObject({ balls: [{ name: 'Hammer', weight: '15' }], ballTracking: 'game' });
      expect(game.frames[0].throws[0].ball).toBeUndefined();
      expect(game.frames[0].throws[0].value).toBe(10);
    });

    it('leaves a game with nothing picked to follow the default ball mode', () => {
      component.onBallsChange([], 0);

      expect(component.games()[0].ballTracking).toBeUndefined();
    });
  });

  describe('game lines', () => {
    it('show each game as scoresheet marks once it has a ball in', () => {
      component.gameCount.set(3);
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3, 4, 5, 6, 7] }, 1);

      expect(component.gameVms().map((vm) => vm.marks)).toEqual(['', '7', '']);
    });

    it('write strikes, spares and misses like the score grid, and list every ball of the tenth frame', () => {
      const frames = numberArraysToFrames([[10], [8, 2], [9, 0], [10], [9, 1], [6, 1], [10], [10], [10], [0, 10, 10]]);
      component.games.update((games) => games.map((game, i) => (i === 0 ? { ...game, frames } : game)));

      expect(component.gameVms()[0].marks).toBe('X 8/ 9– X 9/ 61 X X X –/X');
    });
  });

  describe('bottom bar', () => {
    it('saves a single game or a series', () => {
      expect(component.saveLabel()).toBe('Save game');

      component.gameCount.set(3);

      expect(component.saveLabel()).toBe('Save series');
    });

    it("sums the series' games for its score and max", () => {
      component.gameCount.set(3);
      component.totalScores.set([100, 90, 80, ...Array(16).fill(0)]);
      component.maxScores.set([100, 245, 300, ...Array(16).fill(300)]);

      expect(component.seriesCurrentScore()).toBe(270);
      expect(component.seriesMaxscore()).toBe(645);
    });
  });

  describe('score bars', () => {
    it('a single game has one bar out of 300, with its max while it can still change', () => {
      component.totalScores.set([117, ...Array(18).fill(0)]);
      component.maxScores.set([249, ...Array(18).fill(300)]);

      expect(component.scoreBars()).toEqual([{ label: 'Game', score: 117, reachable: 249, full: 300, max: 249 }]);
    });

    it('drops the max once the game is finished', () => {
      component.totalScores.set([213, ...Array(18).fill(0)]);
      component.maxScores.set([213, ...Array(18).fill(300)]);

      expect(component.scoreBars()[0].max).toBeNull();
    });

    it('a series has a bar for the open game and one for the series, out of 300 per game', () => {
      component.gameCount.set(3);
      component.selectGame(1);
      component.totalScores.set([184, 77, 0, ...Array(16).fill(0)]);
      component.maxScores.set([184, 247, 300, ...Array(16).fill(300)]);

      expect(component.scoreBars()).toEqual([
        { label: 'Game 2', score: 77, reachable: 247, full: 300, max: 247 },
        { label: 'Series', score: 261, reachable: 731, full: 900, max: 731 },
      ]);
    });

    it('clears a single game straight away', async () => {
      const clear = vi.spyOn(component, 'clearFrames');

      await component.onClearClick();

      expect(clear).toHaveBeenCalledWith();
    });
  });
});

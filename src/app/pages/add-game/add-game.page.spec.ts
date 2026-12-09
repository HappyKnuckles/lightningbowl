import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SegmentCustomEvent } from '@ionic/angular/lazy';
import { vi } from 'vitest';

import { GamesStore } from 'src/app/core/stores/games.store';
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

      tapOn('.score-cell');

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
      component.pinSheetOpen.set(true);

      component.onSegmentChange({ detail: { value: 'Game 2' } } as SegmentCustomEvent);

      expect(component.pinSheetOpen()).toBe(false);
    });
  });

  describe('game details accordion', () => {
    it('is shared by every game in the series', () => {
      component.detailsOpen.set(true);
      fixture.detectChanges();

      const games = component.gameComponents.toArray();
      expect(games.length).toBeGreaterThan(0);
      games.forEach((game) => expect(game.detailsOpen()).toBe(true));
    });

    it('picks up a toggle from any single game', () => {
      component.gameComponents.first.detailsOpen.set(true);

      expect(component.detailsOpen()).toBe(true);
    });

    it('stays as it was when the series switches to another game', () => {
      component.detailsOpen.set(true);

      component.onSegmentChange({ detail: { value: 'Game 2' } } as SegmentCustomEvent);

      expect(component.detailsOpen()).toBe(true);
    });
  });

  describe('activeSegmentIndex', () => {
    it('is the position of the selected segment', () => {
      component.segments.set(['Game 1', 'Game 2', 'Game 3']);
      component.onSegmentChange({ detail: { value: 'Game 3' } } as SegmentCustomEvent);

      expect(component.activeSegmentIndex()).toBe(2);
    });

    it('falls back to the first game when the segment is unknown', () => {
      component.segments.set(['Game 1', 'Game 2']);
      component.onSegmentChange({ detail: { value: 'Game 9' } } as SegmentCustomEvent);

      expect(component.activeSegmentIndex()).toBe(0);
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

  describe('mode switch', () => {
    it('shows on a fresh session', () => {
      expect(component.showModeSwitch()).toBe(true);
    });

    it('goes away once the first ball is in', () => {
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3] }, 0);

      expect(component.showModeSwitch()).toBe(false);
    });

    it('turns the page into a series with a tab per game', () => {
      component.onModeChange({ detail: { value: '3-Series' } } as SegmentCustomEvent);

      expect(component.selectedMode()).toBe('3-Series');
      expect(component.segments()).toEqual(['Game 1', 'Game 2', 'Game 3']);
    });

    it('falls back to the first game when the series shrinks under the one on screen', () => {
      component.onModeChange({ detail: { value: '4-Series' } } as SegmentCustomEvent);
      component.onSegmentChange({ detail: { value: 'Game 4' } } as SegmentCustomEvent);

      component.onModeChange({ detail: { value: '3-Series' } } as SegmentCustomEvent);

      expect(component.selectedSegment()).toBe('Game 1');
    });
  });

  describe('game tabs', () => {
    it('add the score once a game has one', () => {
      component.onModeChange({ detail: { value: '3-Series' } } as SegmentCustomEvent);
      component.onPinThrowConfirmed({ pinsKnockedDown: [1, 2, 3, 4, 5, 6, 7] }, 1);

      expect(component.gameVms().map((vm) => vm.label)).toEqual(['Game 1', 'Game 2 · 7', 'Game 3']);
    });
  });

  describe('Clear', () => {
    it('clears a single game straight away', async () => {
      const clear = vi.spyOn(component, 'clearFrames');

      await component.onClearClick();

      expect(clear).toHaveBeenCalledWith();
    });
  });

  describe('Save in the header', () => {
    const asPhone = () => Object.assign(component, { sheetPinInput: true });

    it('stands in for the bar while the pin sheet covers it', () => {
      asPhone();
      component.pinSheetOpen.set(true);

      expect(component.saveInHeader()).toBe(true);
    });

    it('leaves the header to the Pins toggle once the sheet is down', () => {
      asPhone();
      component.pinSheetOpen.set(false);

      expect(component.saveInHeader()).toBe(false);
    });

    it('never shows where the deck sits inline', () => {
      component.pinSheetOpen.set(true);

      expect(component.saveInHeader()).toBe(false);
    });
  });
});

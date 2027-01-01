import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController, IonModal } from '@ionic/angular/lazy';

import { GameEditService } from 'src/app/core/services/game-edit/game-edit.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import { GameListComponent } from './game-list.component';
import { makeBall, makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';
import { BALL_PLACEHOLDER_IMAGE } from 'src/app/core/utils/ball-utils/ball-image.utils';
import { vi } from 'vitest';

const mockGamesStore = {
  games: vi.fn().mockReturnValue([]),
  deleteGame: vi.fn().mockReturnValue(Promise.resolve()),
  saveGameToLocalStorage: vi.fn().mockReturnValue(Promise.resolve()),
  saveGamesToLocalStorage: vi.fn().mockReturnValue(Promise.resolve()),
  updateGamesInMemory: vi.fn(),
};

const mockBallsStore = {
  allBalls: vi.fn().mockReturnValue([]),
  arsenal: vi.fn().mockReturnValue([]),
  knownBalls: vi.fn().mockReturnValue([]),
};

const mockSettingsStore = {
  pinInputMode: vi.fn().mockReturnValue(true),
};

const mockPatternsStore = {
  myPatterns: vi.fn().mockReturnValue([]),
  rememberPatterns: vi.fn().mockResolvedValue(undefined),
};

const mockLeaguesStore = {
  leagues: vi.fn().mockReturnValue([]),
  leagueList: vi.fn().mockReturnValue([]),
  leaguesByName: vi.fn().mockReturnValue(new Map()),
};

describe('GameListComponent', () => {
  let component: GameListComponent;
  let fixture: ComponentFixture<GameListComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GameListComponent],
      providers: [
        { provide: GamesStore, useValue: mockGamesStore },
        { provide: BallsStore, useValue: mockBallsStore },
        { provide: SettingsStore, useValue: mockSettingsStore },
        { provide: PatternsStore, useValue: mockPatternsStore },
        { provide: LeaguesStore, useValue: mockLeaguesStore },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GameListComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('games', []);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it("shows each month's average game on its divider", () => {
    fixture.componentRef.setInput('games', [
      makeGame({ gameId: 'a', date: new Date(2026, 10, 20).getTime(), totalScore: 200 }),
      makeGame({ gameId: 'b', date: new Date(2026, 10, 10).getTime(), totalScore: 181 }),
      makeGame({ gameId: 'c', date: new Date(2026, 9, 5).getTime(), totalScore: 150 }),
    ]);

    const months = component.displayRows().filter((row) => row.kind === 'month');

    expect(months.map((row) => [row.count, row.avg])).toEqual([
      [2, 191],
      [1, 150],
    ]);
  });

  it('shows scratch and handicap scores of the games and the series total', () => {
    const rule = { basis: 220, percentage: 90, startingAverage: 200 };
    const leagues = new Map([['Thursday', { name: 'Thursday', type: 'league', seasons: [], createdAt: 0, handicap: rule }]]);
    const date = new Date(2026, 10, 20, 20).getTime();
    const games = [180, 210].map((totalScore, i) =>
      makeGame({ gameId: `g${i}`, league: 'Thursday', seriesId: 's', date: date + i * 1000, totalScore }),
    );
    mockGamesStore.games.mockReturnValue(games);
    mockLeaguesStore.leaguesByName.mockReturnValue(leagues);
    fixture = TestBed.createComponent(GameListComponent);
    fixture.componentRef.setInput('games', [...games, makeGame({ gameId: 'practice', date: date - 86400000, totalScore: 150 })]);
    fixture.componentInstance.loadedCount.set(25);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const texts = (selector: string) => [...element.querySelectorAll(selector)].map((node) => node.textContent?.trim());

    expect(texts('.series-columns.labels .score-col')).toEqual(['Scratch', 'Hcp +18']);
    expect(texts('.score-hcp')).toEqual(['198', '228']);
    expect(texts('.series-columns.totals .score-col')).toEqual(['390', '426']);
    expect(texts('.score-text')).toEqual(['180', '210', '150']);
    mockGamesStore.games.mockReturnValue([]);
    mockLeaguesStore.leaguesByName.mockReturnValue(new Map());
  });

  describe('ball thumbnails', () => {
    it('shows the first three balls on the closed row with a count of the rest, and every ball when open', () => {
      mockBallsStore.knownBalls.mockReturnValue([makeBall({ ball_name: 'Phaze II', core_weight: '15', thumbnail_image: '/balls/phaze.png' })]);
      fixture.componentRef.setInput('games', [
        makeGame({ gameId: 'g1', balls: ['Phaze II', 'Frenzy', 'Zen', 'Ion'].map((name) => ({ name, weight: '15' })) }),
      ]);

      const vm = component.ballVms()['g1'];

      expect(vm.thumbs.map((ball) => ball.label)).toEqual(['Phaze II 15lbs', 'Frenzy 15lbs', 'Zen 15lbs']);
      expect(vm.moreThumbs).toBe(1);
      expect(vm.balls).toHaveLength(4);
      expect(vm.balls[0].src).toContain('/balls/phaze.png');
      expect(vm.balls[1].src).toBe(BALL_PLACEHOLDER_IMAGE);
      mockBallsStore.knownBalls.mockReturnValue([]);
    });

    it('puts the most thrown ball first when balls are tracked per throw', () => {
      const throwWith = (frameIndex: number, name: string) => makeFrame(frameIndex, [makeThrow(0, [], { ball: { name, weight: '15' } })]);
      fixture.componentRef.setInput('games', [
        makeGame({
          gameId: 'g1',
          ballTracking: 'throw',
          frames: [throwWith(0, 'Spare Ball'), throwWith(1, 'Phaze II'), throwWith(2, 'Phaze II'), ...makeFrames().slice(3)],
        }),
      ]);

      expect(component.ballVms()['g1'].balls.map((ball) => ball.label)).toEqual(['Phaze II 15lbs', 'Spare Ball 15lbs']);
    });
  });

  describe('game-level ball selection', () => {
    const modal = { dismiss: vi.fn() } as unknown as IonModal;
    const throwTrackedGame = () =>
      makeGame({
        gameId: 'g1',
        isPinMode: false,
        ballTracking: 'throw',
        frames: [makeFrame(0, [makeThrow(0, [], { ball: { name: 'Phaze II' } })]), ...makeFrames().slice(1)],
      });

    /** Answers the replace prompt with the given role and returns the `create` spy. */
    const answerPrompt = (role: 'confirm' | 'cancel') => {
      const alert = { present: vi.fn().mockResolvedValue(undefined), onDidDismiss: vi.fn().mockResolvedValue({ role }) };
      return vi.spyOn(TestBed.inject(AlertController), 'create').mockResolvedValue(alert as never);
    };

    it('applies the selection without asking when no throw carries a ball', async () => {
      const create = answerPrompt('cancel');
      const game = makeGame({ gameId: 'g1' });

      expect(await component.onBallSelect([{ name: 'Hammer', weight: '15' }], game, modal)).toBe(true);

      expect(create).not.toHaveBeenCalled();
      expect(game).toMatchObject({ balls: [{ name: 'Hammer', weight: '15' }], ballTracking: 'game' });
    });

    it('replaces the per-throw balls once confirmed', async () => {
      answerPrompt('confirm');
      const game = throwTrackedGame();

      expect(await component.onBallSelect([{ name: 'Hammer', weight: '15' }], game, modal)).toBe(true);

      expect(game).toMatchObject({ balls: [{ name: 'Hammer', weight: '15' }], ballTracking: 'game' });
      expect(game.frames[0].throws[0].ball).toBeUndefined();
    });

    it('keeps the game per-throw when the prompt is cancelled', async () => {
      answerPrompt('cancel');
      const game = throwTrackedGame();

      expect(await component.onBallSelect([{ name: 'Hammer', weight: '15' }], game, modal)).toBe(false);

      expect(game.ballTracking).toBe('throw');
      expect(game.balls).toBeUndefined();
      expect(game.frames[0].throws[0].ball).toEqual({ name: 'Phaze II' });
    });
  });

  describe('editing the league', () => {
    type SeriesRow = Parameters<GameListComponent['toggleSeriesEdit']>[0];
    const series = (): SeriesRow => {
      const games = [1, 2, 3].map((n) =>
        makeGame({ gameId: `g${n}`, isSeries: true, seriesId: 's1', league: 'Monday Night League', patterns: ['Badger'] }),
      );
      return { kind: 'series', id: 'series-g1', games, count: 3, total: 600, avg: 200, firstNumber: 1, lastNumber: 3 };
    };

    beforeEach(() => vi.clearAllMocks());

    it("keeps a series' new league and patterns as a draft, leaving the games where they are until Save", () => {
      const row = series();
      component.toggleSeriesEdit(row);

      component.onSeriesLeagueChanged('City Classic');
      component.onSeriesPatternsChanged(['Cheetah']);

      expect(component.seriesDraft()).toEqual({ rowId: 'series-g1', league: 'City Classic', patterns: ['Cheetah'] });
      expect(mockGamesStore.updateGamesInMemory).not.toHaveBeenCalled();
      expect(row.games.map((g) => g.league)).toEqual(['Monday Night League', 'Monday Night League', 'Monday Night League']);
    });

    it('saves the draft to the whole series and closes the edit', async () => {
      const save = vi.spyOn(fixture.debugElement.injector.get(GameEditService), 'saveSeriesFields').mockResolvedValue();
      const row = series();
      component.toggleSeriesEdit(row);
      component.onSeriesLeagueChanged('City Classic');

      await component.saveSeriesEdit(row);

      expect(save).toHaveBeenCalledWith(row.games[0], 'City Classic', ['Badger']);
      expect(component.editingSeriesId()).toBeNull();
    });

    it('drops the draft on cancel, without saving anything', () => {
      const save = vi.spyOn(fixture.debugElement.injector.get(GameEditService), 'saveSeriesFields');
      component.toggleSeriesEdit(series());
      component.onSeriesLeagueChanged('City Classic');

      component.cancelSeriesEdit();

      expect(component.seriesDraft()).toBeNull();
      expect(save).not.toHaveBeenCalled();
    });

    it('changes only the edited game when its league is picked, not the store', () => {
      const game = makeGame({ gameId: 'g9', league: 'Monday Night League' });

      component.onEditLeagueChanged(game, 'City Classic');

      expect(game.league).toBe('City Classic');
      expect(mockGamesStore.updateGamesInMemory).not.toHaveBeenCalled();
    });
  });

  describe('saving a lone series game with a new league', () => {
    const answer = (role: 'confirm' | 'cancel') => {
      const alert = { present: vi.fn().mockResolvedValue(undefined), onDidDismiss: vi.fn().mockResolvedValue({ role }) };
      return vi.spyOn(TestBed.inject(AlertController), 'create').mockResolvedValue(alert as never);
    };
    const edit = () => {
      const games = [1, 2, 3].map((n) => makeGame({ gameId: `g${n}`, isSeries: true, seriesId: 's1', league: 'Monday Night League' }));
      mockGamesStore.games.mockReturnValue(games);
      const editService = fixture.debugElement.injector.get(GameEditService);
      editService.startEdit(games[0]);
      component.onEditLeagueChanged(games[0], 'City Classic');
      return { game: games[0], save: vi.spyOn(editService, 'saveEdit').mockResolvedValue(true) };
    };

    afterEach(() => mockGamesStore.games.mockReturnValue([]));

    it('asks first, naming how many games the change reaches', async () => {
      const create = answer('confirm');
      const { game, save } = edit();

      await component.saveEdit(game);

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          header: 'Change the whole series?',
          message: 'This game is part of a 3-game series. The new league will apply to all 3 games.',
        }),
      );
      expect(save).toHaveBeenCalledWith(game);
    });

    it('keeps editing without saving when the user cancels', async () => {
      answer('cancel');
      const { game, save } = edit();

      await component.saveEdit(game);

      expect(save).not.toHaveBeenCalled();
    });

    it('saves a game outside a series without asking', async () => {
      const create = answer('confirm');
      const game = makeGame({ gameId: 'g9', league: 'Monday Night League' });
      const editService = fixture.debugElement.injector.get(GameEditService);
      editService.startEdit(game);
      component.onEditLeagueChanged(game, 'City Classic');
      const save = vi.spyOn(editService, 'saveEdit').mockResolvedValue(true);

      await component.saveEdit(game);

      expect(create).not.toHaveBeenCalled();
      expect(save).toHaveBeenCalledWith(game);
    });
  });
});

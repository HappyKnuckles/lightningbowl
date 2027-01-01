import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { HiddenLeagueSelectionService } from 'src/app/core/services/hidden-league/hidden-league.service';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { Game } from 'src/app/core/models/game.model';
import { makeBall, makeGame } from 'src/testing/fixtures';
import { createSpyObj, SpyObj } from 'src/testing/spy-obj';
import { AppFacade } from './app.facade';
import { BallsStore } from './balls.store';
import { GamesStore } from './games.store';
import { LeaguesStore } from './leagues.store';
import { PatternsStore } from './patterns.store';
import { SettingsStore } from './settings.store';

describe('AppFacade', () => {
  let facade: AppFacade;
  let storageRepository: SpyObj<StorageRepository>;
  let gamesStore: SpyObj<GamesStore>;
  let ballsStore: SpyObj<BallsStore>;
  let patternsStore: SpyObj<PatternsStore>;
  let leaguesStore: SpyObj<LeaguesStore>;
  let settingsStore: SpyObj<SettingsStore>;
  let ballService: SpyObj<BallService>;
  let analyticsService: SpyObj<AnalyticsService>;
  const nameHolder = { renameLeague: vi.fn(), removeLeague: vi.fn() };

  function build(): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: StorageRepository, useValue: storageRepository },
        { provide: GamesStore, useValue: gamesStore },
        { provide: BallsStore, useValue: ballsStore },
        { provide: PatternsStore, useValue: patternsStore },
        { provide: LeaguesStore, useValue: leaguesStore },
        { provide: SettingsStore, useValue: settingsStore },
        { provide: BallService, useValue: ballService },
        { provide: AnalyticsService, useValue: analyticsService },
        { provide: GameFilterService, useValue: nameHolder },
        { provide: HiddenLeagueSelectionService, useValue: nameHolder },
        { provide: GameDraftService, useValue: nameHolder },
      ],
    });
    facade = TestBed.inject(AppFacade);
  }

  beforeEach(() => {
    nameHolder.renameLeague.mockClear();
    nameHolder.removeLeague.mockClear();
    storageRepository = createSpyObj<StorageRepository>(['create', 'clear']);
    storageRepository.create.mockResolvedValue(undefined);
    storageRepository.clear.mockResolvedValue(undefined);

    gamesStore = createSpyObj<GamesStore>([
      'loadGameHistory',
      'games',
      'saveGamesToLocalStorage',
      'updateGamesInMemory',
      'clearGames',
      'migrateBallWeights',
      'recordHandicaps',
      'clearScratchHandicaps',
    ]);
    gamesStore.loadGameHistory.mockResolvedValue([]);
    gamesStore.migrateBallWeights.mockResolvedValue(undefined);
    gamesStore.recordHandicaps.mockResolvedValue(undefined);
    gamesStore.clearScratchHandicaps.mockResolvedValue(undefined);
    gamesStore.games.mockReturnValue([]);
    gamesStore.saveGamesToLocalStorage.mockResolvedValue(undefined);

    ballsStore = createSpyObj<BallsStore>([
      'loadBallCache',
      'resolveBallNames',
      'refreshSavedBalls',
      'loadArsenal',
      'clearArsenal',
      'arsenal',
      'knownBalls',
    ]);
    ballsStore.arsenal.mockReturnValue([]);
    ballsStore.knownBalls.mockReturnValue([]);
    ballsStore.loadBallCache.mockResolvedValue(undefined);
    ballsStore.resolveBallNames.mockResolvedValue(undefined);
    ballsStore.refreshSavedBalls.mockResolvedValue(undefined);
    ballsStore.loadArsenal.mockResolvedValue(undefined);

    patternsStore = createSpyObj<PatternsStore>(['loadPatternCache']);
    patternsStore.loadPatternCache.mockResolvedValue(undefined);

    leaguesStore = createSpyObj<LeaguesStore>([
      'loadLeagues',
      'addLeague',
      'deleteLeague',
      'clearLeagues',
      'getLeague',
      'saveLeague',
      'migrateLeaguesOnStart',
    ]);
    leaguesStore.loadLeagues.mockResolvedValue([]);
    leaguesStore.migrateLeaguesOnStart.mockResolvedValue(undefined);
    leaguesStore.deleteLeague.mockResolvedValue(undefined);
    leaguesStore.saveLeague.mockResolvedValue(undefined);

    settingsStore = createSpyObj<SettingsStore>(['loadPinInputMode', 'loadBallTracking', 'loadHandedness', 'loadFit', 'loadLayoutPresets']);

    ballService = createSpyObj<BallService>(['getBrands', 'getCores', 'getCoverstocks', 'getCoverstockTypes']);
    ballService.getBrands.mockResolvedValue([]);
    ballService.getCores.mockResolvedValue([]);
    ballService.getCoverstocks.mockResolvedValue([]);
    ballService.getCoverstockTypes.mockResolvedValue([]);

    analyticsService = createSpyObj<AnalyticsService>(['trackLeagueEdited']);

    vi.spyOn(navigator.storage, 'persisted').mockResolvedValue(true);
    vi.spyOn(navigator.storage, 'persist').mockResolvedValue(true);

    build();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('init', () => {
    it('creates storage and loads every store', async () => {
      await facade.init();

      expect(storageRepository.create).toHaveBeenCalled();
      expect(settingsStore.loadPinInputMode).toHaveBeenCalled();
      expect(settingsStore.loadBallTracking).toHaveBeenCalled();
      expect(settingsStore.loadHandedness).toHaveBeenCalled();
      expect(settingsStore.loadFit).toHaveBeenCalled();
      expect(settingsStore.loadLayoutPresets).toHaveBeenCalled();
      expect(ballsStore.loadBallCache).toHaveBeenCalled();
      expect(ballsStore.resolveBallNames).toHaveBeenCalledWith([]);
      expect(gamesStore.loadGameHistory).toHaveBeenCalled();
      expect(leaguesStore.loadLeagues).toHaveBeenCalled();
      expect(patternsStore.loadPatternCache).toHaveBeenCalled();
      expect(ballsStore.loadArsenal).toHaveBeenCalled();
    });

    it('requests persistent storage only when it is not granted yet', async () => {
      vi.mocked(navigator.storage.persisted).mockResolvedValue(false);

      await facade.init();

      expect(navigator.storage.persist).toHaveBeenCalled();
    });

    it('skips the request when storage is already persisted', async () => {
      await facade.init();

      expect(navigator.storage.persist).not.toHaveBeenCalled();
    });

    it('runs only once no matter how often it is called', async () => {
      await Promise.all([facade.init(), facade.init()]);
      await facade.init();

      expect(storageRepository.create).toHaveBeenCalledTimes(1);
    });

    it('swallows load failures so the app can still start', async () => {
      gamesStore.loadGameHistory.mockRejectedValue(new Error('storage down'));

      await expect(facade.init()).resolves.toBeUndefined();
      expect(gamesStore.migrateBallWeights).not.toHaveBeenCalled();
    });

    it("migrates the games' balls against the loaded arsenal and known balls", async () => {
      const arsenal = [makeBall({ ball_name: 'Phaze', core_weight: '14' })];
      const known = [...arsenal, makeBall({ ball_name: 'Zen', core_weight: '15' })];
      ballsStore.arsenal.mockReturnValue(arsenal);
      ballsStore.knownBalls.mockReturnValue(known);

      await facade.init();

      expect(gamesStore.migrateBallWeights).toHaveBeenCalledWith(arsenal, known);
    });
  });

  describe('loadInitialData', () => {
    it('migrates the leagues against the loaded games', async () => {
      const games = [makeGame({ league: 'Monday' })];
      gamesStore.games.mockReturnValue(games);

      await facade.loadInitialData();

      expect(leaguesStore.migrateLeaguesOnStart).toHaveBeenCalledWith(games);
    });

    it('rethrows when a store fails to load', async () => {
      patternsStore.loadPatternCache.mockRejectedValue(new Error('api down'));

      await expect(facade.loadInitialData()).rejects.toThrow('api down');
    });
  });

  describe('editLeague', () => {
    it('renames the league, keeping its type and seasons, and moves its games over in order', async () => {
      const season = { id: 's1', name: '2026/27', start: 1 };
      leaguesStore.getLeague.mockReturnValue({ name: 'Monday', type: 'tournament', seasons: [season], createdAt: 5 });
      gamesStore.games.mockReturnValue([
        makeGame({ gameId: 'g1', league: 'Monday' }),
        makeGame({ gameId: 'g2', league: 'Friday' }),
        makeGame({ gameId: 'g3' }),
      ]);

      await facade.editLeague('Tuesday', 'Monday');

      expect(leaguesStore.saveLeague).toHaveBeenCalledWith({ name: 'Tuesday', type: 'tournament', seasons: [season], createdAt: 5 }, 'Monday');
      const savedGames = gamesStore.saveGamesToLocalStorage.mock.calls[0][0];
      expect(savedGames.map((g) => g.gameId)).toEqual(['g1']);
      expect(savedGames[0].league).toBe('Tuesday');
      const ordered = gamesStore.updateGamesInMemory.mock.calls[0][0]([]);
      expect(ordered.map((g: Game) => [g.gameId, g.league])).toEqual([
        ['g1', 'Tuesday'],
        ['g2', 'Friday'],
        ['g3', undefined],
      ]);
      expect(analyticsService.trackLeagueEdited).toHaveBeenCalled();
    });

    it('renames the league in the filter, the hidden leagues, the draft and the recent leagues', async () => {
      localStorage.setItem('leagueRecency', JSON.stringify(['Friday', 'Monday']));

      await facade.editLeague('Tuesday', 'Monday');

      expect(nameHolder.renameLeague.mock.calls).toEqual(Array(3).fill(['Monday', 'Tuesday']));
      expect(JSON.parse(localStorage.getItem('leagueRecency')!)).toEqual(['Friday', 'Tuesday']);
      localStorage.removeItem('leagueRecency');
    });

    it('rethrows and leaves the games untouched when the rename fails', async () => {
      leaguesStore.saveLeague.mockRejectedValue(new Error('quota'));

      await expect(facade.editLeague('Tuesday', 'Monday')).rejects.toThrow('quota');
      expect(gamesStore.saveGamesToLocalStorage).not.toHaveBeenCalled();
    });
  });

  describe('updateLeague', () => {
    it("saves the games' handicaps by the old rule before the league changes", async () => {
      await facade.updateLeague({ name: 'Monday', type: 'league', seasons: [], createdAt: 0 }, 'Monday');

      const [before, after] = gamesStore.recordHandicaps.mock.invocationCallOrder;
      const saved = leaguesStore.saveLeague.mock.invocationCallOrder[0];
      expect(before).toBeLessThan(saved);
      expect(after).toBeGreaterThan(saved);
    });

    it('keeps the saved handicap of the games when the league is renamed', async () => {
      gamesStore.games.mockReturnValue([makeGame({ gameId: 'a', league: 'Monday', handicap: { value: 20, league: 'Monday' } })]);

      await facade.updateLeague({ name: 'Tuesday', type: 'league', seasons: [], createdAt: 0 }, 'Monday');

      expect(gamesStore.saveGamesToLocalStorage).toHaveBeenCalledWith([
        expect.objectContaining({ league: 'Tuesday', handicap: { value: 20, league: 'Tuesday' } }),
      ]);
    });

    it('only saves the league when the name stays', async () => {
      await facade.updateLeague({ name: 'Monday', type: 'league', seasons: [], createdAt: 0 }, 'Monday');

      expect(leaguesStore.saveLeague).toHaveBeenCalled();
      expect(gamesStore.saveGamesToLocalStorage).not.toHaveBeenCalled();
    });
  });

  describe('mergeLeague', () => {
    const at = (iso: string) => new Date(`${iso}T20:00:00`).getTime();

    beforeEach(() => {
      leaguesStore.getLeague.mockImplementation((name) => (name ? { name, type: 'league', seasons: [], createdAt: 1 } : undefined));
      gamesStore.games.mockReturnValue([
        makeGame({ gameId: 'new', league: 'Monday 25/26', date: at('2025-09-08') }),
        makeGame({ gameId: 'old', league: 'Monday 24/25', date: at('2024-09-09'), handicap: { value: 20, league: 'Monday 24/25' } }),
      ]);
    });

    it('saves the target with the seasons, then moves the games with their handicap, then removes the source', async () => {
      localStorage.setItem('leagueRecency', JSON.stringify(['Monday 24/25', 'Monday 25/26']));

      const merged = await facade.mergeLeague('Monday 24/25', 'Monday 25/26');

      expect(merged.seasons.map((season) => season.name)).toEqual(['2024/25', '2025/26']);
      expect(leaguesStore.saveLeague).toHaveBeenCalledWith(merged);
      expect(gamesStore.saveGamesToLocalStorage).toHaveBeenCalledWith([
        expect.objectContaining({ gameId: 'old', league: 'Monday 25/26', isPractice: false, handicap: { value: 20, league: 'Monday 25/26' } }),
      ]);
      expect(leaguesStore.deleteLeague).toHaveBeenCalledWith('Monday 24/25', 'Monday 25/26');
      const order = [leaguesStore.saveLeague, gamesStore.saveGamesToLocalStorage, leaguesStore.deleteLeague].map(
        (step) => step.mock.invocationCallOrder[0],
      );
      expect(order).toEqual([...order].sort((a, b) => a - b));
      // filter and draft follow; whether the target is hidden stays as it was
      expect(nameHolder.renameLeague.mock.calls).toEqual(Array(2).fill(['Monday 24/25', 'Monday 25/26']));
      expect(nameHolder.removeLeague).toHaveBeenCalledWith('Monday 24/25');
      expect(JSON.parse(localStorage.getItem('leagueRecency')!)).toEqual(['Monday 25/26']);
      localStorage.removeItem('leagueRecency');
    });

    it('keeps the source when the games could not be moved', async () => {
      gamesStore.saveGamesToLocalStorage.mockRejectedValue(new Error('quota'));

      await expect(facade.mergeLeague('Monday 24/25', 'Monday 25/26')).rejects.toThrow('quota');

      expect(gamesStore.updateGamesInMemory).not.toHaveBeenCalled();
      expect(leaguesStore.deleteLeague).not.toHaveBeenCalled();
      expect(nameHolder.renameLeague).not.toHaveBeenCalled();
    });
  });

  describe('deleteLeague', () => {
    beforeEach(() => gamesStore.games.mockReturnValue([makeGame({ gameId: 'a', league: 'Monday' }), makeGame({ gameId: 'b', league: 'Friday' })]));

    it('moves the games to practice before the league goes', async () => {
      await facade.deleteLeague('Monday', '');

      expect(gamesStore.saveGamesToLocalStorage).toHaveBeenCalledWith([expect.objectContaining({ gameId: 'a', league: '', isPractice: true })]);
      expect(gamesStore.saveGamesToLocalStorage.mock.invocationCallOrder[0]).toBeLessThan(leaguesStore.deleteLeague.mock.invocationCallOrder[0]);
      expect(nameHolder.renameLeague.mock.calls).toEqual(Array(2).fill(['Monday', '']));
      expect(nameHolder.removeLeague).toHaveBeenCalledWith('Monday');
    });

    it('moves the games to another league', async () => {
      await facade.deleteLeague('Monday', 'Friday');

      expect(gamesStore.saveGamesToLocalStorage).toHaveBeenCalledWith([
        expect.objectContaining({ gameId: 'a', league: 'Friday', isPractice: false }),
      ]);
      expect(leaguesStore.deleteLeague).toHaveBeenCalledWith('Monday', 'Friday');
    });

    it('leaves the games, the filter and the hidden leagues alone when they are kept', async () => {
      localStorage.setItem('leagueRecency', JSON.stringify(['Monday', 'Friday']));

      await facade.deleteLeague('Monday');

      expect(gamesStore.saveGamesToLocalStorage).not.toHaveBeenCalled();
      expect(leaguesStore.deleteLeague).toHaveBeenCalled();
      // just the draft: a game in progress can't be entered for a league that's gone
      expect(nameHolder.renameLeague.mock.calls).toEqual([['Monday', '']]);
      expect(nameHolder.removeLeague).not.toHaveBeenCalled();
      expect(JSON.parse(localStorage.getItem('leagueRecency')!)).toEqual(['Friday']);
      localStorage.removeItem('leagueRecency');
    });

    it('keeps the league when its games could not be moved', async () => {
      gamesStore.saveGamesToLocalStorage.mockRejectedValue(new Error('quota'));

      await expect(facade.deleteLeague('Monday', '')).rejects.toThrow('quota');
      expect(leaguesStore.deleteLeague).not.toHaveBeenCalled();
    });
  });

  describe('deleteAllData', () => {
    it('clears storage and every store holding user data', async () => {
      await facade.deleteAllData();

      expect(storageRepository.clear).toHaveBeenCalled();
      expect(gamesStore.clearGames).toHaveBeenCalled();
      expect(ballsStore.clearArsenal).toHaveBeenCalled();
      expect(leaguesStore.clearLeagues).toHaveBeenCalled();
    });

    it('rethrows when clearing storage fails', async () => {
      storageRepository.clear.mockRejectedValue(new Error('storage down'));

      await expect(facade.deleteAllData()).rejects.toThrow('storage down');
    });
  });
});

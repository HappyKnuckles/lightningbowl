import { TestBed } from '@angular/core/testing';
import { Game } from 'src/app/core/models/game.model';
import { League } from 'src/app/core/models/league.model';
import { calculateHandicaps } from 'src/app/core/utils/league-utils/handicap.utils';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { StorageKeys } from 'src/app/core/services/storage/storage-keys';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { createSpyObj, SpyObj } from 'src/testing/spy-obj';
import { makeBall, makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';
import { GamesStore } from './games.store';
import { LeaguesStore } from './leagues.store';

describe('GamesStore', () => {
  let store: GamesStore;
  let storageRepository: SpyObj<StorageRepository>;
  let loadingService: SpyObj<LoadingService>;

  beforeEach(() => {
    storageRepository = createSpyObj<StorageRepository>(['loadByPrefix', 'set', 'remove']);
    storageRepository.loadByPrefix.mockResolvedValue([]);
    storageRepository.set.mockResolvedValue(undefined);
    storageRepository.remove.mockResolvedValue(undefined);
    loadingService = createSpyObj<LoadingService>(['setLoading']);

    TestBed.configureTestingModule({
      providers: [
        { provide: StorageRepository, useValue: storageRepository },
        { provide: LoadingService, useValue: loadingService },
      ],
    });
    store = TestBed.inject(GamesStore);
    localStorage.removeItem('first-game');
  });

  afterEach(() => {
    localStorage.removeItem('first-game');
  });

  describe('migrateBallWeights', () => {
    const arsenal = [makeBall({ ball_name: 'Phaze', core_weight: '14' }), makeBall({ ball_name: 'Phaze', core_weight: '16' })];

    it('gives balls stored without a weight the heaviest of the arsenal, and saves those games', async () => {
      const legacy = { ...makeGame({ gameId: 'old' }), balls: ['Phaze 15lbs', 'Phaze'] } as unknown as Game;
      const current = makeGame({ gameId: 'new', balls: [{ name: 'Phaze', weight: '14' }] });
      store.games.set([legacy, current]);

      await store.migrateBallWeights(arsenal);

      expect(store.games()[0].balls).toEqual([
        { name: 'Phaze', weight: '15' },
        { name: 'Phaze', weight: '16' },
      ]);
      expect(store.games()[1]).toBe(current);
      expect(storageRepository.set).toHaveBeenCalledExactlyOnceWith(StorageKeys.game('old'), store.games()[0]);
    });
  });

  describe('handicaps', () => {
    const at = (iso: string) => new Date(`${iso}T20:00:00`).getTime();
    const monday = (basis: number): League => ({
      name: 'Monday',
      type: 'league',
      seasons: [],
      createdAt: 0,
      handicap: { basis, percentage: 100, startingAverage: 180 },
    });
    const shown = () => calculateHandicaps(store.games(), TestBed.inject(LeaguesStore).leaguesByName());

    beforeEach(() => TestBed.inject(LeaguesStore).saveLeague(monday(200)));

    it('keeps the handicap a game was saved with when the rule or an older game changes', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'a', league: 'Monday', date: at('2026-09-07'), totalScore: 190 }));
      await store.saveGamesToLocalStorage([makeGame({ gameId: 'b', league: 'Monday', date: at('2026-09-14'), totalScore: 190 })]);
      expect([...shown()]).toEqual(expect.arrayContaining([...Object.entries({ a: 20, b: 10 })]));

      await TestBed.inject(LeaguesStore).saveLeague(monday(230));
      await store.saveGameToLocalStorage(makeGame({ gameId: 'a', league: 'Monday', date: at('2026-09-07'), totalScore: 150 }));
      await store.saveGameToLocalStorage(makeGame({ gameId: 'c', league: 'Monday', date: at('2026-09-21'), totalScore: 200 }));

      expect(Object.fromEntries(shown())).toEqual({ a: 20, b: 10, c: 60 }); // 230 − 170
    });

    it('works the handicap out again when a game moves to another league', async () => {
      await TestBed.inject(LeaguesStore).saveLeague({ ...monday(220), name: 'Friday' });
      await store.saveGameToLocalStorage(makeGame({ gameId: 'a', league: 'Monday', date: at('2026-09-07') }));
      await store.saveGameToLocalStorage({ ...store.games()[0], league: 'Friday' });

      expect(store.games()[0].handicap).toEqual({ value: 40, league: 'Friday' });
    });

    it('shows no handicap in a scratch league or without one, and the original again back in its league', async () => {
      await TestBed.inject(LeaguesStore).saveLeague({ ...monday(220), name: 'Scratch', handicap: undefined });
      await store.saveGameToLocalStorage(makeGame({ gameId: 'a', league: 'Monday', date: at('2026-09-07') }));
      await TestBed.inject(LeaguesStore).saveLeague(monday(230));

      for (const league of ['Scratch', '']) {
        await store.saveGameToLocalStorage({ ...store.games()[0], league });
        expect(shown().size).toBe(0);
      }
      await store.saveGameToLocalStorage({ ...store.games()[0], league: 'Monday' });
      expect(shown().get('a')).toBe(20);
    });

    it('gives a series moved to a league without a starting average one handicap, from its whole day', async () => {
      const handicap = { basis: 220, percentage: 100 };
      await TestBed.inject(LeaguesStore).saveLeague({ ...monday(220), name: 'Friday', handicap });
      const series = [150, 210].map((totalScore, i) => makeGame({ gameId: `g${i}`, league: 'Monday', date: at('2026-09-07') + i, totalScore }));
      await store.saveGamesToLocalStorage(series);
      await store.saveGamesToLocalStorage(store.games().map((game) => ({ ...game, league: 'Friday' })));

      expect(store.games().map((game) => game.handicap)).toEqual([
        { value: 40, league: 'Friday' },
        { value: 40, league: 'Friday' },
      ]);
    });

    it('records older games once, without moving them, and forgets their handicap where the league is scratch now', async () => {
      const games = [makeGame({ gameId: 'practice' }), makeGame({ gameId: 'a', league: 'Monday', date: at('2026-09-07') })];
      store.games.set(games);

      await store.recordHandicaps();
      expect(store.games().map((game) => game.handicap?.value)).toEqual([undefined, 20]);
      storageRepository.set.mockClear();
      await store.recordHandicaps();
      await store.clearScratchHandicaps(monday(200));
      expect(storageRepository.set).not.toHaveBeenCalled();

      await store.clearScratchHandicaps({ ...monday(200), handicap: undefined });
      expect(store.games()[1].handicap).toBeUndefined();
      expect(storageRepository.set).toHaveBeenCalledOnce();
    });
  });

  describe('loadGameHistory', () => {
    it('sorts the loaded history newest first', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([
        makeGame({ gameId: 'old', date: 100 }),
        makeGame({ gameId: 'new', date: 300 }),
        makeGame({ gameId: 'mid', date: 200 }),
      ]);

      await store.loadGameHistory();

      expect(store.games().map((g) => g.gameId)).toEqual(['new', 'mid', 'old']);
    });

    it('migrates a legacy single pattern into the patterns array', async () => {
      const legacy = { ...makeGame({ gameId: 'legacy' }), pattern: 'Shark', patterns: undefined } as unknown as Game;
      storageRepository.loadByPrefix.mockResolvedValue([legacy]);

      await store.loadGameHistory();

      expect(store.games()[0].patterns).toEqual(['Shark']);
      expect((store.games()[0] as Game & { pattern?: string }).pattern).toBeUndefined();
      expect(storageRepository.set).toHaveBeenCalled();
    });

    it('defaults games without patterns to an empty array', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([{ ...makeGame({ gameId: 'g1' }), patterns: undefined } as unknown as Game]);

      await store.loadGameHistory();

      expect(store.games()[0].patterns).toEqual([]);
    });

    it('sorts unsorted patterns, then persists the migration', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([makeGame({ gameId: 'g1', patterns: ['Shark', 'Cheetah'] })]);

      await store.loadGameHistory();

      expect(store.games()[0].patterns).toEqual(['Cheetah', 'Shark']);
      expect(storageRepository.set).toHaveBeenCalledTimes(1);
    });

    it('skips the rewrite when nothing needs migrating', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([
        makeGame({ gameId: 'g1', patterns: ['Cheetah', 'Shark'], balls: [{ name: 'Hammer', weight: '15' }], ballTracking: 'game' }),
      ]);

      await store.loadGameHistory();

      expect(storageRepository.set).not.toHaveBeenCalled();
    });

    it('tags a legacy game with no per-throw balls as game-tracked', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([makeGame({ gameId: 'g1', balls: [{ name: 'Hammer', weight: '15' }] })]);

      await store.loadGameHistory();

      expect(store.games()[0].ballTracking).toBe('game');
    });

    it('does not rewrite the history just to persist the derived tracking tag', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([makeGame({ gameId: 'g1', balls: [{ name: 'Hammer', weight: '15' }] })]);

      await store.loadGameHistory();

      expect(storageRepository.set).not.toHaveBeenCalled();
    });

    it('does not backfill per-throw balls from the game-level selection', async () => {
      const game = makeGame({
        gameId: 'g1',
        balls: [{ name: 'Hammer', weight: '15' }],
        frames: [makeFrame(0, [makeThrow(0, [])]), ...makeFrames().slice(1)],
      });
      storageRepository.loadByPrefix.mockResolvedValue([game]);

      await store.loadGameHistory();

      expect(store.games()[0].frames[0].throws[0].ball).toBeUndefined();
    });

    it('tags a game that has per-throw balls as throw-tracked', async () => {
      const game = makeGame({
        gameId: 'g1',
        frames: [makeFrame(0, [makeThrow(0, [], { ball: { name: 'IQ Tour', weight: '15' } })]), ...makeFrames().slice(1)],
      });
      storageRepository.loadByPrefix.mockResolvedValue([game]);

      await store.loadGameHistory();

      expect(store.games()[0].ballTracking).toBe('throw');
    });

    it('migrates a legacy string ball on a throw into a ThrowBall', async () => {
      const game = makeGame({
        gameId: 'g1',
        frames: [makeFrame(0, [{ value: 10, throwIndex: 1, ball: 'IQ Tour' } as never]), ...makeFrames().slice(1)],
      });
      storageRepository.loadByPrefix.mockResolvedValue([game]);

      await store.loadGameHistory();

      expect(store.games()[0].frames[0].throws[0].ball).toEqual({ name: 'IQ Tour' });
      expect(store.games()[0].ballTracking).toBe('throw');
    });

    it('remembers the earliest game date', async () => {
      storageRepository.loadByPrefix.mockResolvedValue([makeGame({ gameId: 'g1', date: 300 }), makeGame({ gameId: 'g2', date: 100 })]);

      await store.loadGameHistory();

      expect(localStorage.getItem('first-game')).toBe('100');
    });

    it('toggles the loading flag and rethrows storage failures', async () => {
      storageRepository.loadByPrefix.mockRejectedValue(new Error('storage down'));

      await expect(store.loadGameHistory()).rejects.toThrow('storage down');
      expect(loadingService.setLoading).toHaveBeenNthCalledWith(1, true);
      expect(loadingService.setLoading).toHaveBeenLastCalledWith(false);
    });
  });

  describe('saveGameToLocalStorage', () => {
    it('prepends a new game and persists it under its game key', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 100 }));
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g2', date: 200 }));

      expect(store.games().map((g) => g.gameId)).toEqual(['g2', 'g1']);
      expect(storageRepository.set).toHaveBeenCalledWith('gameg1', expect.objectContaining({ gameId: 'g1' }));
    });

    it('replaces an existing game in place', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', totalScore: 100 }));

      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', totalScore: 200 }));

      expect(store.games()).toHaveLength(1);
      expect(store.games()[0].totalScore).toBe(200);
    });

    it('moves the first-game date earlier when an older game arrives', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 200 }));

      await store.saveGameToLocalStorage(makeGame({ gameId: 'g2', date: 100 }));

      expect(localStorage.getItem('first-game')).toBe('100');
    });

    it('recomputes the first-game date when the oldest game is moved forward', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 100 }));
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g2', date: 200 }));

      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 300 }));

      expect(localStorage.getItem('first-game')).toBe('200');
    });

    it('rethrows storage failures', async () => {
      storageRepository.set.mockRejectedValue(new Error('quota'));

      await expect(store.saveGameToLocalStorage(makeGame())).rejects.toThrow('quota');
    });
  });

  describe('saveGamesToLocalStorage', () => {
    it('writes every game and keeps the saved batch on top', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'existing', date: 100 }));
      storageRepository.set.mockClear();

      await store.saveGamesToLocalStorage([makeGame({ gameId: 'a', date: 200 }), makeGame({ gameId: 'b', date: 300 })]);

      expect(storageRepository.set).toHaveBeenCalledTimes(2);
      expect(store.games().map((g) => g.gameId)).toEqual(['a', 'b', 'existing']);
    });

    it('replaces games that are already in the store', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', totalScore: 100 }));

      await store.saveGamesToLocalStorage([makeGame({ gameId: 'g1', totalScore: 250 })]);

      expect(store.games()).toHaveLength(1);
      expect(store.games()[0].totalScore).toBe(250);
    });

    it('rethrows storage failures', async () => {
      storageRepository.set.mockRejectedValue(new Error('quota'));

      await expect(store.saveGamesToLocalStorage([makeGame()])).rejects.toThrow('quota');
    });
  });

  describe('deleteGame', () => {
    it('removes the game from storage and memory', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 100 }));
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g2', date: 200 }));

      await store.deleteGame('g1');

      expect(storageRepository.remove).toHaveBeenCalledWith('gameg1');
      expect(store.games().map((g) => g.gameId)).toEqual(['g2']);
    });

    it('recomputes the first-game date when the oldest game goes', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 100 }));
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g2', date: 200 }));

      await store.deleteGame('g1');

      expect(localStorage.getItem('first-game')).toBe('200');
    });

    it('forgets the first-game date once the history is empty', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 100 }));

      await store.deleteGame('g1');

      expect(localStorage.getItem('first-game')).toBeNull();
    });

    it('rethrows storage failures', async () => {
      storageRepository.remove.mockRejectedValue(new Error('storage down'));

      await expect(store.deleteGame('g1')).rejects.toThrow('storage down');
    });
  });

  describe('updateGamesInMemory', () => {
    it('applies the updater without touching storage', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', league: 'Old' }));
      storageRepository.set.mockClear();

      store.updateGamesInMemory((games) => games.map((game) => ({ ...game, league: 'New' })));

      expect(store.games()[0].league).toBe('New');
      expect(storageRepository.set).not.toHaveBeenCalled();
    });
  });

  describe('clearGames', () => {
    it('empties the store and the first-game date', async () => {
      await store.saveGameToLocalStorage(makeGame({ gameId: 'g1', date: 100 }));

      store.clearGames();

      expect(store.games()).toEqual([]);
      expect(localStorage.getItem('first-game')).toBeNull();
    });
  });
});

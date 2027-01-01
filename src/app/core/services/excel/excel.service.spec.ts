import { League } from 'src/app/core/models/league.model';
import { TestBed } from '@angular/core/testing';
import { Ball } from 'src/app/core/models/ball.model';
import { Game, ThrowBall } from 'src/app/core/models/game.model';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { makeBall } from 'src/testing/fixtures';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { GameFilterService } from '../game-filter/game-filter.service';
import { GameStatsService } from '../game-stats/game-stats.service';
import { HapticService } from '../haptic/haptic.service';
import { ToastService } from '../toast/toast.service';
import { ExcelService } from './excel.service';
import { makeGame } from 'src/testing/fixtures';
import { vi } from 'vitest';
import { createSpyObj, SpyObj } from '../../../../testing/spy-obj';

describe('ExcelService', () => {
  let service: ExcelService;
  let mockGamesStore: SpyObj<GamesStore>;
  let mockBallsStore: SpyObj<BallsStore>;
  let mockLeaguesStore: SpyObj<LeaguesStore>;

  beforeEach(() => {
    const gamesStoreSpy = createSpyObj(['games', 'saveGamesToLocalStorage', 'recordHandicaps']);
    const ballsStoreSpy = createSpyObj<BallsStore>(['resolveBallNames', 'knownBalls', 'arsenal', 'saveBallToArsenal', 'findKnownBall']);
    ballsStoreSpy.knownBalls.mockReturnValue([]);
    ballsStoreSpy.findKnownBall.mockReturnValue(undefined);
    const leaguesStoreSpy = createSpyObj(['migrateLeagues', 'getLeague', 'saveLeague', 'leagueList']);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ToastService,
          useValue: {
            showToast: vi.fn(),
          },
        },
        {
          provide: HapticService,
          useValue: {
            triggerHaptic: vi.fn(),
          },
        },
        {
          provide: GamesStore,
          useValue: gamesStoreSpy,
        },
        {
          provide: BallsStore,
          useValue: ballsStoreSpy,
        },
        {
          provide: LeaguesStore,
          useValue: leaguesStoreSpy,
        },
        {
          provide: GameFilterService,
          useValue: {
            setDefaultFilters: vi.fn(),
          },
        },
        {
          provide: GameStatsService,
          useValue: {
            calculateStats: vi.fn(),
          },
        },
      ],
    });
    service = TestBed.inject(ExcelService);
    mockGamesStore = TestBed.inject(GamesStore) as SpyObj<GamesStore>;
    mockBallsStore = TestBed.inject(BallsStore) as SpyObj<BallsStore>;
    mockLeaguesStore = TestBed.inject(LeaguesStore) as SpyObj<LeaguesStore>;
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should support legacy Pattern field in transformData', async () => {
    // Mock storage service methods
    mockBallsStore.resolveBallNames.mockResolvedValue(undefined);
    mockBallsStore.arsenal.mockReturnValue([]);
    mockLeaguesStore.migrateLeagues.mockResolvedValue(true);
    mockBallsStore.saveBallToArsenal.mockReturnValue(Promise.resolve([]));
    mockGamesStore.saveGamesToLocalStorage.mockReturnValue(Promise.resolve());

    const testData = [
      // Header row
      {
        Game: 'Game',
        Date: 'Date',
        'Frame 1': 'Frame 1',
        'Frame 2': 'Frame 2',
        'Frame 3': 'Frame 3',
        'Frame 4': 'Frame 4',
        'Frame 5': 'Frame 5',
        'Frame 6': 'Frame 6',
        'Frame 7': 'Frame 7',
        'Frame 8': 'Frame 8',
        'Frame 9': 'Frame 9',
        'Frame 10': 'Frame 10',
        'Total Score': 'Total Score',
        'Frame Scores': 'Frame Scores',
        League: 'League',
        Practice: 'Practice',
        Clean: 'Clean',
        Perfect: 'Perfect',
        Series: 'Series',
        'Series ID': 'Series ID',
        Pattern: 'Pattern', // Legacy field name
        Balls: 'Balls',
        Notes: 'Notes',
      },
      // Data row with legacy Pattern field
      {
        Game: '1',
        Date: '1/1/2024',
        'Frame 1': '10',
        'Frame 2': '10',
        'Frame 3': '10',
        'Frame 4': '10',
        'Frame 5': '10',
        'Frame 6': '10',
        'Frame 7': '10',
        'Frame 8': '10',
        'Frame 9': '10',
        'Frame 10': '10 / 10 / 10',
        'Total Score': '300',
        'Frame Scores': '30, 60, 90, 120, 150, 180, 210, 240, 270, 300',
        League: 'Test League',
        Practice: 'false',
        Clean: 'true',
        Perfect: 'true',
        Series: 'false',
        'Series ID': '',
        Pattern: 'Test Pattern, House Shot', // A single legacy pattern name that happens to contain a comma
        Balls: 'Storm Ball',
        Notes: 'Test game',
      },
    ];

    // This should not throw and should process the legacy Pattern field
    await expect(service.transformData(testData)).resolves.toBeUndefined();

    // Verify that the storageService methods were called
    expect(mockGamesStore.saveGamesToLocalStorage).toHaveBeenCalled();

    // The singular legacy `Pattern` column holds exactly one pattern name, so its
    // value is taken verbatim rather than split on commas (only the plural
    // `Patterns` column is comma-separated).
    const savedGamesCall = mockGamesStore.saveGamesToLocalStorage.mock.calls.at(-1)!;
    const savedGames = savedGamesCall[0];
    expect(savedGames.length).toBe(1);
    expect(savedGames[0].patterns).toEqual(['Test Pattern, House Shot']);
  });

  it('should prefer new Patterns field over legacy Pattern field', async () => {
    // Mock storage service methods
    mockBallsStore.resolveBallNames.mockResolvedValue(undefined);
    mockBallsStore.arsenal.mockReturnValue([]);
    mockLeaguesStore.migrateLeagues.mockResolvedValue(true);
    mockBallsStore.saveBallToArsenal.mockReturnValue(Promise.resolve([]));
    mockGamesStore.saveGamesToLocalStorage.mockReturnValue(Promise.resolve());

    const testData = [
      // Header row
      {
        Game: 'Game',
        Date: 'Date',
        'Frame 1': 'Frame 1',
        'Frame 2': 'Frame 2',
        'Frame 3': 'Frame 3',
        'Frame 4': 'Frame 4',
        'Frame 5': 'Frame 5',
        'Frame 6': 'Frame 6',
        'Frame 7': 'Frame 7',
        'Frame 8': 'Frame 8',
        'Frame 9': 'Frame 9',
        'Frame 10': 'Frame 10',
        'Total Score': 'Total Score',
        'Frame Scores': 'Frame Scores',
        League: 'League',
        Practice: 'Practice',
        Clean: 'Clean',
        Perfect: 'Perfect',
        Series: 'Series',
        'Series ID': 'Series ID',
        Patterns: 'Patterns', // New field name
        Pattern: 'Pattern', // Legacy field name
        Balls: 'Balls',
        Notes: 'Notes',
      },
      // Data row with both fields present
      {
        Game: '1',
        Date: '1/1/2024',
        'Frame 1': '10',
        'Frame 2': '10',
        'Frame 3': '10',
        'Frame 4': '10',
        'Frame 5': '10',
        'Frame 6': '10',
        'Frame 7': '10',
        'Frame 8': '10',
        'Frame 9': '10',
        'Frame 10': '10 / 10 / 10',
        'Total Score': '300',
        'Frame Scores': '30, 60, 90, 120, 150, 180, 210, 240, 270, 300',
        League: 'Test League',
        Practice: 'false',
        Clean: 'true',
        Perfect: 'true',
        Series: 'false',
        'Series ID': '',
        Patterns: 'New Pattern, Sport Pattern', // New field should be preferred
        Pattern: 'Old Pattern, Legacy Pattern', // Legacy field should be ignored
        Balls: 'Storm Ball',
        Notes: 'Test game',
      },
    ];

    await expect(service.transformData(testData)).resolves.toBeUndefined();

    // Check that the new Patterns field was used, not the legacy one
    const savedGamesCall = mockGamesStore.saveGamesToLocalStorage.mock.calls.at(-1)!;
    const savedGames = savedGamesCall[0];
    expect(savedGames.length).toBe(1);
    expect(savedGames[0].patterns).toEqual(['New Pattern', 'Sport Pattern']);
  });
  it('imports a per-throw ball as name and weight, the way the app stores one', async () => {
    // Export writes "Name 15lbs" into the Ball columns. Reading that back as one string would
    // key the throw as its own ball and split the ball's per-throw stats across two entries.
    mockBallsStore.knownBalls.mockReturnValue([]);
    mockBallsStore.arsenal.mockReturnValue([]);
    mockLeaguesStore.migrateLeagues.mockResolvedValue(true);
    mockBallsStore.saveBallToArsenal.mockReturnValue(Promise.resolve([]));
    mockGamesStore.saveGamesToLocalStorage.mockReturnValue(Promise.resolve());

    const header: Record<string, string> = {
      Game: 'Game',
      Date: 'Date',
      'Total Score': 'Total Score',
      'Frame Scores': 'Frame Scores',
      League: 'League',
      Practice: 'Practice',
      Clean: 'Clean',
      Perfect: 'Perfect',
      Series: 'Series',
      'Series ID': 'Series ID',
      Patterns: 'Patterns',
      Balls: 'Balls',
      Notes: 'Notes',
    };
    for (let i = 1; i <= 10; i++) header[`Frame ${i}`] = `Frame ${i}`;

    const row: Record<string, string> = {
      Game: '1',
      Date: '1/1/2024',
      'Frame 1': '9 / 1',
      'Frame 1 Ball 1': 'Rocket A.I. 15lbs',
      'Frame 1 Ball 2': 'White Dot',
      'Total Score': '10',
      'Frame Scores': '10',
      League: '',
      Practice: 'false',
      Clean: 'false',
      Perfect: 'false',
      Series: 'false',
      'Series ID': '',
      Patterns: '',
      Balls: 'Rocket A.I. 15lbs',
      Notes: '',
    };

    await service.transformData([header, row]);

    const savedGames = mockGamesStore.saveGamesToLocalStorage.mock.calls.at(-1)![0];
    expect(savedGames[0].frames[0].throws[0].ball).toEqual({ name: 'Rocket A.I.', weight: '15' });
    expect(savedGames[0].frames[0].throws[1].ball).toEqual({ name: 'White Dot', weight: '15' });
  });

  describe('a ball the file names without a weight', () => {
    const light = makeBall({ ball_id: 'p', ball_name: 'Phaze II', core_weight: '12' });
    const heavy = makeBall({ ball_id: 'p', ball_name: 'Phaze II', core_weight: '15' });

    async function importBareName(arsenal: Ball[] = []): Promise<Game> {
      mockBallsStore.knownBalls.mockReturnValue([light, heavy]);
      mockBallsStore.findKnownBall.mockImplementation((ball: ThrowBall) =>
        [light, heavy].find((known) => ball.name === known.ball_name && ball.weight === known.core_weight),
      );
      mockBallsStore.arsenal.mockReturnValue(arsenal);
      mockBallsStore.resolveBallNames.mockResolvedValue(undefined);
      mockBallsStore.saveBallToArsenal.mockReturnValue(Promise.resolve([]));
      mockGamesStore.saveGamesToLocalStorage.mockReturnValue(Promise.resolve());
      mockLeaguesStore.migrateLeagues.mockResolvedValue(true);

      const header: Record<string, string> = {
        Game: 'Game',
        Date: 'Date',
        'Total Score': 'Total Score',
        'Frame Scores': 'Frame Scores',
        Balls: 'Balls',
      };
      for (let i = 1; i <= 10; i++) header[`Frame ${i}`] = `Frame ${i}`;
      const row: Record<string, string> = {
        Game: '1',
        Date: '1/1/2024',
        'Frame 1': '9 / 1',
        'Total Score': '10',
        'Frame Scores': '10',
        Balls: 'Phaze II',
      };

      await service.transformData([header, row]);
      return mockGamesStore.saveGamesToLocalStorage.mock.calls.at(-1)![0][0];
    }

    it("imports it with the arsenal's weight", async () => {
      const game = await importBareName([light]);

      expect(game.balls).toEqual([{ name: 'Phaze II', weight: '12' }]);
      expect(mockBallsStore.saveBallToArsenal).not.toHaveBeenCalled();
    });

    it('imports it as 15 lbs when the arsenal lacks it, and adds that weight', async () => {
      const game = await importBareName();

      expect(game.balls).toEqual([{ name: 'Phaze II', weight: '15' }]);
      expect(mockBallsStore.saveBallToArsenal).toHaveBeenCalledExactlyOnceWith(heavy);
    });
  });

  describe('leagues sheet', () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
    // the test build resolves exceljs to its Node entry; the app gets the browser bundle
    const loadExcelJs = async () => {
      type ExcelJs = typeof import('exceljs');
      // @ts-expect-error the browser bundle has no type declarations of its own
      const bundle: unknown = await import('exceljs/dist/exceljs.min.js');
      const module = bundle as ExcelJs & { default?: ExcelJs };
      return module.default ?? module;
    };

    /** A workbook as the export writes it: the games first, then the leagues. */
    const exportedFile = async (leagues: League[]): Promise<File> => {
      const ExcelJS = await loadExcelJs();
      const workbook = new ExcelJS.Workbook();
      workbook.addWorksheet('Game History').addRow(['Game', 'Date']);
      (service as unknown as { addLeagueWorksheet: (workbook: unknown, leagues: League[]) => void }).addLeagueWorksheet(workbook, leagues);
      const buffer = await workbook.xlsx.writeBuffer();
      return new File([buffer as ArrayBuffer], 'game_data.xlsx');
    };

    beforeEach(async () => {
      const excelJs = await loadExcelJs();
      vi.spyOn(service as unknown as { loadExcelJs: () => Promise<unknown> }, 'loadExcelJs').mockResolvedValue(excelJs);
      mockBallsStore.arsenal.mockReturnValue([]);
      mockBallsStore.resolveBallNames.mockResolvedValue(undefined);
      mockGamesStore.saveGamesToLocalStorage.mockResolvedValue(undefined);
      mockLeaguesStore.saveLeague.mockResolvedValue(undefined);
      mockLeaguesStore.getLeague.mockReturnValue(undefined);
    });

    it('imports a file with only the leagues sheet as leagues, without games', async () => {
      const ExcelJS = await loadExcelJs();
      const workbook = new ExcelJS.Workbook();
      (service as unknown as { addLeagueWorksheet: (workbook: unknown, leagues: League[]) => void }).addLeagueWorksheet(workbook, [
        { name: 'Thursday', type: 'league', createdAt: 1, seasons: [{ id: 'a', name: '2026/27', start: day('2026-09-03') }] },
      ]);
      const file = new File([(await workbook.xlsx.writeBuffer()) as ArrayBuffer], 'leagues.xlsx');

      await service.importExcelFile(file);

      expect(mockGamesStore.saveGamesToLocalStorage).not.toHaveBeenCalled();
      expect(mockLeaguesStore.saveLeague).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Thursday', seasons: [expect.objectContaining({ name: '2026/27', start: day('2026-09-03') })] }),
      );
    });

    it('reads a season start Excel stored as a date as that day', async () => {
      const ExcelJS = await loadExcelJs();
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Leagues');
      sheet.addRow(['League', 'Type', 'Season', 'Season Start']);
      sheet.addRow(['Thursday', 'League', '2026/27', new Date(Date.UTC(2026, 8, 3))]);
      const file = new File([(await workbook.xlsx.writeBuffer()) as ArrayBuffer], 'leagues.xlsx');

      await service.importExcelFile(file);

      const [season] = mockLeaguesStore.saveLeague.mock.calls[0][0].seasons;
      expect(season.start).toBe(day('2026-09-03'));
      // the file is from before seasons had an end
      expect(season).not.toHaveProperty('end');
    });

    it('restores the end of a season', async () => {
      const seasons = [
        { id: 'a', name: '2025/26', start: day('2025-09-04'), end: day('2026-04-30') },
        { id: 'b', name: '2026/27', start: day('2026-09-03') },
      ];
      const file = await exportedFile([{ name: 'Thursday', type: 'league', createdAt: 1, seasons }]);

      await service.importExcelFile(file);

      const [first, second] = mockLeaguesStore.saveLeague.mock.calls[0][0].seasons;
      expect(first.end).toBe(day('2026-04-30'));
      expect(second).not.toHaveProperty('end');
    });

    it('restores the type and seasons of exported leagues', async () => {
      const file = await exportedFile([
        {
          name: 'Thursday',
          type: 'league',
          createdAt: 1,
          seasons: [
            { id: 'a', name: '2025/26', start: day('2025-09-04') },
            { id: 'b', name: '2026/27', start: day('2026-09-03') },
          ],
        },
        {
          name: 'Cup',
          type: 'tournament',
          createdAt: 1,
          seasons: [],
          finished: true,
          sanctioned: true,
          note: 'Lanes 1-8',
          handicap: { basis: 220, percentage: 90, max: 60, startingAverage: 175 },
        },
      ]);

      await service.importExcelFile(file);

      const saved = mockLeaguesStore.saveLeague.mock.calls.map(([league]) => league);
      expect(saved.map((league) => [league.name, league.type, league.seasons.map((season) => [season.name, season.start])])).toEqual([
        [
          'Thursday',
          'league',
          [
            ['2025/26', day('2025-09-04')],
            ['2026/27', day('2026-09-03')],
          ],
        ],
        ['Cup', 'tournament', []],
      ]);
      expect(saved[1]).toMatchObject({
        finished: true,
        sanctioned: true,
        note: 'Lanes 1-8',
        handicap: { basis: 220, percentage: 90, max: 60, startingAverage: 175 },
      });
      expect(saved[0].handicap).toBeUndefined();
    });

    it("restores each season's own handicap", async () => {
      const old = { basis: 200, percentage: 80 };
      const current = { basis: 220, percentage: 90, startingAverage: 175 };
      const file = await exportedFile([
        {
          name: 'Thursday',
          type: 'league',
          createdAt: 1,
          seasons: [
            { id: 's', name: '2023/24', start: day('2023-09-07') },
            { id: 'a', name: '2024/25', start: day('2024-09-05'), handicap: old },
            { id: 'b', name: '2025/26', start: day('2025-09-04'), handicap: current },
          ],
        },
      ]);

      await service.importExcelFile(file);

      const [saved] = mockLeaguesStore.saveLeague.mock.calls[0];
      expect(saved.handicap).toBeUndefined();
      expect(saved.seasons.map((season) => season.handicap)).toEqual([undefined, old, current]);
    });

    it('keeps a league waiting to be set up waiting after export and import', async () => {
      const file = await exportedFile([
        { name: 'Monday', type: 'league', createdAt: 1, seasons: [], needsReview: true },
        { name: 'Friday', type: 'league', createdAt: 1, seasons: [] },
      ]);

      await service.importExcelFile(file);

      const saved = mockLeaguesStore.saveLeague.mock.calls.map(([league]) => [league.name, league.needsReview]);
      expect(saved).toEqual([
        ['Monday', true],
        ['Friday', undefined],
      ]);
    });

    it('keeps seasons set up here when the file has none for that league', async () => {
      const seasons = [{ id: 'x', name: '2026', start: day('2026-01-11') }];
      mockLeaguesStore.getLeague.mockReturnValue({ name: 'Sunday', type: 'league', createdAt: 5, seasons });
      const file = await exportedFile([{ name: 'Sunday', type: 'league', createdAt: 1, seasons: [] }]);

      await service.importExcelFile(file);

      expect(mockLeaguesStore.saveLeague).toHaveBeenCalledWith({ name: 'Sunday', type: 'league', createdAt: 5, seasons });
    });

    it("restores each game's saved handicap, and leaves it out where there is none", async () => {
      const exporter = service as unknown as { getGameDataForExport: (games: Game[]) => Record<string, string>[] };
      const rows = exporter.getGameDataForExport([
        makeGame({ gameId: 'a', league: 'Monday', handicap: { value: 0, league: 'Monday' } }),
        makeGame({ gameId: 'b', league: 'Monday', handicap: { value: 14, league: 'Friday' } }),
      ]);

      await service.transformData([{}, ...rows]);

      const saved = mockGamesStore.saveGamesToLocalStorage.mock.calls[0][0];
      expect(Object.fromEntries(saved.map((game) => [game.gameId, game.handicap]))).toEqual({ a: { value: 0, league: 'Monday' }, b: undefined });
    });

    it('imports files without a leagues sheet as before', async () => {
      const ExcelJS = await loadExcelJs();
      const workbook = new ExcelJS.Workbook();
      workbook.addWorksheet('Game History').addRow(['Game', 'Date']);
      const file = new File([(await workbook.xlsx.writeBuffer()) as ArrayBuffer], 'old.xlsx');

      await service.importExcelFile(file);

      expect(mockGamesStore.saveGamesToLocalStorage).toHaveBeenCalled();
      // the leagues come from the games, as leagues without seasons
      expect(mockLeaguesStore.migrateLeagues).toHaveBeenCalled();
      expect(mockLeaguesStore.saveLeague).not.toHaveBeenCalled();
    });
  });
});

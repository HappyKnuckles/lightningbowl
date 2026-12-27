import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GameFilter, TimeRange } from 'src/app/core/models/filter.model';
import { Game } from 'src/app/core/models/game.model';
import { Bowler } from 'src/app/core/models/bowler.model';
import { BowlersStore } from 'src/app/core/stores/bowlers.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { createEmptyGame } from 'src/app/core/utils/game-utils/frame.utils';

import { GameFilterService } from './game-filter.service';

/**
 * `filterGames(games, filters)` is the pure predicate behind every filtered view
 * (history/stats/leagues). The e2e suite checks the modal→list wiring; these
 * exercise the predicate exhaustively.
 */
describe('GameFilterService.filterGames', () => {
  let service: GameFilterService;
  let nextId = 0;

  const games = signal<Game[]>([]);
  const bowlers = signal<Bowler[]>([]);
  const mockGamesStore = { games };
  const mockBowlersStore = {
    bowlers,
    defaultBowlerId: () => 'b1',
  };

  const makeGame = (overrides: Partial<Game> = {}): Game => ({
    ...createEmptyGame(),
    gameId: `g${++nextId}`,
    date: Date.UTC(2025, 0, 15), // 2025-01-15, comfortably inside the default range
    ...overrides,
  });

  /** A baseline "match everything" filter; tests override one axis at a time. */
  const baseFilters = (): GameFilter => ({ ...service.defaultFilters });

  const ids = (list: Game[]): string[] => list.map((g) => g.gameId);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: GamesStore, useValue: mockGamesStore },
        { provide: BowlersStore, useValue: mockBowlersStore },
      ],
    });
    service = TestBed.inject(GameFilterService);
    TestBed.inject(BallsStore).arsenal.set([{ ball_name: 'Phaze II', core_weight: '15' } as never]);
    nextId = 0;
    games.set([]);
    bowlers.set([]);
  });

  it('returns every game with the default (no-op) filters', () => {
    const list = [makeGame({ totalScore: 150 }), makeGame({ totalScore: 200 }), makeGame({ totalScore: 90 })];
    expect(service.filterGames(list, baseFilters()).length).toBe(3);
  });

  it('filters by score range (min/max inclusive)', () => {
    const low = makeGame({ totalScore: 80 });
    const mid = makeGame({ totalScore: 150 });
    const high = makeGame({ totalScore: 250 });

    const result = service.filterGames([low, mid, high], { ...baseFilters(), minScore: 100, maxScore: 200 });

    expect(ids(result)).toEqual([mid.gameId]);
  });

  it('treats score bounds as inclusive', () => {
    const a = makeGame({ totalScore: 100 });
    const b = makeGame({ totalScore: 200 });
    const result = service.filterGames([a, b], { ...baseFilters(), minScore: 100, maxScore: 200 });
    expect(result.length).toBe(2);
  });

  it('excludes practice games when excludePractice is set', () => {
    const practice = makeGame({ isPractice: true });
    const league = makeGame({ isPractice: false });

    const result = service.filterGames([practice, league], { ...baseFilters(), excludePractice: true });

    expect(ids(result)).toEqual([league.gameId]);
  });

  it('keeps only clean games when isClean is set', () => {
    const clean = makeGame({ isClean: true });
    const dirty = makeGame({ isClean: false });

    const result = service.filterGames([clean, dirty], { ...baseFilters(), isClean: true });

    expect(ids(result)).toEqual([clean.gameId]);
  });

  it('keeps only perfect games when isPerfect is set', () => {
    const perfect = makeGame({ isPerfect: true, totalScore: 300 });
    const notPerfect = makeGame({ isPerfect: false, totalScore: 280 });

    const result = service.filterGames([perfect, notPerfect], { ...baseFilters(), isPerfect: true });

    expect(ids(result)).toEqual([perfect.gameId]);
  });

  describe('bowlers', () => {
    beforeEach(() => {
      bowlers.set([
        { bowlerId: 'b1', name: 'Nico', createdAt: 1 },
        { bowlerId: 'b2', name: 'Partner', createdAt: 2 },
      ]);
    });

    it('passes everything for ["all"]', () => {
      const list = [makeGame({ bowlerId: 'b1' }), makeGame({ bowlerId: 'b2' }), makeGame()];
      expect(service.filterGames(list, { ...baseFilters(), bowlers: ['all'] }).length).toBe(3);
    });

    it('matches games of the selected bowlers by name', () => {
      const mine = makeGame({ bowlerId: 'b1' });
      const partners = makeGame({ bowlerId: 'b2' });

      const result = service.filterGames([mine, partners], { ...baseFilters(), bowlers: ['Partner'] });

      expect(ids(result)).toEqual([partners.gameId]);
    });

    it('supports selecting multiple bowlers', () => {
      const mine = makeGame({ bowlerId: 'b1' });
      const partners = makeGame({ bowlerId: 'b2' });

      const result = service.filterGames([mine, partners], { ...baseFilters(), bowlers: ['Nico', 'Partner'] });

      expect(result.length).toBe(2);
    });

    it('attributes legacy games without bowlerId to the default bowler', () => {
      const legacy = makeGame();
      const partners = makeGame({ bowlerId: 'b2' });

      const result = service.filterGames([legacy, partners], { ...baseFilters(), bowlers: ['Nico'] });

      expect(ids(result)).toEqual([legacy.gameId]);
    });

    it('tolerates stored filters without the bowlers key', () => {
      const filters = { ...baseFilters() } as Partial<GameFilter>;
      delete filters.bowlers;
      const list = [makeGame({ bowlerId: 'b1' }), makeGame({ bowlerId: 'b2' })];
      expect(service.filterGames(list, filters as GameFilter).length).toBe(2);
    });
  });

  describe('leagues', () => {
    it('matches a specific league', () => {
      const monday = makeGame({ league: 'Monday Night League' });
      const classic = makeGame({ league: 'City Classic' });

      const result = service.filterGames([monday, classic], { ...baseFilters(), leagues: ['Monday Night League'] });

      expect(ids(result)).toEqual([monday.gameId]);
    });

    it('passes everything for ["all"]', () => {
      const list = [makeGame({ league: 'A' }), makeGame({ league: 'B' }), makeGame({ league: '' })];
      expect(service.filterGames(list, { ...baseFilters(), leagues: ['all'] }).length).toBe(3);
    });

    it('matches games with no league via the empty-string value', () => {
      const leagued = makeGame({ league: 'A' });
      const practice = makeGame({ league: '' });

      const result = service.filterGames([leagued, practice], { ...baseFilters(), leagues: [''] });

      expect(ids(result)).toEqual([practice.gameId]);
    });
  });

  describe('multi-select balls / patterns', () => {
    it('matches games containing a selected pattern', () => {
      const cheetah = makeGame({ patterns: ['PBA Cheetah 35'] });
      const scorpion = makeGame({ patterns: ['PBA Scorpion 41'] });

      const result = service.filterGames([cheetah, scorpion], { ...baseFilters(), patterns: ['PBA Cheetah 35'] });

      expect(ids(result)).toEqual([cheetah.gameId]);
    });

    it('matches games with no patterns via the empty-string ("none") value', () => {
      const withPattern = makeGame({ patterns: ['PBA Cheetah 35'] });
      const without = makeGame({ patterns: [] });

      const result = service.filterGames([withPattern, without], { ...baseFilters(), patterns: [''] });

      expect(ids(result)).toEqual([without.gameId]);
    });

    it('matches games containing a selected ball', () => {
      const phaze = makeGame({ balls: [{ name: 'Phaze II', weight: '15' }] });
      const other = makeGame({ balls: [{ name: 'Zen Master', weight: '15' }] });

      const result = service.filterGames([phaze, other], { ...baseFilters(), balls: ['Phaze II'] });

      expect(ids(result)).toEqual([phaze.gameId]);
    });

    it('matches a ball across the formats Game.balls has been stored in', () => {
      // The picker emits "Name{weight}" keys; games saved before weights were tracked hold
      // plain names, and imported ones hold the display string. All three are the same ball.
      const key = makeGame({ balls: [{ name: 'Phaze II', weight: '15' }] });
      const plain = makeGame({ balls: [{ name: 'Phaze II', weight: '15' }] });
      const display = makeGame({ balls: [{ name: 'Phaze II', weight: '15' }] });
      const other = makeGame({ balls: [{ name: 'Zen Master', weight: '15' }] });

      const result = service.filterGames([key, plain, display, other], { ...baseFilters(), balls: ['Phaze II15'] });

      expect(ids(result)).toEqual([key.gameId, plain.gameId, display.gameId]);
    });
  });

  describe('date range', () => {
    it('keeps games inside [startDate, endDate] and drops the rest', () => {
      const before = makeGame({ date: Date.UTC(2025, 0, 1) });
      const inside = makeGame({ date: Date.UTC(2025, 1, 15) });
      const after = makeGame({ date: Date.UTC(2025, 5, 1) });

      const result = service.filterGames([before, inside, after], {
        ...baseFilters(),
        startDate: new Date(Date.UTC(2025, 1, 1)).toISOString(),
        endDate: new Date(Date.UTC(2025, 2, 1)).toISOString(),
      });

      expect(ids(result)).toEqual([inside.gameId]);
    });
  });

  it('applies multiple active filters together (logical AND)', () => {
    const match = makeGame({ totalScore: 180, league: 'City Classic', isPractice: false });
    const wrongScore = makeGame({ totalScore: 120, league: 'City Classic', isPractice: false });
    const wrongLeague = makeGame({ totalScore: 180, league: 'Monday Night League', isPractice: false });
    const practice = makeGame({ totalScore: 180, league: 'City Classic', isPractice: true });

    const result = service.filterGames([match, wrongScore, wrongLeague, practice], {
      ...baseFilters(),
      minScore: 150,
      maxScore: 200,
      leagues: ['City Classic'],
      excludePractice: true,
    });

    expect(ids(result)).toEqual([match.gameId]);
  });

  describe('bowler rename/delete healing', () => {
    beforeEach(() => {
      bowlers.set([
        { bowlerId: 'b1', name: 'Nico', createdAt: 1 },
        { bowlerId: 'b2', name: 'Partner', createdAt: 2 },
      ]);
    });

    it('replaces a renamed bowler in the active filter', () => {
      service.filters.update((f) => ({ ...f, bowlers: ['Partner'] }));
      service.replaceBowlerNameInFilters('Partner', 'Buddy');
      expect(service.filters().bowlers).toEqual(['Buddy']);
    });

    it('drops a deleted bowler and falls back to all when empty', () => {
      service.filters.update((f) => ({ ...f, bowlers: ['Partner'] }));
      service.replaceBowlerNameInFilters('Partner');
      expect(service.filters().bowlers).toEqual(['all']);
    });

    it('leaves filters untouched when the name is not selected', () => {
      service.filters.update((f) => ({ ...f, bowlers: ['Nico'] }));
      service.replaceBowlerNameInFilters('Partner');
      expect(service.filters().bowlers).toEqual(['Nico']);
    });
  });
});

describe('GameFilterService saved filters', () => {
  const DAY = 24 * 60 * 60 * 1000;

  afterEach(() => {
    localStorage.removeItem('game-filter');
    localStorage.removeItem('first-game');
  });

  function load(saved: Partial<GameFilter>, firstGame = Date.UTC(2025, 2, 20)): GameFilterService {
    localStorage.setItem('first-game', String(firstGame));
    localStorage.setItem('game-filter', JSON.stringify(saved));
    TestBed.configureTestingModule({});
    return TestBed.inject(GameFilterService);
  }

  it('moves "all time" bounds saved on an earlier day to the current defaults, so no filter shows as active', () => {
    const service = load({
      timeRange: TimeRange.ALL,
      startDate: new Date(Date.UTC(2025, 2, 15)).toISOString(),
      endDate: new Date(Date.now() + 2 * DAY).toISOString(),
    });
    expect(service.filters().startDate).toBe(service.defaultFilters.startDate);
    expect(service.filters().endDate).toBe(service.defaultFilters.endDate);
    expect(service.activeFilterCount()).toBe(0);
  });

  it('keeps a start or end picked inside the history', () => {
    const start = new Date(Date.UTC(2025, 5, 1)).toISOString();
    const end = new Date(Date.UTC(2025, 8, 1)).toISOString();
    const service = load({ timeRange: TimeRange.ALL, startDate: start, endDate: end });
    expect(service.filters().startDate).toBe(start);
    expect(service.filters().endDate).toBe(end);
    expect(service.activeFilterCount()).toBe(1);
  });

  it('keeps the start of a preset time range', () => {
    const start = new Date(Date.now() - 7 * DAY).toISOString();
    const service = load({ timeRange: TimeRange.WEEK, startDate: start, endDate: new Date(Date.now() + DAY).toISOString() });
    expect(service.filters().startDate).toBe(start);
  });

  it('fills fields missing from an older saved filter with the defaults', () => {
    const service = load({ timeRange: TimeRange.ALL, isClean: true });
    expect(service.filters().patterns).toEqual(['all']);
    expect(service.filters().isClean).toBe(true);
  });
});

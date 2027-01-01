import { League } from 'src/app/core/models/league.model';
import { makeGame } from 'src/testing/fixtures';

import {
  currentSeason,
  defaultSeasonName,
  fromDateInput,
  gamesInSeason,
  isCurrentLeagueShape,
  isReservedLeagueName,
  latestSeason,
  leaguesToMigrate,
  normalizeLeague,
  seasonEndError,
  seasonForDate,
  seasonRanges,
  toDateInput,
  withNewSeason,
} from './league.utils';

const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();

const league = (seasons: { id: string; name: string; start: string }[]): League => ({
  name: 'Thursday',
  type: 'league',
  createdAt: 0,
  seasons: seasons.map((season) => ({ ...season, start: day(season.start) })),
});

describe('league utils', () => {
  const thursday = league([
    { id: 'b', name: '2026/27', start: '2026-09-03' },
    { id: 'a', name: '2025/26', start: '2025-09-04' },
  ]);

  it('names seasons starting in the second half of a year after both years', () => {
    expect(defaultSeasonName(day('2026-09-03'))).toBe('2026/27');
    expect(defaultSeasonName(day('2099-08-01'))).toBe('2099/00');
    expect(defaultSeasonName(day('2026-02-01'))).toBe('2026');
  });

  it('reads leagues saved as plain names and fills in what older objects lack', () => {
    expect(normalizeLeague('Monday')).toEqual({ name: 'Monday', type: 'league', seasons: [], createdAt: 0 });
    expect(normalizeLeague('  ')).toBeNull();
    expect(normalizeLeague({ name: 'Cup', type: 'tournament' })).toEqual({ name: 'Cup', type: 'tournament', seasons: [], createdAt: 0 });
    expect(normalizeLeague({ type: 'league' })).toBeNull();
    expect(normalizeLeague({ name: 'X', seasons: [{ name: 'S', start: 5 }] })?.seasons[0].id).toBeTruthy();
  });

  it('gives the handicap of a league with seasons to its seasons', () => {
    const rule = { basis: 220, percentage: 90 };
    const own = { basis: 200, percentage: 80 };
    const loaded = normalizeLeague({
      name: 'X',
      type: 'league',
      createdAt: 1,
      handicap: rule,
      seasons: [
        { id: 'a', name: 'A', start: 1 },
        { id: 'b', name: 'B', start: 2, handicap: own },
      ],
    });

    expect(loaded?.handicap).toBeUndefined();
    expect(loaded?.seasons.map((season) => season.handicap)).toEqual([rule, own]);
    expect(normalizeLeague({ name: 'Y', handicap: rule })?.handicap).toEqual(rule);
  });

  it('reserves the names of practice games and of the filter for all leagues', () => {
    expect(['Practice', ' practice ', 'All'].map(isReservedLeagueName)).toEqual([true, true, true]);
    expect(['New', 'All Stars'].map(isReservedLeagueName)).toEqual([false, false]);
  });

  it('lets each season run until the next one starts, the first one from the beginning', () => {
    expect(seasonRanges(thursday).map((range) => [range.season.id, range.from, range.to])).toEqual([
      ['a', undefined, day('2026-09-03')],
      ['b', day('2026-09-03'), undefined],
    ]);
    expect(seasonForDate(thursday, day('2024-01-01'))?.id).toBe('a');
    expect(seasonForDate(thursday, day('2026-09-02'))?.id).toBe('a');
    expect(seasonForDate(thursday, day('2026-09-03'))?.id).toBe('b');
    expect(seasonForDate(league([]), day('2026-09-03'))).toBeUndefined();
  });

  it('takes the last season that has started as the current one', () => {
    expect(currentSeason(thursday, day('2026-10-28'))?.id).toBe('b');
    expect(currentSeason(thursday, day('2026-01-01'))?.id).toBe('a');
    expect(currentSeason(thursday, day('2020-01-01'))?.id).toBe('a');
    expect(currentSeason(league([]))).toBeUndefined();
  });

  describe('with an end', () => {
    const ended = league([
      { id: 'a', name: '2025/26', start: '2025-09-04' },
      { id: 'b', name: '2026/27', start: '2026-09-03' },
    ]);
    ended.seasons[0].end = day('2026-04-30');

    it('counts the last day and leaves the time until the next season in none', () => {
      expect(seasonForDate(ended, new Date('2026-04-30T23:59:59').getTime())?.id).toBe('a');
      expect(seasonForDate(ended, day('2026-05-01'))).toBeUndefined();
      expect(seasonForDate(ended, day('2026-09-03'))?.id).toBe('b');
      expect(seasonForDate(ended, day('2024-01-01'))?.id).toBe('a');
      const games = [makeGame({ gameId: 'in', date: day('2026-04-30') }), makeGame({ gameId: 'summer', date: day('2026-07-01') })];
      expect(gamesInSeason(games, ended, 'a').map((game) => game.gameId)).toEqual(['in']);
    });

    it('runs no season after the end, but still knows the last one', () => {
      expect(currentSeason(ended, day('2026-04-30'))?.id).toBe('a');
      expect(currentSeason(ended, day('2026-06-01'))).toBeUndefined();
      expect(latestSeason(ended, day('2026-06-01'))?.id).toBe('a');
      expect(latestSeason(ended, day('2026-09-10'))?.id).toBe('b');
      expect(latestSeason(league([]))).toBeUndefined();
    });

    it('never runs into the next season, even when stored that way', () => {
      const overlapping = { ...ended, seasons: [{ ...ended.seasons[0], end: day('2026-12-01') }, ended.seasons[1]] };
      expect(seasonRanges(overlapping)[0].to).toBe(day('2026-09-03'));
    });

    it('says when an end is before the start or reaches the next season', () => {
      const withEnd = (end: string) => seasonEndError([{ ...ended.seasons[0], end: day(end) }, ended.seasons[1]]);
      expect(withEnd('2025-09-03')).toBe('"2025/26" can\'t end before it starts.');
      expect(withEnd('2026-09-03')).toBe('"2025/26" must end before "2026/27" starts.');
      expect(withEnd('2026-09-02')).toBeNull();
      expect(withEnd('2025-09-04')).toBeNull();
    });

    it('is read from storage only when it fits the start', () => {
      const read = (end: unknown) => normalizeLeague({ ...ended, seasons: [{ ...ended.seasons[0], end }] })!.seasons[0];
      expect(read(day('2026-04-30')).end).toBe(day('2026-04-30'));
      expect(read(day('2020-01-01'))).not.toHaveProperty('end');
      expect(read('2026')).not.toHaveProperty('end');
      expect(read(undefined)).not.toHaveProperty('end');
    });
  });

  it('picks the games of a season by their date', () => {
    const games = [makeGame({ gameId: 'old', date: day('2025-10-01') }), makeGame({ gameId: 'new', date: day('2026-10-01') })];

    expect(gamesInSeason(games, thursday, 'a').map((game) => game.gameId)).toEqual(['old']);
    expect(gamesInSeason(games, thursday, 'b').map((game) => game.gameId)).toEqual(['new']);
    expect(gamesInSeason(games, thursday, 'missing')).toEqual([]);
  });

  it('gives a league without seasons a season for the games played before the new one', () => {
    const updated = withNewSeason(league([]), { name: '', start: day('2026-09-03') + 3600000 }, day('2025-09-04') + 72000000);

    expect(updated.seasons.map((season) => [season.name, season.start])).toEqual([
      ['2025/26', day('2025-09-04')],
      ['2026/27', day('2026-09-03')],
    ]);
  });

  it('adds just the new season to a league that has seasons or no earlier games', () => {
    expect(withNewSeason(thursday, { name: 'Spring', start: day('2027-02-01') }, day('2025-09-04')).seasons.map((season) => season.name)).toEqual([
      '2025/26',
      '2026/27',
      'Spring',
    ]);
    expect(withNewSeason(league([]), { name: 'First', start: day('2026-09-03') }).seasons.map((season) => season.name)).toEqual(['First']);
  });

  it('numbers a new season that would get the name of an existing one', () => {
    const updated = withNewSeason(thursday, { name: '2026/27', start: day('2027-01-10') });

    expect(updated.seasons.map((season) => season.name)).toEqual(['2025/26', '2026/27', '2026/27 (2)']);
  });

  it('converts to and from date inputs in local time', () => {
    expect(toDateInput(day('2026-09-03') + 3600000)).toBe('2026-09-03');
    expect(fromDateInput('2026-09-03')).toBe(day('2026-09-03'));
    expect(fromDateInput('03.09.2026')).toBeUndefined();
  });
});

describe('league migration', () => {
  it('tells leagues saved as plain names from leagues saved now', () => {
    expect(isCurrentLeagueShape('Monday')).toBe(false);
    expect(isCurrentLeagueShape({ name: 'Monday' })).toBe(false);
    expect(isCurrentLeagueShape({ name: 'Monday', type: 'league', seasons: [{ name: '2026', start: 1 }], createdAt: 1 })).toBe(false);
    expect(isCurrentLeagueShape({ name: 'Monday', type: 'league', seasons: [{ id: 's', name: '2026', start: 1 }], createdAt: 0 })).toBe(true);
  });

  it('creates leagues only games refer to, and dates undated leagues by their first game', () => {
    const games = [
      makeGame({ gameId: 'a', league: 'Monday', date: day('2025-03-01') }),
      makeGame({ gameId: 'b', league: 'Monday', date: day('2024-10-01') }),
      makeGame({ gameId: 'c', league: 'Orphan', date: day('2023-05-05') }),
      makeGame({ gameId: 'd', league: 'Dated', date: day('2020-01-01') }),
      makeGame({ gameId: 'e', league: '' }),
      makeGame({ gameId: 'f', league: undefined }),
    ];
    const leagues: League[] = [
      { name: 'Monday', type: 'league', seasons: [], createdAt: 0 },
      { name: 'Dated', type: 'league', seasons: [], createdAt: 5 },
      { name: 'Unplayed', type: 'league', seasons: [], createdAt: 0 },
    ];

    const migrated = leaguesToMigrate(leagues, games);

    expect(migrated.map((league) => [league.name, league.type, league.seasons, league.createdAt, league.needsReview])).toEqual([
      ['Monday', 'league', [], day('2024-10-01'), undefined],
      ['Orphan', 'league', [], day('2023-05-05'), true],
    ]);
  });

  it('has nothing to do when leagues and games match', () => {
    expect(leaguesToMigrate([{ name: 'Monday', type: 'league', seasons: [], createdAt: 1 }], [makeGame({ league: 'Monday' })])).toEqual([]);
  });
});

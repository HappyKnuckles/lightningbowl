import { League, Season } from 'src/app/core/models/league.model';
import { makeGame } from 'src/testing/fixtures';

import { mergeLeagues, seasonNameFromLeague } from './league-merge.utils';
import { seasonEndError } from './league.utils';

const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
let nextId = 0;
const game = (league: string, iso: string) => makeGame({ gameId: `g${++nextId}`, league, date: day(iso) + 72000000 });
const league = (name: string, seasons: Season[] = [], details: Partial<League> = {}): League => ({
  name,
  type: 'league',
  createdAt: 1,
  seasons,
  ...details,
});
const season = (name: string, start: string, details: Partial<Season> = {}): Season => ({ id: name, name, start: day(start), ...details });
const outline = (merged: League) => merged.seasons.map(({ name, start }) => [name, start]);

describe('mergeLeagues', () => {
  const rule = { basis: 220, percentage: 90 };

  it('makes leagues without seasons seasons of their own, each with its handicap', () => {
    const source = league('Monday 24/25', [], { handicap: rule });
    const target = league('Monday 25/26');
    const games = [
      game('Monday 24/25', '2024-09-09'),
      game('Monday 24/25', '2025-04-07'),
      game('Monday 25/26', '2025-09-08'),
      game('Other', '2020-01-01'),
    ];

    const { league: merged, regroupedGames } = mergeLeagues(source, target, games);

    expect(merged.name).toBe('Monday 25/26');
    expect(outline(merged)).toEqual([
      ['2024/25', day('2024-09-09')],
      ['2025/26', day('2025-09-08')],
    ]);
    expect(merged.seasons.map((entry) => entry.handicap)).toEqual([rule, undefined]);
    expect(merged.handicap).toBeUndefined();
    expect(regroupedGames).toBe(0);
  });

  it('puts the seasons of both in order and numbers names used twice', () => {
    const source = league('A', [season('2025', '2024-09-05', { end: day('2025-04-30') }), season('2026/27', '2026-09-03')]);
    const target = league('B', [{ ...season('2025', '2025-09-04'), id: 'b' }]);
    const games = [game('A', '2024-10-01'), game('A', '2026-10-01'), game('B', '2025-10-01')];

    const { league: merged, regroupedGames } = mergeLeagues(source, target, games);

    expect(outline(merged)).toEqual([
      ['2025 (2)', day('2024-09-05')],
      ['2025', day('2025-09-04')],
      ['2026/27', day('2026-09-03')],
    ]);
    expect(merged.seasons[0].end).toBe(day('2025-04-30'));
    expect(regroupedGames).toBe(0);
  });

  it('starts a season at its first game once an earlier season would take the games before its start', () => {
    const source = league('A', [season('2024/25', '2024-09-05')]);
    const target = league('B', [season('2025/26', '2025-10-15')]);
    const games = [game('A', '2024-10-01'), game('B', '2025-09-04'), game('B', '2025-10-20')];

    const { league: merged, regroupedGames } = mergeLeagues(source, target, games);

    expect(merged.seasons[1].start).toBe(day('2025-09-04'));
    expect(regroupedGames).toBe(0);
  });

  it('counts the games that change season where the dates overlap, and leaves seasons the form can save', () => {
    const source = league('A', [season('Fall', '2025-09-01', { end: day('2026-04-30') })]);
    const target = league('B', [season('Winter', '2026-01-05')]);
    const games = [game('A', '2025-10-01'), game('A', '2026-02-02'), game('A', '2026-03-02'), game('B', '2026-02-03')];

    const { league: merged, regroupedGames } = mergeLeagues(source, target, games);

    expect(regroupedGames).toBe(2);
    expect(merged.seasons[0]).not.toHaveProperty('end');
    expect(seasonEndError(merged.seasons)).toBeNull();
  });

  it('counts games after the end of a season that get into one', () => {
    const source = league('A', [season('2024/25', '2024-09-05', { end: day('2025-04-30') })]);
    const target = league('B', [season('2025', '2025-06-01')]);

    expect(mergeLeagues(source, target, [game('A', '2025-07-01'), game('B', '2025-07-01')]).regroupedGames).toBe(1);
  });

  it('keeps one of two seasons starting on the same day, the one with games', () => {
    const source = league('A', [season('From A', '2025-09-04', { handicap: rule })]);
    const target = league('B', [season('From B', '2025-09-04')]);

    const both = mergeLeagues(source, target, [game('A', '2025-10-01'), game('B', '2025-10-01')]);
    expect(outline(both.league)).toEqual([['From B', day('2025-09-04')]]);
    expect(both.regroupedGames).toBe(1);

    const onlySource = mergeLeagues(source, target, [game('A', '2025-10-01')]);
    expect(onlySource.league.seasons).toEqual([source.seasons[0]]);
    expect(onlySource.regroupedGames).toBe(0);
  });

  it('gives the same result when it is repeated after the target was saved', () => {
    const source = league('A', [season('2024/25', '2024-09-05')]);
    const target = league('B', [season('2025/26', '2025-09-04')]);
    const games = [game('A', '2024-10-01'), game('B', '2025-10-01')];
    const first = mergeLeagues(source, target, games).league;

    expect(mergeLeagues(source, first, games).league).toEqual(first);
  });

  it('adds no season for a league without games and seasons', () => {
    const { league: merged } = mergeLeagues(league('Empty'), league('B', [season('2025/26', '2025-09-04')]), []);
    expect(outline(merged)).toEqual([['2025/26', day('2025-09-04')]]);
    expect(mergeLeagues(league('Empty', [], { handicap: rule }), league('B'), []).league).toMatchObject({ seasons: [], handicap: rule });
  });

  it('keeps both notes and is only finished when both are', () => {
    const old = league('A', [], { finished: true, note: 'Lanes 1-8', createdAt: 5 });
    const running = league('B', [], { note: 'Team X', sanctioned: true, createdAt: 9 });

    const { league: merged } = mergeLeagues(old, running, []);

    expect(merged).toEqual({ name: 'B', type: 'league', createdAt: 5, seasons: [], sanctioned: true, note: 'Team X\nLanes 1-8' });
    expect(mergeLeagues(old, { ...running, finished: true }, []).league.finished).toBe(true);
  });
});

describe('seasonNameFromLeague', () => {
  const start = day('2024-09-09');

  it('reads the years in the name', () => {
    expect(seasonNameFromLeague('Monday 24/25', start)).toBe('2024/25');
    expect(seasonNameFromLeague('2024-2025 Monday', start)).toBe('2024/25');
    expect(seasonNameFromLeague('Monday 2024', start)).toBe('2024');
    expect(seasonNameFromLeague('Summer League 2024', start)).toBe('Summer 2024');
  });

  it("ignores numbers that aren't the season's years", () => {
    expect(seasonNameFromLeague('Monday', start)).toBeUndefined();
    expect(seasonNameFromLeague('Lanes 11-12', start)).toBeUndefined();
    expect(seasonNameFromLeague('Since 2010', start)).toBeUndefined();
  });
});

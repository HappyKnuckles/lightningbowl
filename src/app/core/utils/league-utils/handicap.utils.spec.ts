import { League } from 'src/app/core/models/league.model';
import { makeGame } from 'src/testing/fixtures';

import {
  calculateHandicaps,
  currentHandicap,
  handicapFromAverage,
  isScratchWithHandicap,
  normalizeHandicap,
  withSavedHandicaps,
} from './handicap.utils';

const at = (iso: string) => new Date(`${iso}T20:00:00`).getTime();
const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();

describe('handicap utils', () => {
  it('gives (basis − average) × percentage, rounded down, between 0 and the max', () => {
    expect(handicapFromAverage({ basis: 220, percentage: 90 }, 187.9)).toBe(29); // (220 − 187) × 0.9 = 29.7
    expect(handicapFromAverage({ basis: 200, percentage: 80 }, 150)).toBe(40);
    expect(handicapFromAverage({ basis: 200, percentage: 100 }, 230)).toBe(0);
    expect(handicapFromAverage({ basis: 220, percentage: 100, max: 50 }, 120)).toBe(50);
  });

  describe('calculateHandicaps', () => {
    const thursday: League = { name: 'Thursday', type: 'league', seasons: [], createdAt: 0, handicap: { basis: 220, percentage: 90 } };
    const leagues = (...list: League[]) => new Map(list.map((league) => [league.name, league]));

    it("uses the average before each game's day, so games of one night share a handicap", () => {
      const games = [
        makeGame({ gameId: 'w1g1', league: 'Thursday', date: at('2026-09-03'), totalScore: 180 }),
        makeGame({ gameId: 'w1g2', league: 'Thursday', date: at('2026-09-03') + 900000, totalScore: 200 }),
        makeGame({ gameId: 'w2g1', league: 'Thursday', date: at('2026-09-10'), totalScore: 150 }),
        makeGame({ gameId: 'w2g2', league: 'Thursday', date: at('2026-09-10') + 900000, totalScore: 230 }),
        makeGame({ gameId: 'w3g1', league: 'Thursday', date: at('2026-09-17'), totalScore: 190 }),
      ];

      const handicaps = calculateHandicaps(games, leagues(thursday));

      expect(handicaps.get('w1g1')).toBe(27); // no average before it and no starting average: the day's own, 190
      expect(handicaps.get('w1g2')).toBe(27);
      expect(handicaps.get('w2g1')).toBe(27); // avg 190 → 30 × 0.9
      expect(handicaps.get('w2g2')).toBe(27);
      expect(handicaps.get('w3g1')).toBe(27); // avg 190 again
    });

    it("uses each season's own rule and begins again with its starting average", () => {
      const league: League = {
        name: 'Thursday',
        type: 'league',
        createdAt: 0,
        seasons: [
          { id: 's', name: '2024/25', start: day('2024-09-05') },
          { id: 'a', name: '2025/26', start: day('2025-09-04'), handicap: { basis: 220, percentage: 90, startingAverage: 170 } },
          { id: 'b', name: '2026/27', start: day('2026-09-03'), handicap: { basis: 200, percentage: 100, startingAverage: 185 } },
        ],
      };
      const games = [
        makeGame({ gameId: 'scratch', league: 'Thursday', date: at('2025-01-09'), totalScore: 150 }),
        makeGame({ gameId: 'old', league: 'Thursday', date: at('2026-05-07'), totalScore: 220 }),
        makeGame({ gameId: 'new', league: 'Thursday', date: at('2026-09-03'), totalScore: 160 }),
      ];

      const handicaps = calculateHandicaps(games, leagues(league));

      expect(handicaps.get('old')).toBe(45); // (220 − 170) × 0.9
      expect(handicaps.get('new')).toBe(15); // (200 − 185) × 1
      expect(handicaps.has('scratch')).toBe(false);
    });

    it('gives games after the end of the season none, and no current handicap either', () => {
      const handicap = { basis: 220, percentage: 90, startingAverage: 170 };
      const league: League = {
        ...thursday,
        handicap: undefined,
        seasons: [{ id: 'a', name: '2024/25', start: day('2024-09-05'), end: day('2025-04-30'), handicap }],
      };
      const last = makeGame({ gameId: 'last', league: 'Thursday', date: at('2025-04-30') });
      const summer = makeGame({ gameId: 'summer', league: 'Thursday', date: at('2025-07-01'), handicap: { value: 10, league: 'Thursday' } });

      const handicaps = calculateHandicaps([last, summer], leagues(league));

      expect(handicaps.get('last')).toBe(45);
      expect(handicaps.has('summer')).toBe(false);
      expect(isScratchWithHandicap(summer, league)).toBe(true);
      expect(currentHandicap(league, [last, summer])).toBeUndefined();
    });

    it('leaves games of scratch events and practice alone', () => {
      const scratch: League = { name: 'Sunday', type: 'league', seasons: [], createdAt: 0 };
      const games = [makeGame({ gameId: 's', league: 'Sunday' }), makeGame({ gameId: 'p' })];

      expect(calculateHandicaps(games, leagues(thursday, scratch)).size).toBe(0);
    });
  });

  it("leaves a first day without a starting average open until it's over", () => {
    const league: League = { name: 'Thursday', type: 'league', seasons: [], createdAt: 0, handicap: { basis: 220, percentage: 90 } };
    const leagues = new Map([['Thursday', league]]);
    const games = [180, 200].map((totalScore, i) => makeGame({ gameId: `g${i}`, league: 'Thursday', date: at('2026-09-03') + i, totalScore }));

    expect(withSavedHandicaps(games, games, leagues, at('2026-09-03'))).toEqual(games);
    expect(withSavedHandicaps(games, games, leagues, at('2026-09-04')).map((game) => game.handicap)).toEqual([
      { value: 27, league: 'Thursday' },
      { value: 27, league: 'Thursday' },
    ]);
  });

  describe('currentHandicap', () => {
    const rule = { basis: 220, percentage: 90 };
    const league: League = {
      name: 'Thursday',
      type: 'league',
      createdAt: 0,
      seasons: [
        { id: 'a', name: '2024/25', start: day('2024-09-05'), handicap: rule },
        { id: 'b', name: '2025/26', start: day('2025-09-04'), handicap: { ...rule, startingAverage: 180 } },
      ],
    };
    const old = makeGame({ gameId: 'old', date: at('2025-01-09'), totalScore: 100 });

    it('counts every game of the running season, or its starting average until there are any', () => {
      expect(currentHandicap(league, [old])).toMatchObject({ average: 180, handicap: 36 });
      const games = [180, 201].map((totalScore, i) => makeGame({ gameId: `g${i}`, date: at('2025-09-11'), totalScore }));
      expect(currentHandicap(league, [old, ...games])).toMatchObject({ average: 190.5, handicap: 27 });
    });

    it('has no value without games or a starting average, and none at all for scratch events', () => {
      const event: League = { name: 'Cup', type: 'tournament', seasons: [], createdAt: 0 };
      expect(currentHandicap({ ...event, handicap: rule }, [])).toEqual({ rule });
      expect(currentHandicap(event, [old])).toBeUndefined();
    });
  });

  it('only keeps a rule with a basis and a percentage', () => {
    expect(normalizeHandicap({ basis: 220, percentage: 120, max: 60, startingAverage: -1 })).toEqual({ basis: 220, percentage: 100, max: 60 });
    expect(normalizeHandicap({ basis: 220 })).toBeUndefined();
    expect(normalizeHandicap('220')).toBeUndefined();
  });
});

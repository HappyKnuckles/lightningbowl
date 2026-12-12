import { GameDraft } from 'src/app/core/models/game.model';
import { makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';

import { LeaveStats } from 'src/app/core/models/stats.model';

import {
  draftTimeLabel,
  lastSession,
  leagueSummaries,
  leaveName,
  leaveTrend,
  patternAverage,
  recentForm,
  recentMilestones,
  recentSessions,
  sessionBaseline,
  sparklinePoints,
  spareToWorkOn,
  summarizeDraft,
  timeAgoLabel,
} from './session.utils';

const day = (n: number) => Date.UTC(2026, 0, n);

describe('session utils', () => {
  describe('recentSessions', () => {
    it('counts the games of one day in one league as one session, newest first', () => {
      const games = [
        makeGame({ gameId: 'a', date: day(1), totalScore: 150 }),
        makeGame({ gameId: 'b', date: day(2), totalScore: 200, league: 'Monday', isPractice: false }),
        makeGame({ gameId: 'c', date: day(2) + 1, totalScore: 210, league: 'Monday', isPractice: false }),
      ];

      expect(recentSessions(games, 3).map(({ title, date, gameCount, total }) => ({ title, date, gameCount, total }))).toEqual([
        { title: 'Monday', date: day(2) + 1, gameCount: 2, total: 410 },
        { title: 'Practice', date: day(1), gameCount: 1, total: 150 },
      ]);
    });

    it('joins single practice games of one day', () => {
      const games = [makeGame({ gameId: 'a', date: day(1), totalScore: 150 }), makeGame({ gameId: 'b', date: day(1) + 1, totalScore: 170 })];

      expect(recentSessions(games, 3).map((s) => s.gameCount)).toEqual([2]);
    });

    it('keeps league and practice of the same day apart', () => {
      const games = [makeGame({ gameId: 'a', date: day(1) }), makeGame({ gameId: 'b', date: day(1) + 1, league: 'Monday', isPractice: false })];

      expect(recentSessions(games, 3).map((s) => s.title)).toEqual(['Monday', 'Practice']);
    });

    it('stops at the limit', () => {
      const games = [1, 2, 3, 4].map((n) => makeGame({ gameId: `g${n}`, date: day(n) }));

      expect(recentSessions(games, 3).map((s) => s.date)).toEqual([day(4), day(3), day(2)]);
    });

    it('calls practice games practice even with a league set', () => {
      const games = [makeGame({ league: 'Monday', isPractice: true })];

      expect(recentSessions(games, 3)[0].title).toBe('Practice');
    });
  });

  describe('lastSession', () => {
    it('is undefined without games', () => {
      expect(lastSession([])).toBeUndefined();
    });

    it('takes the newest day in the newest league, games oldest first', () => {
      const games = [
        makeGame({ gameId: 'old', date: day(1), league: 'Monday', isPractice: false }),
        makeGame({ gameId: 'b', date: day(2) + 2, league: 'Monday', isPractice: false }),
        makeGame({ gameId: 'a', date: day(2) + 1, league: 'Monday', isPractice: false }),
        makeGame({ gameId: 'p', date: day(2), isPractice: true }),
      ];

      const session = lastSession(games);

      expect(session?.title).toBe('Monday');
      expect(session?.league).toBe('Monday');
      expect(session?.games.map((game) => game.gameId)).toEqual(['a', 'b']);
    });
  });

  describe('sessionBaseline', () => {
    const games = [
      makeGame({ gameId: 'now', date: day(3), league: 'Monday', isPractice: false }),
      makeGame({ gameId: 'monday', date: day(1), league: 'Monday', isPractice: false }),
      makeGame({ gameId: 'tuesday', date: day(1), league: 'Tuesday', isPractice: false }),
      makeGame({ gameId: 'practice', date: day(2) }),
    ];

    it("measures a league night against the league's other games", () => {
      expect(sessionBaseline(games, lastSession(games)!).map((game) => game.gameId)).toEqual(['monday']);
    });

    it('measures practice against every other game', () => {
      const practice = lastSession(games.slice(1))!;

      expect(sessionBaseline(games.slice(1), practice).map((game) => game.gameId)).toEqual(['monday', 'tuesday']);
    });
  });

  describe('patternAverage', () => {
    it('averages the games on a pattern, once there are enough', () => {
      const games = [200, 180, 160].map((totalScore, i) => makeGame({ gameId: `g${i}`, totalScore, patterns: ['Shark'] }));

      expect(patternAverage(games, 'Shark', 3)).toBe(180);
      expect(patternAverage(games, 'Shark', 4)).toBeUndefined();
      expect(patternAverage(games, 'Bear', 1)).toBeUndefined();
    });
  });

  describe('leaveTrend', () => {
    const leave = (pins: number[], occurrences: number, pickups: number): LeaveStats => ({
      pins,
      occurrences,
      pickups,
      pickupPercentage: (pickups / occurrences) * 100,
    });

    it('picks the leave missed most lately and how it went before', () => {
      expect(leaveTrend([leave([10], 6, 2), leave([7], 5, 4)], [leave([10], 10, 6)], 5)).toEqual({ leave: leave([10], 6, 2), before: 60 });
    });

    it('leaves out the earlier rate when it came up too rarely', () => {
      expect(leaveTrend([leave([3, 10], 6, 2)], [leave([10, 3], 2, 1)], 5)?.before).toBeUndefined();
    });

    it('is undefined without a leave seen often enough lately', () => {
      expect(leaveTrend([leave([10], 4, 0)], [], 5)).toBeUndefined();
    });
  });

  describe('leaveName', () => {
    it('names one pin or lists several', () => {
      expect(leaveName([10])).toBe('10 pin');
      expect(leaveName([3, 6, 10])).toBe('3 · 6 · 10');
    });
  });

  describe('recentForm', () => {
    it('is undefined without games', () => {
      expect(recentForm([], 10, 0)).toBeUndefined();
    });

    it('averages the newest games and compares them with the overall average', () => {
      const games = [100, 200, 180, 220].map((score, i) => makeGame({ gameId: `g${i}`, date: day(i + 1), totalScore: score }));

      const form = recentForm(games, 3, 175);

      expect(form?.average).toBe(200);
      expect(form?.difference).toBe(25);
      expect(form?.scores).toEqual([200, 180, 220]);
    });
  });

  describe('leagueSummaries', () => {
    it('is empty with only practice games', () => {
      expect(leagueSummaries([makeGame({ isPractice: true, league: 'Monday' })], 3)).toEqual([]);
    });

    it('averages each league and takes its newest session, newest league first', () => {
      const games = [
        makeGame({ gameId: 'old', date: day(1), league: 'Tuesday', totalScore: 150, patterns: ['Shark'] }),
        makeGame({ gameId: 'm0', date: day(2), league: 'Monday', totalScore: 100 }),
        makeGame({ gameId: 'a', date: day(3), league: 'Monday', isSeries: true, seriesId: 's', patterns: ['Chameleon'], totalScore: 200 }),
        makeGame({ gameId: 'b', date: day(3) + 1, league: 'Monday', isSeries: true, seriesId: 's', patterns: ['Chameleon'], totalScore: 210 }),
        makeGame({ gameId: 'practice', date: day(4), isPractice: true }),
      ];

      expect(leagueSummaries(games, 3)).toEqual([
        { league: 'Monday', average: 170, lastTotal: 410, lastGameCount: 2, patterns: ['Chameleon'], lastDate: day(3) + 1 },
        { league: 'Tuesday', average: 150, lastTotal: 150, lastGameCount: 1, patterns: ['Shark'], lastDate: day(1) },
      ]);
    });

    it('leaves out leagues not bowled since `since`', () => {
      const games = [makeGame({ gameId: 'a', league: 'Old', date: day(1) }), makeGame({ gameId: 'b', league: 'Monday', date: day(10) })];

      expect(leagueSummaries(games, 3, day(5)).map((row) => row.league)).toEqual(['Monday']);
    });

    it('stops at the limit', () => {
      const games = ['A', 'B', 'C'].map((league, i) => makeGame({ gameId: league, league, date: day(i + 1) }));

      expect(leagueSummaries(games, 2).map((row) => row.league)).toEqual(['C', 'B']);
    });
  });

  describe('recentMilestones', () => {
    const history = (scores: number[]) =>
      scores.map((totalScore, i) => makeGame({ gameId: `g${i}`, date: day(i + 1), totalScore, isPractice: true }));

    it('reports a new high game once there is a history to beat', () => {
      const games = history([...Array(10).fill(180), 245]);

      expect(recentMilestones(games, day(11), 3)).toEqual([{ kind: 'high-game', title: 'New high game · 245', detail: 'Practice', date: day(11) }]);
    });

    it('does not call one of the first games a record, and ignores anything before `since`', () => {
      expect(recentMilestones(history([150, 200, 250]), day(1), 3)).toEqual([]);
      expect(recentMilestones(history([...Array(10).fill(180), 245]), day(12), 3)).toEqual([]);
    });

    it('mentions a perfect game instead of the high game it is', () => {
      const games = history(Array(10).fill(180));
      games.push(makeGame({ gameId: 'p', date: day(20), totalScore: 300, isPerfect: true, isClean: true, league: 'Monday' }));

      expect(recentMilestones(games, day(15), 3).map((m) => m.title)).toEqual(['First perfect game']);
    });

    it('marks the first clean game and round game counts', () => {
      const games = history(Array(50).fill(150));
      games[49] = { ...games[49], isClean: true };

      expect(recentMilestones(games, day(50), 3).map((m) => m.kind)).toEqual(['clean', 'games']);
    });

    it('compares a series only with series of the same length', () => {
      const series = (id: string, d: number, scores: number[]) =>
        scores.map((totalScore, i) =>
          makeGame({ gameId: `${id}${i}`, date: day(d) + i, totalScore, isSeries: true, seriesId: id, league: 'Monday' }),
        );
      const games = [
        ...series('a', 1, [150, 150, 150]),
        ...series('b', 2, [160, 160, 160]),
        ...series('c', 3, [170, 170, 170]),
        ...series('long', 4, [200, 200, 200, 200]),
        ...series('d', 5, [200, 200, 200]),
      ];

      expect(recentMilestones(games, day(4), 3).filter((m) => m.kind === 'high-series')).toEqual([
        { kind: 'high-series', title: 'New high 3-game series · 600', detail: 'Monday', date: day(5) + 2 },
      ]);
    });
  });

  describe('spareToWorkOn', () => {
    const leave = (pins: number[], occurrences: number, pickups: number): LeaveStats => ({
      pins,
      occurrences,
      pickups,
      pickupPercentage: (pickups / occurrences) * 100,
    });

    it('picks the leave missed most often, among those seen often enough', () => {
      const leaves = [leave([10], 20, 12), leave([7], 10, 7), leave([7, 10], 3, 0)];

      expect(spareToWorkOn(leaves, 5)?.pins).toEqual([10]);
    });

    it('breaks a tie by the lower pickup rate, and skips leaves never missed', () => {
      expect(spareToWorkOn([leave([10], 10, 6), leave([7], 6, 2)], 5)?.pins).toEqual([7]);
      expect(spareToWorkOn([leave([10], 10, 10)], 5)).toBeUndefined();
    });
  });

  describe('timeAgoLabel', () => {
    const now = Date.UTC(2026, 4, 20, 12);

    it('counts minutes, hours and days, then gives the date', () => {
      expect(timeAgoLabel(now - 20_000, now)).toBe('just now');
      expect(timeAgoLabel(now - 5 * 60_000, now)).toBe('5 min ago');
      expect(timeAgoLabel(now - 3 * 3_600_000, now)).toBe('3 h ago');
      expect(timeAgoLabel(now - 30 * 3_600_000, now)).toBe('yesterday');
      expect(timeAgoLabel(now - 4 * 86_400_000, now)).toBe('4 days ago');
      expect(timeAgoLabel(now - 10 * 86_400_000, now)).toBe('May 10');
    });
  });

  describe('sparklinePoints', () => {
    it('puts the lowest score at the bottom and the highest at the top', () => {
      expect(sparklinePoints([100, 200, 150], 100, 40)).toBe('0,40 50,0 100,20');
    });

    it('draws a flat run through the middle', () => {
      expect(sparklinePoints([150, 150], 100, 40)).toBe('0,20 100,20');
    });

    it('is empty without scores', () => {
      expect(sparklinePoints([], 100, 40)).toBe('');
    });
  });

  describe('summarizeDraft', () => {
    const draft = (overrides: Partial<GameDraft>): GameDraft => ({
      timestamp: 0,
      games: [makeGame()],
      pinModeState: [],
      totalScores: [0],
      maxScores: [300],
      isPinInputMode: true,
      selectedMode: 'Single',
      gameIndex: 'Game 1',
      segments: ['Game 1'],
      ...overrides,
    });

    it('names the series game and where it stands', () => {
      const frames = makeFrames().map((frame, i) => (i < 6 ? makeFrame(i, [makeThrow(0, [])]) : frame));
      const games = [makeGame(), makeGame({ frames, league: 'Monday' })];

      const summary = summarizeDraft(
        draft({ games, totalScores: [211, 90], selectedMode: '3-Series', gameIndex: 'Game 2', segments: ['Game 1', 'Game 2', 'Game 3'] }),
      );

      expect(summary).toEqual({ title: '3-Series · Game 2', detail: 'Frame 6 · 90 so far · Monday' });
    });

    it('calls a lone game a single game', () => {
      const frames = [makeFrame(0, [makeThrow(0, [1, 2, 3])]), ...makeFrames().slice(1)];

      expect(summarizeDraft(draft({ games: [makeGame({ frames })], totalScores: [7] }))).toEqual({
        title: 'Single game',
        detail: 'Frame 1 · 7 so far',
      });
    });
  });

  describe('draftTimeLabel', () => {
    const at = (h: number, m: number, d = 9) => new Date(2026, 11, d, h, m).getTime();

    it('says today for a draft from today', () => {
      expect(draftTimeLabel(at(19, 42), at(21, 0))).toBe('today, 19:42');
    });

    it('gives the date for an older draft', () => {
      expect(draftTimeLabel(at(19, 42, 8), at(9, 0))).toBe('Dec 8, 19:42');
    });
  });
});

import { GameDraft } from 'src/app/core/models/game.model';
import { makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';

import { draftTimeLabel, lastLeagueNight, recentForm, recentSessions, sparklinePoints, summarizeDraft } from './session.utils';

const day = (n: number) => Date.UTC(2026, 0, n);

describe('session utils', () => {
  describe('recentSessions', () => {
    it('counts the games of a series as one session, newest first', () => {
      const games = [
        makeGame({ gameId: 'a', date: day(1), totalScore: 150 }),
        makeGame({ gameId: 'b', date: day(2), totalScore: 200, isSeries: true, seriesId: 's', league: 'Monday', isPractice: false }),
        makeGame({ gameId: 'c', date: day(2) + 1, totalScore: 210, isSeries: true, seriesId: 's', league: 'Monday', isPractice: false }),
      ];

      expect(recentSessions(games, 3)).toEqual([
        { key: 's', title: 'Monday', date: day(2) + 1, gameCount: 2, total: 410 },
        { key: 'a', title: 'Practice', date: day(1), gameCount: 1, total: 150 },
      ]);
    });

    it('stops at the limit', () => {
      const games = [1, 2, 3, 4].map((n) => makeGame({ gameId: `g${n}`, date: day(n) }));

      expect(recentSessions(games, 3).map((s) => s.key)).toEqual(['g4', 'g3', 'g2']);
    });

    it('calls practice games practice even with a league set', () => {
      const games = [makeGame({ league: 'Monday', isPractice: true })];

      expect(recentSessions(games, 3)[0].title).toBe('Practice');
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

  describe('lastLeagueNight', () => {
    it('is undefined with only practice games', () => {
      expect(lastLeagueNight([makeGame({ isPractice: true })])).toBeUndefined();
    });

    it('takes league, pattern and game count of the newest league session', () => {
      const games = [
        makeGame({ gameId: 'old', date: day(1), league: 'Tuesday' }),
        makeGame({ gameId: 'a', date: day(3), league: 'Monday', isSeries: true, seriesId: 's', patterns: ['Chameleon'] }),
        makeGame({ gameId: 'b', date: day(3) + 1, league: 'Monday', isSeries: true, seriesId: 's', patterns: ['Chameleon'] }),
        makeGame({ gameId: 'practice', date: day(4), isPractice: true }),
      ];

      expect(lastLeagueNight(games)).toEqual({ league: 'Monday', patterns: ['Chameleon'], gameCount: 2 });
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

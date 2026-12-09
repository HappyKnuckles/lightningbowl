import { Game, GameDraft } from 'src/app/core/models/game.model';

/** One sitting at the lanes: a saved series, or a single game on its own. */
export interface SessionSummary {
  key: string;
  title: string;
  date: number;
  gameCount: number;
  total: number;
}

/** How the last few games went against the bowler's average over everything. */
export interface RecentForm {
  /** Average of the recent games. */
  average: number;
  /** Recent average minus the overall average; positive is better. */
  difference: number;
  /** Scores of the recent games, oldest first, for the trend line. */
  scores: number[];
}

/** The league and pattern bowled last, to start the next league night with. */
export interface LeagueNight {
  league: string;
  patterns: string[];
  gameCount: number;
}

/** What the Home card says about a game or series left unfinished. */
export interface DraftSummary {
  title: string;
  detail: string;
}

const newestFirst = (games: Game[]): Game[] => [...games].sort((a, b) => b.date - a.date);

const isLeagueGame = (game: Game): boolean => !!game.league && game.league !== 'New' && !game.isPractice;

const sessionKey = (game: Game): string => (game.isSeries && game.seriesId ? game.seriesId : game.gameId);

/** The newest sessions, newest first. Games of one series count as one session. */
export function recentSessions(games: Game[], limit: number): SessionSummary[] {
  const sessions = new Map<string, SessionSummary>();

  for (const game of newestFirst(games)) {
    const key = sessionKey(game);
    const session = sessions.get(key);
    if (session) {
      session.gameCount++;
      session.total += game.totalScore;
      continue;
    }
    if (sessions.size === limit) break;
    sessions.set(key, {
      key,
      title: isLeagueGame(game) ? game.league! : 'Practice',
      date: game.date,
      gameCount: 1,
      total: game.totalScore,
    });
  }

  return [...sessions.values()];
}

/** Form over the last `count` games, or undefined without any games. */
export function recentForm(games: Game[], count: number, overallAverage: number): RecentForm | undefined {
  const recent = newestFirst(games).slice(0, count);
  if (recent.length === 0) return undefined;

  const average = recent.reduce((sum, game) => sum + game.totalScore, 0) / recent.length;
  return {
    average,
    difference: average - overallAverage,
    scores: recent.map((game) => game.totalScore).reverse(),
  };
}

/** The most recent league session: its league, pattern and how many games it had. */
export function lastLeagueNight(games: Game[]): LeagueNight | undefined {
  const sorted = newestFirst(games);
  const last = sorted.find(isLeagueGame);
  if (!last) return undefined;

  const key = sessionKey(last);
  return {
    league: last.league!,
    patterns: last.patterns ?? [],
    gameCount: sorted.filter((game) => sessionKey(game) === key).length,
  };
}

/**
 * SVG polyline points for a trend line of `scores`, drawn into a `width` × `height` box.
 * The lowest score sits at the bottom and the highest at the top; a flat run sits in the middle.
 */
export function sparklinePoints(scores: number[], width: number, height: number): string {
  if (scores.length === 0) return '';
  const min = Math.min(...scores);
  const range = Math.max(...scores) - min;
  const step = scores.length > 1 ? width / (scores.length - 1) : 0;

  return scores
    .map((score, i) => {
      const y = range === 0 ? height / 2 : height - ((score - min) / range) * height;
      return `${+(i * step).toFixed(1)},${+y.toFixed(1)}`;
    })
    .join(' ');
}

/** Title and one detail line for the game or series a draft holds. */
export function summarizeDraft(draft: GameDraft): DraftSummary {
  const index = Math.max(0, draft.segments.indexOf(draft.gameIndex));
  const game = draft.games[index];
  const isSeries = draft.selectedMode !== 'Single';

  const framesBowled = (game?.frames ?? []).filter((frame) => (frame.throws?.length ?? 0) > 0).length;
  const parts = [`Frame ${Math.max(1, framesBowled)}`, `${draft.totalScores[index] ?? 0} so far`];
  if (game && isLeagueGame(game)) parts.push(game.league!);

  return {
    title: isSeries ? `${draft.selectedMode} · ${draft.gameIndex}` : 'Single game',
    detail: parts.join(' · '),
  };
}

/** "today, 19:42" for a time today, otherwise the date and time ("May 12, 19:42"). */
export function draftTimeLabel(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date(now).toDateString()) return `today, ${time}`;
  return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`;
}

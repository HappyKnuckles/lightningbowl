import { Game, GameDraft } from 'src/app/core/models/game.model';
import { LeaveStats } from 'src/app/core/models/stats.model';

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

/** One league at a glance, and what its next night usually looks like. */
export interface LeagueSummary {
  league: string;
  /** Average over every game bowled in the league. */
  average: number;
  /** Pin total and game count of the newest session, the usual night to start again. */
  lastTotal: number;
  lastGameCount: number;
  /** Patterns of the newest session. */
  patterns: string[];
  lastDate: number;
}

/** Something worth a mention: a record, a first, or a round number of games. */
export interface Milestone {
  kind: 'high-game' | 'high-series' | 'perfect' | 'clean' | 'games';
  title: string;
  /** League or "Practice", for the line under the title. */
  detail: string;
  date: number;
}

/** What the Home card says about a game or series left unfinished. */
export interface DraftSummary {
  title: string;
  detail: string;
}

const newestFirst = (games: Game[]): Game[] => [...games].sort((a, b) => b.date - a.date);

const isLeagueGame = (game: Game): boolean => !!game.league && game.league !== 'New' && !game.isPractice;

const sessionTitle = (game: Game): string => (isLeagueGame(game) ? game.league! : 'Practice');
/** One session is one day at one league, or one day of practice. */
const sessionKey = (game: Game): string => `${new Date(game.date).toDateString()}|${sessionTitle(game)}`;

/** The newest sessions, newest first. Games bowled on one day in one league (or as practice) count as one session. */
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
      title: sessionTitle(game),
      date: game.date,
      gameCount: 1,
      total: game.totalScore,
    });
  }

  return [...sessions.values()];
}

/** The newest session with its games, oldest first; `league` is set for a league night. */
export interface LastSession {
  title: string;
  league?: string;
  date: number;
  games: Game[];
}

export function lastSession(games: Game[]): LastSession | undefined {
  const sorted = newestFirst(games);
  if (sorted.length === 0) return undefined;
  const newest = sorted[0];
  const key = sessionKey(newest);
  return {
    title: sessionTitle(newest),
    league: isLeagueGame(newest) ? newest.league : undefined,
    date: newest.date,
    games: sorted.filter((game) => sessionKey(game) === key).reverse(),
  };
}

/**
 * What a session is measured against: the league's other games for a league night, every other game for practice.
 * Empty when there is nothing else to compare with.
 */
export function sessionBaseline(games: Game[], session: LastSession): Game[] {
  const own = new Set(session.games.map((game) => game.gameId));
  return games.filter((game) => !own.has(game.gameId) && (!session.league || (isLeagueGame(game) && game.league === session.league)));
}

/** Average over the games bowled on `pattern`, once there are at least `minGames` of them. */
export function patternAverage(games: Game[], pattern: string, minGames: number): number | undefined {
  const onPattern = games.filter((game) => game.patterns?.includes(pattern));
  if (onPattern.length < minGames) return undefined;
  return onPattern.reduce((sum, game) => sum + game.totalScore, 0) / onPattern.length;
}

/** The spare missed most lately, and how it went before, when it came up often enough then too. */
export interface LeaveTrend {
  leave: LeaveStats;
  /** Pickup % before the recent games, if seen at least as often as the minimum. */
  before?: number;
}

export function leaveTrend(recent: LeaveStats[], earlier: LeaveStats[], minOccurrences: number): LeaveTrend | undefined {
  const leave = spareToWorkOn(recent, minOccurrences);
  if (!leave) return undefined;
  const pinsKey = (pins: number[]): string => [...pins].sort((a, b) => a - b).join();
  const past = earlier.find((other) => pinsKey(other.pins) === pinsKey(leave.pins));
  return { leave, before: past && past.occurrences >= minOccurrences ? past.pickupPercentage : undefined };
}

/** "10 pin" for one pin, "3 · 6 · 10" for several, the way the pin pad names a leave. */
export function leaveName(pins: number[]): string {
  return pins.length === 1 ? `${pins[0]} pin` : pins.join(' · ');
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

/**
 * Each league bowled in since `since`, newest night first: its average over all its games and the
 * last session's setup. A league not bowled since then is left out.
 */
export function leagueSummaries(games: Game[], limit: number, since = 0): LeagueSummary[] {
  const byLeague = new Map<string, Game[]>();
  for (const game of newestFirst(games).filter(isLeagueGame)) {
    const list = byLeague.get(game.league!) ?? [];
    list.push(game);
    byLeague.set(game.league!, list);
  }

  return [...byLeague.entries()]
    .filter(([, leagueGames]) => leagueGames[0].date >= since)
    .slice(0, limit)
    .map(([league, leagueGames]) => {
      const newest = leagueGames[0];
      const lastSession = leagueGames.filter((game) => sessionKey(game) === sessionKey(newest));
      return {
        league,
        average: leagueGames.reduce((sum, game) => sum + game.totalScore, 0) / leagueGames.length,
        lastTotal: lastSession.reduce((sum, game) => sum + game.totalScore, 0),
        lastGameCount: lastSession.length,
        patterns: newest.patterns ?? [],
        lastDate: newest.date,
      };
    });
}

/** Round game counts that earn a mention. */
const GAME_MILESTONES = [50, 100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000];
/** Games or series of a length needed before a new best counts as a record, not as just the first few. */
const RECORD_HISTORY = 10;
const SERIES_RECORD_HISTORY = 3;

/**
 * Records, firsts and round numbers reached since `since`, newest first.
 * A perfect game is mentioned instead of the high game it also is.
 */
export function recentMilestones(games: Game[], since: number, limit: number): Milestone[] {
  const oldestFirst = [...games].sort((a, b) => a.date - b.date);
  const milestones: Milestone[] = [];
  const detailOf = (game: Game): string => (isLeagueGame(game) ? game.league! : 'Practice');

  let highGame = 0;
  let cleanSeen = false;
  let perfectSeen = false;
  oldestFirst.forEach((game, index) => {
    const inWindow = game.date >= since;
    const detail = detailOf(game);
    const count = index + 1;

    if (game.isPerfect) {
      if (inWindow) milestones.push({ kind: 'perfect', title: perfectSeen ? 'Perfect game' : 'First perfect game', detail, date: game.date });
      perfectSeen = true;
    } else if (game.totalScore > highGame && index >= RECORD_HISTORY && inWindow) {
      milestones.push({ kind: 'high-game', title: `New high game · ${game.totalScore}`, detail, date: game.date });
    }
    if (game.isClean && !cleanSeen) {
      if (inWindow && !game.isPerfect)
        milestones.push({ kind: 'clean', title: 'First clean game', detail: `${detail} · ${game.totalScore}`, date: game.date });
      cleanSeen = true;
    }
    if (inWindow && GAME_MILESTONES.includes(count)) {
      milestones.push({ kind: 'games', title: `${count} games bowled`, detail, date: game.date });
    }
    highGame = Math.max(highGame, game.totalScore);
  });

  // Series records, each length against its own: a 4-game total is no record over 3-game ones.
  const series = new Map<string, { total: number; count: number; date: number; detail: string }>();
  for (const game of oldestFirst) {
    if (!game.isSeries || !game.seriesId) continue;
    const entry = series.get(game.seriesId) ?? { total: 0, count: 0, date: 0, detail: detailOf(game) };
    entry.total += game.totalScore;
    entry.count++;
    entry.date = Math.max(entry.date, game.date);
    series.set(game.seriesId, entry);
  }
  const bestByLength = new Map<number, { best: number; seen: number }>();
  for (const entry of [...series.values()].sort((a, b) => a.date - b.date)) {
    const record = bestByLength.get(entry.count) ?? { best: 0, seen: 0 };
    if (entry.total > record.best && record.seen >= SERIES_RECORD_HISTORY && entry.date >= since) {
      milestones.push({ kind: 'high-series', title: `New high ${entry.count}-game series · ${entry.total}`, detail: entry.detail, date: entry.date });
    }
    bestByLength.set(entry.count, { best: Math.max(record.best, entry.total), seen: record.seen + 1 });
  }

  return milestones.sort((a, b) => b.date - a.date).slice(0, limit);
}

/**
 * The spare worth practising: of the leaves seen at least `minOccurrences` times, the one missed
 * most often; a lower pickup rate breaks a tie.
 */
export function spareToWorkOn(leaves: LeaveStats[], minOccurrences: number): LeaveStats | undefined {
  const misses = (leave: LeaveStats): number => leave.occurrences - leave.pickups;
  return leaves
    .filter((leave) => leave.occurrences >= minOccurrences && misses(leave) > 0)
    .sort((a, b) => misses(b) - misses(a) || a.pickupPercentage - b.pickupPercentage)[0];
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then the date ("May 12"). */
export function timeAgoLabel(timestamp: number, now = Date.now()): string {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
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

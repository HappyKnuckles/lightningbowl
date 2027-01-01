import { FILTER_ALL } from '../../constants/app.constants';
import { Game } from '../../models/game.model';
import { League, LeagueType, Season, SeasonRange } from '../../models/league.model';
import { normalizeHandicap } from './handicap.utils';

/** Start of the local day `date` is in. */
export function startOfDay(date: number): number {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day.getTime();
}

/** Start of the local day after the one `date` is in. */
export function startOfNextDay(date: number): number {
  const day = new Date(date);
  day.setHours(24, 0, 0, 0);
  return day.getTime();
}

/** "2026/27" for a season starting in the second half of a year (most leagues), "2026" otherwise. */
export function defaultSeasonName(start: number): string {
  const date = new Date(start);
  const year = date.getFullYear();
  return date.getMonth() >= 6 ? `${year}/${String((year + 1) % 100).padStart(2, '0')}` : `${year}`;
}

export function newSeasonId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function sortSeasons(seasons: Season[]): Season[] {
  return [...seasons].sort((a, b) => a.start - b.start);
}

export function createLeague(name: string, type: LeagueType = 'league', seasons: Season[] = []): League {
  return { name, type, seasons: sortSeasons(seasons), createdAt: Date.now() };
}

/** Names that mean something else in the app: games without a league, and every league in the filter. */
const RESERVED_LEAGUE_NAMES = ['practice', FILTER_ALL];

export function isReservedLeagueName(name: string): boolean {
  return RESERVED_LEAGUE_NAMES.includes(name.trim().toLowerCase());
}

/** Once a league has seasons, each has its own handicap rule: the league's goes to the seasons without one. */
function withHandicapPerSeason(league: League): League {
  const { handicap, ...rest } = league;
  if (!handicap || league.seasons.length === 0) return league;
  return { ...rest, seasons: league.seasons.map((season) => ({ ...season, handicap: season.handicap ?? handicap })) };
}

/**
 * A league as stored. Before leagues had a type and seasons they were saved as their plain name;
 * those load as leagues without seasons.
 */
export function normalizeLeague(value: unknown): League | null {
  if (typeof value === 'string') {
    return value.trim() ? { name: value, type: 'league', seasons: [], createdAt: 0 } : null;
  }
  if (!value || typeof value !== 'object') return null;
  const stored = value as Partial<League>;
  if (typeof stored.name !== 'string' || !stored.name.trim()) return null;
  const seasons = Array.isArray(stored.seasons)
    ? stored.seasons.filter((season): season is Season => !!season && typeof season.start === 'number' && typeof season.name === 'string')
    : [];
  const league: League = {
    name: stored.name,
    type: stored.type === 'tournament' ? 'tournament' : 'league',
    seasons: sortSeasons(
      seasons.map(({ handicap: storedHandicap, end, ...season }) => {
        const handicap = normalizeHandicap(storedHandicap);
        const hasEnd = typeof end === 'number' && end >= season.start;
        return { ...season, id: season.id || newSeasonId(), ...(hasEnd && { end }), ...(handicap && { handicap }) };
      }),
    ),
    createdAt: typeof stored.createdAt === 'number' ? stored.createdAt : 0,
  };
  if (stored.finished === true) league.finished = true;
  if (stored.sanctioned === true) league.sanctioned = true;
  if (typeof stored.note === 'string' && stored.note.trim()) league.note = stored.note;
  const handicap = normalizeHandicap(stored.handicap);
  if (handicap) league.handicap = handicap;
  if (stored.needsReview === true) league.needsReview = true;
  return withHandicapPerSeason(league);
}

/** Whether a league is stored the way it's saved now. Leagues from before seasons are plain names. */
export function isCurrentLeagueShape(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const stored = value as Partial<League>;
  return (
    (stored.type === 'league' || stored.type === 'tournament') &&
    typeof stored.createdAt === 'number' &&
    Array.isArray(stored.seasons) &&
    stored.seasons.every((season) => !!season?.id)
  );
}

/**
 * Leagues to save so the stored ones match the games: a league for every name games refer to that has
 * none stored (older versions and imports could leave those behind), marked for the user to set up,
 * and leagues without a creation date (plain names had none) take the date of their first game.
 */
export function leaguesToMigrate(leagues: League[], games: Game[]): League[] {
  const firstGameDates = new Map<string, number>();
  for (const game of games) {
    if (!game.league?.trim()) continue;
    const date = Number.isFinite(game.date) ? game.date : Infinity;
    firstGameDates.set(game.league, Math.min(firstGameDates.get(game.league) ?? Infinity, date));
  }
  const firstGameDate = (name: string) => {
    const date = firstGameDates.get(name);
    return date !== undefined && Number.isFinite(date) ? date : undefined;
  };

  const known = new Set(leagues.map((league) => league.name));
  const dated = leagues.flatMap((league) => {
    const date = league.createdAt === 0 ? firstGameDate(league.name) : undefined;
    return date === undefined ? [] : [{ ...league, createdAt: date }];
  });
  const missing = [...firstGameDates.keys()]
    .filter((name) => !known.has(name))
    .map((name) => ({ ...createLeague(name), createdAt: firstGameDate(name) ?? Date.now(), needsReview: true }));
  return [...dated, ...missing];
}

/** Each season with the dates it covers: through its end or until the next one starts, the first one from the beginning. */
export function seasonRanges(league: League | undefined): SeasonRange[] {
  const seasons = sortSeasons(league?.seasons ?? []);
  return seasons.map((season, index) => {
    const nextStart = seasons[index + 1]?.start;
    const end = season.end === undefined ? undefined : startOfNextDay(season.end);
    return {
      season,
      from: index === 0 ? undefined : season.start,
      to: end !== undefined && nextStart !== undefined ? Math.min(end, nextStart) : (end ?? nextStart),
    };
  });
}

export function isInRange(date: number, range: Pick<SeasonRange, 'from' | 'to'>): boolean {
  return (range.from === undefined || date >= range.from) && (range.to === undefined || date < range.to);
}

/** The season a game played on `date` belongs to; undefined after a season's end, until the next one starts. */
export function seasonForDate(league: League | undefined, date: number): Season | undefined {
  return seasonRanges(league).find((range) => isInRange(date, range))?.season;
}

/** The season running now, which games played now count toward (the first one if none has started yet). */
export function currentSeason(league: League | undefined, now = Date.now()): Season | undefined {
  return seasonForDate(league, now);
}

/** The season running now or, when none is, the last one that ended. */
export function latestSeason(league: League | undefined, now = Date.now()): Season | undefined {
  const started = sortSeasons(league?.seasons ?? []).filter((season) => season.start <= now);
  return currentSeason(league, now) ?? started[started.length - 1];
}

/** What is wrong with the ends of the seasons, for the user; null when they fit. */
export function seasonEndError(seasons: Season[]): string | null {
  const sorted = sortSeasons(seasons);
  for (const [index, { name, start, end }] of sorted.entries()) {
    if (end === undefined) continue;
    if (end < start) return `"${name}" can't end before it starts.`;
    const next = sorted[index + 1];
    if (next && end >= next.start) return `"${name}" must end before "${next.name}" starts.`;
  }
  return null;
}

export function gamesInSeason(games: Game[], league: League | undefined, seasonId: string): Game[] {
  const range = seasonRanges(league).find((candidate) => candidate.season.id === seasonId);
  return range ? games.filter((game) => isInRange(game.date, range)) : [];
}

/**
 * The league with a new season added. A league that had no seasons yet gets one more before it for
 * the games already played, so they don't all end up in the new season (the first season takes
 * everything before the second).
 */
export function withNewSeason(league: League, season: Omit<Season, 'id'>, firstGameDate?: number): League {
  const start = startOfDay(season.start);
  const seasons = [...league.seasons];
  if (seasons.length === 0 && firstGameDate !== undefined && startOfDay(firstGameDate) < start) {
    const previousStart = startOfDay(firstGameDate);
    seasons.push({ id: newSeasonId(), name: defaultSeasonName(previousStart), start: previousStart });
  }
  const added: Season = { id: newSeasonId(), name: uniqueName(season.name.trim() || defaultSeasonName(start), seasons), start };
  return { ...league, seasons: sortSeasons([...seasons, added]) };
}

/** "2026/27", or "2026/27 (2)" when a season already has that name (a second season in the same year). */
export function uniqueName(name: string, seasons: Season[]): string {
  const taken = new Set(seasons.map((season) => season.name));
  let candidate = name;
  for (let count = 2; taken.has(candidate); count++) candidate = `${name} (${count})`;
  return candidate;
}

/** The suggested next season: starting today, named after the date. */
export function nextSeasonDraft(now = Date.now()): Omit<Season, 'id'> {
  const start = startOfDay(now);
  return { name: defaultSeasonName(start), start };
}

/** "2026-09-03" for a date input, in local time. */
export function toDateInput(date: number): string {
  const day = new Date(date);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** Local start of the day of a "2026-09-03" date input; undefined when it isn't a date. */
export function fromDateInput(value: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? undefined : date.getTime();
}

/** "37,5" and "37.5" both read as 37.5; empty or not a number is undefined. */
export function parseNumber(value: string): number | undefined {
  const text = value.trim().replace(',', '.');
  if (text === '') return undefined;
  const number = Number(text);
  return Number.isFinite(number) ? number : undefined;
}

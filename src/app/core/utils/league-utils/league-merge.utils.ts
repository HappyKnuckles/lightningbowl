import { Game } from '../../models/game.model';
import { League, Season } from '../../models/league.model';
import { defaultSeasonName, gamesInSeason, newSeasonId, seasonForDate, sortSeasons, startOfDay, uniqueName } from './league.utils';

/** What merging two leagues gives. */
export interface LeagueMerge {
  league: League;
  /** Games that end up in another season than they were in, because the dates of the two leagues overlap. */
  regroupedGames: number;
}

/**
 * `source` merged into `target`, with the seasons of both. A league without seasons becomes one that
 * starts at its first game; without games either it adds none. Games go by their date, so where the
 * leagues overlap they can't stay apart: of seasons starting on the same day one is kept, and a season
 * that would run into the next one ends where that starts.
 */
export function mergeLeagues(source: League, target: League, games: Game[]): LeagueMerge {
  const sourceGames = games.filter((game) => game.league === source.name);
  const targetGames = games.filter((game) => game.league === target.name);
  const from = withOwnSeasons(source, sourceGames);
  const into = withOwnSeasons(target, targetGames);

  let seasons = seasonsBeside(into, targetGames, from);
  for (const season of seasonsBeside(from, sourceGames, into)) {
    const sameStart = seasons.find((other) => startOfDay(other.start) === startOfDay(season.start));
    // the target's season is kept, unless only the other one has games
    if (sameStart && (gamesInSeason(targetGames, into, sameStart.id).length > 0 || gamesInSeason(sourceGames, from, season.id).length === 0))
      continue;
    const others = seasons.filter((other) => other !== sameStart);
    seasons = [...others, { ...season, name: uniqueName(season.name, others) }];
  }

  const league = withSharedDetails(source, target, withoutOverlappingEnds(sortSeasons(seasons)));
  const countRegrouped = (before: League, leagueGames: Game[]) =>
    leagueGames.filter((game) => seasonForDate(before, game.date)?.id !== seasonForDate(league, game.date)?.id).length;
  return { league, regroupedGames: countRegrouped(from, sourceGames) + countRegrouped(into, targetGames) };
}

/** "2024/25" from "Monday 24/25" or "Summer 2025" from "Summer League 2025", if the year fits the start of the season. */
export function seasonNameFromLeague(name: string, start: number): string | undefined {
  const startYear = new Date(start).getFullYear();
  const fits = (year: number) => Math.abs(year - startYear) <= 1;
  const part = /\b(spring|summer|fall|autumn|winter)\b/i.exec(name)?.[1];
  const withPart = (years: string) => (part ? `${part} ${years}` : years);

  const span = /(?:^|\D)((?:20)?\d{2})\s*[/–-]\s*((?:20)?\d{2})(?!\d)/.exec(name);
  if (span) {
    const first = 2000 + (Number(span[1]) % 100);
    const second = 2000 + (Number(span[2]) % 100);
    if (second === first + 1 && fits(first)) return withPart(`${first}/${String(second % 100).padStart(2, '0')}`);
  }
  const single = /(?:^|\D)(20\d{2})(?!\d)/.exec(name);
  return single && fits(Number(single[1])) ? withPart(single[1]) : undefined;
}

function firstGameDay(games: Game[]): number | undefined {
  const first = games.reduce((earliest, game) => (Number.isFinite(game.date) ? Math.min(earliest, game.date) : earliest), Infinity);
  return Number.isFinite(first) ? startOfDay(first) : undefined;
}

function withOwnSeasons(league: League, games: Game[]): League {
  const start = firstGameDay(games);
  if (league.seasons.length > 0 || start === undefined) return league;
  const name = seasonNameFromLeague(league.name, start) ?? defaultSeasonName(start);
  return { ...league, seasons: [{ id: newSeasonId(), name, start, ...(league.handicap && { handicap: league.handicap }) }] };
}

/**
 * The seasons of a league next to another league's. A first season also takes the games before its
 * start, but not once the other league has a season before it, so it then starts at its first game.
 */
function seasonsBeside(league: League, games: Game[], other: League): Season[] {
  const [first, ...rest] = sortSeasons(league.seasons);
  const firstDay = firstGameDay(games);
  if (!first || firstDay === undefined || firstDay >= first.start) return league.seasons;
  const isPreceded = other.seasons.some((season) => season.start < firstDay);
  const isInterrupted = other.seasons.some((season) => season.start >= firstDay && season.start <= first.start);
  return isPreceded && !isInterrupted ? [{ ...first, start: firstDay }, ...rest] : league.seasons;
}

function withoutOverlappingEnds(seasons: Season[]): Season[] {
  return seasons.map((season, index) => {
    const next = seasons[index + 1];
    if (season.end === undefined || !next || season.end < next.start) return season;
    const copy = { ...season };
    delete copy.end;
    return copy;
  });
}

/** The target's details; notes are joined, and the result is only finished when both leagues are. */
function withSharedDetails(source: League, target: League, seasons: Season[]): League {
  const createdAt = Math.min(...[source.createdAt, target.createdAt].filter((date) => date > 0));
  const league: League = { name: target.name, type: 'league', seasons, createdAt: Number.isFinite(createdAt) ? createdAt : 0 };
  if (source.finished && target.finished) league.finished = true;
  if (target.sanctioned) league.sanctioned = true;
  const note = [...new Set([target.note, source.note].filter(Boolean))].join('\n');
  if (note) league.note = note;
  const handicap = target.handicap ?? source.handicap;
  if (handicap && seasons.length === 0) league.handicap = handicap;
  if (source.needsReview || target.needsReview) league.needsReview = true;
  return league;
}

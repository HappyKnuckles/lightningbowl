import { Game } from '../../models/game.model';
import { HandicapRule, League } from '../../models/league.model';
import { currentSeason, isInRange, seasonRanges, startOfDay } from './league.utils';

/** (basis − average) × percentage, rounded down, never below 0 and at most the rule's max. */
export function handicapFromAverage(rule: HandicapRule, average: number): number {
  const handicap = Math.floor(Math.max(0, rule.basis - Math.floor(average)) * (rule.percentage / 100));
  return rule.max !== undefined ? Math.min(handicap, rule.max) : handicap;
}

/**
 * The handicap of every game played in an event with a handicap rule, by game id. In a league with
 * seasons the season's rule and average count, otherwise the event's. A game gets the handicap of
 * the average before its day. Until there is such an average the rule's starting average is used, and
 * without one the first day is given handicap from its own average.
 */
export function calculateHandicaps(games: Game[], leagues: ReadonlyMap<string, League>): Map<string, number> {
  const handicaps = new Map<string, number>();
  const gamesByLeague = new Map<string, Game[]>();
  for (const game of games) {
    const league = game.league ? leagues.get(game.league) : undefined;
    if (!league?.handicap && !league?.seasons.some((season) => season.handicap)) continue;
    gamesByLeague.set(game.league!, [...(gamesByLeague.get(game.league!) ?? []), game]);
  }

  for (const [name, leagueGames] of gamesByLeague) {
    const league = leagues.get(name)!;
    const parts = league.seasons.length
      ? seasonRanges(league).map((range) => ({ range, rule: range.season.handicap }))
      : [{ range: {}, rule: league.handicap }];
    for (const { range, rule } of parts) {
      if (!rule) continue;
      const seasonGames = leagueGames.filter((game) => isInRange(game.date, range)).sort((a, b) => a.date - b.date);
      let pins = 0;
      let count = 0;
      let index = 0;
      while (index < seasonGames.length) {
        const day = startOfDay(seasonGames[index].date);
        const sameDay: Game[] = [];
        while (index < seasonGames.length && startOfDay(seasonGames[index].date) === day) sameDay.push(seasonGames[index++]);
        const average = count > 0 ? pins / count : (rule.startingAverage ?? averageScore(sameDay));
        for (const game of sameDay) {
          handicaps.set(game.gameId, handicapFromAverage(rule, average));
          pins += game.totalScore;
          count++;
        }
      }
    }
  }
  return handicaps;
}

/** The handicap for the next day bowled in an event. */
export interface CurrentHandicap {
  rule: HandicapRule;
  /** What it's worked out from; both are undefined until there are games or a starting average. */
  average?: number;
  handicap?: number;
}

/** The handicap an event's running season (or the event, without seasons) is at now; undefined when it is scratch. */
export function currentHandicap(league: League | undefined, leagueGames: Game[]): CurrentHandicap | undefined {
  const season = currentSeason(league);
  const rule = season ? season.handicap : league?.handicap;
  if (!rule) return undefined;
  const range = seasonRanges(league).find((candidate) => candidate.season.id === season?.id) ?? {};
  const games = leagueGames.filter((game) => isInRange(game.date, range));
  const average = games.length > 0 ? averageScore(games) : rule.startingAverage;
  return average === undefined ? { rule } : { rule, average, handicap: handicapFromAverage(rule, average) };
}

function averageScore(games: Game[]): number {
  return games.reduce((sum, game) => sum + game.totalScore, 0) / games.length;
}

/** A valid rule from what is stored or entered; undefined when there is no usable basis or percentage. */
export function normalizeHandicap(value: unknown): HandicapRule | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const stored = value as Partial<Record<keyof HandicapRule, unknown>>;
  const number = (entry: unknown) => (typeof entry === 'number' && Number.isFinite(entry) && entry >= 0 ? entry : undefined);
  const basis = number(stored.basis);
  const percentage = number(stored.percentage);
  if (!basis || !percentage) return undefined;
  const rule: HandicapRule = { basis, percentage: Math.min(percentage, 100) };
  const max = number(stored.max);
  const startingAverage = number(stored.startingAverage);
  if (max !== undefined) rule.max = max;
  if (startingAverage !== undefined) rule.startingAverage = startingAverage;
  return rule;
}

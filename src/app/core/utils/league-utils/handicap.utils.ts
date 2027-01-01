import { Game } from '../../models/game.model';
import { HandicapRule, League } from '../../models/league.model';
import { currentSeason, isInRange, seasonForDate, seasonRanges, startOfDay } from './league.utils';

/** (basis − average) × percentage, rounded down, never below 0 and at most the rule's max. */
export function handicapFromAverage(rule: HandicapRule, average: number): number {
  const handicap = Math.floor(Math.max(0, rule.basis - Math.floor(average)) * (rule.percentage / 100));
  return rule.max !== undefined ? Math.min(handicap, rule.max) : handicap;
}

interface WorkedOutHandicap {
  value: number;
  /** A first day without a starting average goes by its own average, which is only known once the day is over. */
  open: boolean;
}

/** The handicap a game was saved with, unless it has moved to another league since. */
function savedHandicap(game: Game): number | undefined {
  return game.handicap && game.handicap.league === game.league ? game.handicap.value : undefined;
}

/**
 * The handicap of every game played in an event with a handicap rule, by game id: the one saved with
 * the game, otherwise worked out. In a league with seasons the season's rule and average count,
 * otherwise the event's; games in no season have none. A game gets the handicap of the average before its day. Until there is such an
 * average the rule's starting average is used, and without one the first day goes by its own average.
 */
function workOutHandicaps(games: Game[], leagues: ReadonlyMap<string, League>, now: number): Map<string, WorkedOutHandicap> {
  const handicaps = new Map<string, WorkedOutHandicap>();
  const gamesByLeague = new Map<string, Game[]>();
  for (const game of games) {
    const league = game.league ? leagues.get(game.league) : undefined;
    if (!league?.handicap && !league?.seasons.some((season) => season.handicap)) continue;
    const leagueGames = gamesByLeague.get(game.league!);
    if (leagueGames) leagueGames.push(game);
    else gamesByLeague.set(game.league!, [game]);
  }

  const today = startOfDay(now);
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
        const average = count > 0 ? pins / count : rule.startingAverage;
        const value = handicapFromAverage(rule, average ?? averageScore(sameDay));
        for (const game of sameDay) {
          const saved = savedHandicap(game);
          handicaps.set(game.gameId, saved === undefined ? { value, open: average === undefined && day >= today } : { value: saved, open: false });
          pins += game.totalScore;
          count++;
        }
      }
    }
  }
  return handicaps;
}

/** The handicap to show for every game played in an event with a handicap rule, by game id. */
export function calculateHandicaps(games: Game[], leagues: ReadonlyMap<string, League>): Map<string, number> {
  return new Map([...workOutHandicaps(games, leagues, Date.now())].map(([id, { value }]) => [id, value]));
}

/** `games` with the handicap they were bowled with. Games that have one, or whose handicap isn't settled yet, stay the same object. */
export function withSavedHandicaps(games: Game[], allGames: Game[], leagues: ReadonlyMap<string, League>, now = Date.now()): Game[] {
  const handicaps = workOutHandicaps(allGames, leagues, now);
  return games.map((game) => {
    const handicap = handicaps.get(game.gameId);
    if (!handicap || handicap.open || savedHandicap(game) !== undefined) return game;
    return { ...game, handicap: { value: handicap.value, league: game.league! } };
  });
}

/** Whether a game has a saved handicap although its event (or that season) is scratch, or it is in no season. */
export function isScratchWithHandicap(game: Game, league: League): boolean {
  if (!game.handicap || game.league !== league.name) return false;
  const rule = league.seasons.length ? seasonForDate(league, game.date)?.handicap : league.handicap;
  return !rule;
}

/** The handicap for the next day bowled in an event. */
export interface CurrentHandicap {
  rule: HandicapRule;
  /** What it's worked out from; both are undefined until there are games or a starting average. */
  average?: number;
  handicap?: number;
}

/** The handicap an event's running season (or the event, without seasons) is at now; undefined when it is scratch or no season is running. */
export function currentHandicap(league: League | undefined, leagueGames: Game[]): CurrentHandicap | undefined {
  const season = currentSeason(league);
  const rule = league?.seasons.length ? season?.handicap : league?.handicap;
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

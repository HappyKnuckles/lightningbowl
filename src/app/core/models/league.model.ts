/** A league runs over seasons; a tournament is a one-off event. */
export type LeagueType = 'league' | 'tournament';

/**
 * A season of a league. It runs from its start through its end or, without one, until the next season
 * starts. The first season also takes every game played before it. Games aren't linked to a season: it
 * follows from their date, and games after an end and before the next start are in no season.
 */
export interface Season {
  id: string;
  name: string;
  /** Start of the day the season starts (ms). */
  start: number;
  /** Start of the last day of the season (ms), which still counts; absent when it runs until the next one starts. */
  end?: number;
  /** How handicap is given in this season; absent when it is scratch. */
  handicap?: HandicapRule;
}

/**
 * A league or tournament. Games refer to it by name (`Game.league`), as they always have.
 * Leagues saved before this model existed were plain names and load as leagues without seasons.
 */
export interface League {
  name: string;
  type: LeagueType;
  /** Sorted by start. Empty when seasons aren't tracked for this league. */
  seasons: Season[];
  createdAt: number;
  /** Over: listed after the running events and not offered when adding games. */
  finished?: boolean;
  /** Sanctioned by a bowling association (USBC, DBU, …). */
  sanctioned?: boolean;
  note?: string;
  /** How handicap is given when there are no seasons (each season has its own rule); absent for scratch events. */
  handicap?: HandicapRule;
  /**
   * Carried over from before leagues had a type, seasons and handicap, so it may not match how the
   * event is played. The user is asked to set it up; saving it in the league form clears this.
   */
  needsReview?: boolean;
}

/**
 * Handicap from the average: (basis − average) × percentage, rounded down, never below 0 and at
 * most `max`. The average is the bowler's average in the event before the day of the game (that
 * season's, when the league has seasons), or `startingAverage` until there is one. Without a starting
 * average the first day counts with its own average. Each game keeps the handicap it was bowled with
 * (`Game.handicap`), so the rule only decides for games that have none yet.
 */
export interface HandicapRule {
  basis: number;
  /** 0–100. */
  percentage: number;
  max?: number;
  startingAverage?: number;
}

/** A season with the date range it covers. */
export interface SeasonRange {
  season: Season;
  /** Undefined for the first season, which takes everything before the second one. */
  from?: number;
  /** Exclusive end: the day after the season's end or the next season's start. Undefined for a last season without an end. */
  to?: number;
}

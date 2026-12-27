import { BallFilter, Market, CoreType, GameFilter, TimeRange } from "../models/filter.model";

export const BOWWWL_URL = 'https://bowwwl.com';
export const PINS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const PIN_TO_COLUMN: Record<number, number> = {
  7: 1,
  4: 2,
  2: 3,
  8: 3,
  1: 4,
  5: 4,
  3: 5,
  9: 5,
  6: 6,
  10: 7,
};

export const UNMAKEABLE_SPLITS: number[][] = [
  [7, 10],
  [4, 6],
  [4, 6, 7],
  [4, 6, 10],
  [4, 7, 10],
  [6, 7, 10],
  [4, 6, 7, 10],
  [4, 6, 7, 9],
  [4, 6, 7, 9, 10],
];

/** Multi-select value meaning "no restriction" (games filter: leagues, balls, patterns, alleys). */
export const FILTER_ALL = 'all';
/** Multi-select value meaning "games without one" (no league, no ball, no pattern, no alley). */
export const FILTER_NONE = '';

export const DEFAULT_BALL_FILTERS: BallFilter = {
  brands: [],
  coverstocks: [],
  coverstockTypes: [],
  cores: [],
  market: Market.ALL,
  coreType: CoreType.ALL,
  availability: false,
  releaseDate: 'all',
  weight: '15',
  minRg: 0,
  maxRg: 3,
  minDiff: 0,
  maxDiff: 0.1,
  inArsenal: false,
};

export const FIFTY_YEARS_MS = 50 * 365.25 * 24 * 60 * 60 * 1000;
export const DEFAULT_GAME_FILTERS: GameFilter = {
  excludePractice: false,
  minScore: 0,
  maxScore: 300,
  isClean: false,
  isPerfect: false,
  leagues: [FILTER_ALL],
  balls: [FILTER_ALL],
  patterns: [FILTER_ALL],
  alleys: [FILTER_ALL],
  timeRange: TimeRange.ALL,
  startDate: new Date(Date.now() - FIFTY_YEARS_MS).toISOString(),
  endDate: new Date(Date.now() + FIFTY_YEARS_MS).toISOString(),
};
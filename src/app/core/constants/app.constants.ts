import { BallFilter, Market, CoreType, GameFilter, PatternFilter, TimeRange } from "../models/filter.model";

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

/** Multi-select value meaning "no restriction" (games filter: leagues, balls, patterns). */
export const FILTER_ALL = 'all';
/** Multi-select value meaning "games without one" (no league, no ball, no pattern). */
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

/** Ranges start wide open; only ends changed from these are sent or applied. */
export const DEFAULT_PATTERN_FILTERS: Readonly<PatternFilter> = {
  categories: [],
  minDistance: 0,
  maxDistance: 60,
  minVolume: 0,
  maxVolume: 50,
  minForward: 0,
  maxForward: 50,
  minReverse: 0,
  maxReverse: 50,
  minRatio: 0,
  maxRatio: 30,
  minPump: 0,
  maxPump: 100,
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
  timeRange: TimeRange.ALL,
  startDate: new Date(Date.now() - FIFTY_YEARS_MS).toISOString(),
  endDate: new Date(Date.now() + FIFTY_YEARS_MS).toISOString(),
};
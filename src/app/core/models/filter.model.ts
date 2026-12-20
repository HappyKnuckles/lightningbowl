/* eslint-disable @typescript-eslint/consistent-type-definitions */
export type GameFilter = {
  excludePractice: boolean;
  minScore: number;
  maxScore: number;
  isClean: boolean;
  isPerfect: boolean;
  leagues: string[];
  balls: string[];
  patterns: string[];
  timeRange: TimeRange;
  startDate?: string;
  endDate?: string;
};

export type BallFilter = {
  brands: string[];
  coverstocks: string[];
  coverstockTypes: CoverstockType[];
  cores: string[];
  market: Market;
  weight: string;
  coreType: CoreType;
  availability: boolean;
  releaseDate: string;
  minRg: number;
  maxRg: number;
  minDiff: number;
  maxDiff: number;
  inArsenal: boolean;
};

export enum TimeRange {
  TODAY = 0,
  WEEK = 1,
  MONTH = 2,
  QUARTER = 3,
  HALF = 4,
  YEAR = 5,
  ALL = 6,
}

export enum Market {
  ALL = 'All',
  US = 'US',
  INT = 'Overseas',
}

export enum CoverstockType {
  HYBRID_REACTIVE = 'Hybrid Reactive',
  PEARL_REACTIVE = 'Pearl Reactive',
  SOLID_REACTIVE = 'Solid Reactive',
  PARTICLE_REACTIVE = 'Particle Reactive',
  URETHANE_PEARL = 'Urethane Pearl',
  POLYESTER = 'Polyester',
  URETHANE_SOLID = 'Urethane Solid',
  NOT_URETHANE = 'Not Urethane',
  MICROCELL_POLYMER = 'Microcell Polymer',
  URETHANE_HYBRID = 'Urethane Hybrid',
  PARTICLE_PEARL_REACTIVE = 'Particle/Pearl Reactive',
  URETHANE_PARTICLE = 'Urethane Particle',
  RUBBER = 'Rubber',
}

export enum CoreType {
  ALL = 'All',
  ASYMMETRIC = 'Asymmetric',
  SYMMETRIC = 'Symmetric',
}

export type AppFilter = GameFilter | BallFilter;

export type FilterValue = string | number | boolean | string[] | null | undefined;

export type FilterKey<F> = Extract<keyof F, string>;

interface FilterConfigBase {
  label: string;
  prefix?: string;
  suffix?: string;
  /** Numbers are shown with this many decimals, e.g. 3 for RG: "2.490". */
  decimals?: number;
}

/** One field of a filter, shown as a chip once it differs from its default. */
export interface FilterFieldConfig<F> extends FilterConfigBase {
  key: FilterKey<F>;
  /** Strings, numbers and enums show their value; booleans show their label; lists join their items. */
  type: 'boolean' | 'string' | 'number' | 'array' | 'date';
  displayValue?: (value: FilterValue) => string;
}

/** A min/max pair of filter fields, shown as one chip once either end differs from its default. */
export interface FilterRangeConfig<F> extends FilterConfigBase {
  type: 'range';
  rangeKeys: { min: FilterKey<F>; max: FilterKey<F> };
  /** Dates are shown as local dates; numbers as they are. */
  valueType?: 'number' | 'date';
}

/** Describes how a filter of type `F` shows up in the active-filter chips; keys are checked against `F`. */
export type FilterConfig<F> = FilterFieldConfig<F> | FilterRangeConfig<F>;
// export enum Availability{
//   ALL = 'all',
//   AVAILABLE = 'available',
//   DISCONTINUED = 'discontinued',
// }

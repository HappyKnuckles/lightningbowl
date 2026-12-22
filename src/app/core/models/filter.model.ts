import { Signal, Type, WritableSignal } from '@angular/core';
import { TypeaheadConfig } from './typeahead-config.model';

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

/** Pattern list filter; ranges are inclusive and only applied once changed from their defaults. */
export type PatternFilter = {
  categories: string[];
  minDistance: number;
  maxDistance: number;
  minVolume: number;
  maxVolume: number;
  minForward: number;
  maxForward: number;
  minReverse: number;
  maxReverse: number;
  minRatio: number;
  maxRatio: number;
  minPump: number;
  maxPump: number;
};

/** The ranges of PatternFilter ('Distance', 'Volume', …), each kept as `min<Name>` and `max<Name>`, as the API names them. */
export type PatternRangeName = keyof PatternFilter extends infer K ? (K extends `min${infer Name}` ? Name : never) : never;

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

export type AppFilter = GameFilter | BallFilter | PatternFilter;

export type FilterValue = string | number | boolean | string[] | null | undefined;

export type FilterKey<F> = Extract<keyof F, string>;

/** One choice in a select. */
export interface FilterOption {
  label: string;
  value: FilterValue;
}

/**
 * How a config is edited in the filter modal. The functions run in an injection context, so they can
 * `inject()` what they need (a store's signal, a typeahead config).
 */
export type FilterInput =
  /** An ion-toggle for a boolean. */
  | { kind: 'toggle' }
  /** An ion-select; `emptyValue` replaces an empty multi-selection (e.g. back to "all"). */
  | {
      kind: 'select';
      options: readonly FilterOption[] | (() => Signal<readonly FilterOption[]>);
      multiple?: boolean;
      placeholder?: string;
      emptyValue?: FilterValue;
    }
  /** A row that opens the generic typeahead in a modal, for long lists. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any item type; the typeahead only hands back keys
  | { kind: 'typeahead'; items: () => Signal<unknown[]>; config: () => TypeaheadConfig<any> }
  /** Two number inputs for a range; clearing one goes back to its default. */
  | { kind: 'range'; inputmode?: 'decimal' | 'numeric'; maxlength?: number }
  /** A field too special for config; the component edits the filter service itself. */
  | { kind: 'component'; component: Type<unknown> };

interface FilterConfigBase {
  label: string;
  prefix?: string;
  suffix?: string;
  /** How the filter modal edits it; left out, it only shows as a chip. */
  input?: FilterInput;
  /** The modal's label, where it reads differently from the chip ("Exclude discontinued"). */
  inputLabel?: string;
  /** False for modal-only fields that never show as a chip. */
  chip?: boolean;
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

/** What the generic filter modal needs from a filter service. */
export interface FilterSource<F> {
  readonly activeFilterCount: Signal<number>;
  readonly defaultFilters: F;
  /** The applied filters. The modal edits a draft and sets them only on Confirm. */
  readonly filters: WritableSignal<F>;
  /** The plural shown in the confirm button: "Confirm (12 Balls)". */
  readonly itemLabel: string;
  /** Matches for some filters, right away or by request; the confirm button counts the draft, debounced while editing. */
  countMatches(filters: F): number | Promise<number>;
  saveFilters(): void;
  /** Analytics once the filters are applied. */
  trackApplied?(filters: F, activeFilterCount: number): void;
}

/**
 * The filters the open filter modal edits, applied only on Confirm. The modal provides it, so a custom
 * row (`kind: 'component'`) injects it and edits the draft instead of the filter service.
 */
export abstract class FilterDraft<F = unknown> {
  abstract readonly draft: WritableSignal<F>;
}

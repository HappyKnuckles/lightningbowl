import { PATTERN_FILTER_CONFIGS } from '../../configs/filter/pattern-filter.config';
import { PatternFilter, PatternRangeName } from '../../models/filter.model';
import { PatternQueryParams, PatternSummary } from '../../models/pattern.model';
import { changedRangeValues } from '../filter-utils/filter.utils';

/** The query parameters of `GET /api/v2/patterns` that the pattern filter sets. */
export type PatternFilterParams = Pick<PatternQueryParams, 'category' | `${'min' | 'max'}${PatternRangeName}`>;

/** The first number in a value as the pattern sheets print it ("37'" -> 37, "45µL" -> 45); undefined when it has none. */
export function patternNumber(value: string | number | null | undefined): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const match = /[0-9]+(?:\.[0-9]+)?/.exec(value ?? '');
  return match ? Number(match[0]) : undefined;
}

/** A pattern's value for a range filter, as the API compares it; the ratio "3.5:1" is 3.5. */
export function patternRangeValue(pattern: Partial<PatternSummary>, range: PatternRangeName): number | undefined {
  if (range === 'Ratio') {
    const [left, right] = (pattern.ratio ?? '').split(':');
    const top = patternNumber(left);
    const bottom = patternNumber(right);
    return top !== undefined && bottom ? top / bottom : undefined;
  }
  return patternNumber(pattern[range.toLowerCase() as Lowercase<typeof range>]);
}

/**
 * Translates the pattern filters into the query parameters of `GET /api/v2/patterns`.
 * Range ends are only sent when changed from their defaults, so patterns with a missing value
 * aren't hidden by an untouched range (as for the ball filter's RG and diff).
 */
export function buildPatternFilterParams(filters: PatternFilter, defaults: PatternFilter): PatternFilterParams {
  const params: PatternFilterParams = {};
  if (filters.categories.length > 0) params.category = filters.categories;
  // The pattern filter's ranges (minDistance/maxDistance, …) are the API's parameter names.
  return Object.assign(params, changedRangeValues(PATTERN_FILTER_CONFIGS, filters, defaults));
}

/** Offline: whether a known pattern matches the filters, the same way the API decides. */
export function matchesPatternFilter(pattern: Partial<PatternSummary>, filters: PatternFilter, defaults: PatternFilter): boolean {
  if (filters.categories.length > 0) {
    const category = (pattern.category ?? '').toLowerCase();
    if (!filters.categories.some((wanted) => wanted.toLowerCase() === category)) return false;
  }
  // A changed range end needs a value, so patterns without one don't match.
  for (const [key, bound] of Object.entries(changedRangeValues(PATTERN_FILTER_CONFIGS, filters, defaults))) {
    const value = patternRangeValue(pattern, key.slice(3) as PatternRangeName);
    if (value === undefined) return false;
    if (key.startsWith('min') ? value < bound : value > bound) return false;
  }
  return true;
}

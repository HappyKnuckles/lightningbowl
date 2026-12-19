import { PatternFilter } from '../../models/filter.model';
import { PatternSummary } from '../../models/pattern.model';

/** The range filters of `GET /api/v2/patterns`; each has `min<Name>` and `max<Name>` in PatternFilter and the API. */
export const PATTERN_RANGE_FIELDS = ['Distance', 'Volume', 'Forward', 'Reverse', 'Ratio', 'Pump'] as const;
export type PatternRangeField = (typeof PATTERN_RANGE_FIELDS)[number];

/** Query parameters for the filters of `GET /api/v2/patterns`. */
export type PatternFilterParams = Record<string, number | string[]>;

/** The first number in a value as the pattern sheets print it ("37'" -> 37, "45µL" -> 45); undefined when it has none. */
export function patternNumber(value: string | number | null | undefined): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const match = /[0-9]+(?:\.[0-9]+)?/.exec(value ?? '');
  return match ? Number(match[0]) : undefined;
}

/** A pattern's value for a range filter, as the API compares it; the ratio "3.5:1" is 3.5. */
export function patternRangeValue(pattern: Partial<PatternSummary>, field: PatternRangeField): number | undefined {
  if (field === 'Ratio') {
    const [left, right] = (pattern.ratio ?? '').split(':');
    const top = patternNumber(left);
    const bottom = patternNumber(right);
    return top !== undefined && bottom ? top / bottom : undefined;
  }
  const key = field.toLowerCase() as 'distance' | 'volume' | 'forward' | 'reverse' | 'pump';
  return patternNumber(pattern[key]);
}

/**
 * Translates the pattern filters into the query parameters of `GET /api/v2/patterns`.
 * Range ends are only sent when changed from their defaults, so patterns with a missing value
 * aren't hidden by an untouched range (as for the ball filter's RG and diff).
 */
export function buildPatternFilterParams(filters: PatternFilter, defaults: PatternFilter): PatternFilterParams {
  const params: PatternFilterParams = {};
  if (filters.categories.length > 0) params['category'] = filters.categories;
  for (const field of PATTERN_RANGE_FIELDS) {
    for (const end of ['min', 'max'] as const) {
      const key = `${end}${field}` as keyof PatternFilter;
      if (filters[key] !== defaults[key]) params[key] = filters[key] as number;
    }
  }
  return params;
}

/** Offline: whether a known pattern matches the filters, the same way the API decides. */
export function matchesPatternFilter(pattern: Partial<PatternSummary>, filters: PatternFilter, defaults: PatternFilter): boolean {
  if (filters.categories.length > 0) {
    const category = (pattern.category ?? '').toLowerCase();
    if (!filters.categories.some((wanted) => wanted.toLowerCase() === category)) return false;
  }
  for (const field of PATTERN_RANGE_FIELDS) {
    const min = filters[`min${field}`];
    const max = filters[`max${field}`];
    const minSet = min !== defaults[`min${field}`];
    const maxSet = max !== defaults[`max${field}`];
    if (!minSet && !maxSet) continue;
    const value = patternRangeValue(pattern, field);
    if (value === undefined) return false;
    if (minSet && value < min) return false;
    if (maxSet && value > max) return false;
  }
  return true;
}

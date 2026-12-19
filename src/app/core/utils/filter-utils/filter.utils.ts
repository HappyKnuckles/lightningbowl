import { FilterConfig, FilterKey, FilterRangeConfig, FilterValue } from 'src/app/core/models/filter.model';

/** Multi-select value meaning "no restriction" (games filter: leagues, balls, patterns). */
export const FILTER_ALL = 'all';
/** Multi-select value meaning "games without one" (no league, no ball, no pattern). */
export const FILTER_NONE = '';

/** One active filter, ready to show as a chip. `label` is left out where the value says it all. */
export interface FilterChip {
  id: string;
  label?: string;
  value?: string;
}

const sameDay = (a: FilterValue, b: FilterValue): boolean => String(a ?? '').split('T')[0] === String(b ?? '').split('T')[0];

const sameItems = (a: FilterValue, b: FilterValue): boolean => {
  const left = Array.isArray(a) ? [...a].sort() : [];
  const right = Array.isArray(b) ? [...b].sort() : [];
  return left.length === right.length && left.every((value, index) => value === right[index]);
};

/** Whether a value differs from its default: dates by day, lists by their items in any order. */
export function isFilterValueChanged(value: FilterValue, defaultValue: FilterValue, isDate = false): boolean {
  if (isDate) return !sameDay(value, defaultValue);
  if (Array.isArray(value) || Array.isArray(defaultValue)) return !sameItems(value, defaultValue);
  return value !== defaultValue;
}

function read<F extends object>(filters: F, key: FilterKey<F>): FilterValue {
  return filters[key] as FilterValue;
}

/** Whether a config's field (or either end of its range) differs from the default; modal-only fields never are. */
export function isFilterConfigActive<F extends object>(config: FilterConfig<F>, filters: F, defaults: F): boolean {
  if (config.chip === false) return false;
  if (config.type === 'range') {
    const isDate = config.valueType === 'date';
    const { min, max } = config.rangeKeys;
    return (
      isFilterValueChanged(read(filters, min), read(defaults, min), isDate) || isFilterValueChanged(read(filters, max), read(defaults, max), isDate)
    );
  }
  const value = read(filters, config.key);
  // A cleared list is no restriction, whatever the default.
  if (config.type === 'array' && Array.isArray(value) && value.length === 0) return false;
  return isFilterValueChanged(value, read(defaults, config.key), config.type === 'date');
}

/** How many configs are active; a range counts once. This is the number on a filter button's badge. */
export function countActiveFilters<F extends object>(configs: readonly FilterConfig<F>[], filters: F, defaults: F): number {
  return configs.filter((config) => isFilterConfigActive(config, filters, defaults)).length;
}

/** The range configs' min/max keys, for code that sends or applies the ranges. */
export function rangeKeysOf<F extends object>(configs: readonly FilterConfig<F>[]): FilterRangeConfig<F>['rangeKeys'][] {
  return configs.filter((config): config is FilterRangeConfig<F> => config.type === 'range').map((config) => config.rangeKeys);
}

/** The range ends that differ from their defaults, so an untouched range isn't sent and can't hide items with no value. */
export function changedRangeValues<F extends object>(
  configs: readonly FilterConfig<F>[],
  filters: F,
  defaults: F,
): Partial<Record<FilterKey<F>, number>> {
  const changed: Partial<Record<FilterKey<F>, number>> = {};
  for (const { min, max } of rangeKeysOf(configs)) {
    for (const key of [min, max]) {
      const value = read(filters, key);
      if (typeof value === 'number' && value !== read(defaults, key)) changed[key] = value;
    }
  }
  return changed;
}

const localDate = (value: FilterValue, locale: string): string => (value ? new Date(String(value)).toLocaleDateString(locale) : '');

function displayValue<F extends object>(config: FilterConfig<F>, filters: F, locale: string): string {
  const prefix = config.prefix ?? '';
  const suffix = config.suffix ?? '';
  if (config.type === 'range') {
    const min = read(filters, config.rangeKeys.min);
    const max = read(filters, config.rangeKeys.max);
    if (config.valueType === 'date') return `${localDate(min, locale)} - ${localDate(max, locale)}`;
    return `${prefix}${min} - ${max}${suffix}`;
  }
  const value = read(filters, config.key);
  if (config.displayValue) return config.displayValue(value);
  switch (config.type) {
    case 'array': {
      const items = (Array.isArray(value) ? value : []).map((item) => (item === FILTER_NONE ? 'None' : item));
      return `${prefix}${items.join(', ')}${suffix}`;
    }
    case 'date':
      return localDate(value, locale);
    default:
      return `${prefix}${value}${suffix}`;
  }
}

/** The chips for every active config, in config order. */
export function buildFilterChips<F extends object>(configs: readonly FilterConfig<F>[], filters: F, defaults: F, locale: string): FilterChip[] {
  return configs
    .filter((config) => isFilterConfigActive(config, filters, defaults))
    .map((config) => {
      const id = config.type === 'range' ? `${config.rangeKeys.min}-${config.rangeKeys.max}` : config.key;
      if (config.type === 'boolean') return { id, label: config.label };
      if (config.type === 'array') {
        const value = read(filters, config.key);
        // Only "none" picked: "No Leagues" reads better than "Leagues: None".
        if (Array.isArray(value) && value.length === 1 && value[0] === FILTER_NONE) return { id, value: `No ${config.label}` };
      }
      return { id, label: config.label, value: displayValue(config, filters, locale) };
    });
}

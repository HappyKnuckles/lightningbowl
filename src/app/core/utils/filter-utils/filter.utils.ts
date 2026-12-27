import { FILTER_NONE } from 'src/app/core/constants/app.constants';
import { FilterConfig, FilterKey, FilterRangeConfig, FilterValue } from 'src/app/core/models/filter.model';

const sameDay = (a: FilterValue, b: FilterValue): boolean => String(a ?? '').split('T')[0] === String(b ?? '').split('T')[0];

const sameItems = (a: FilterValue, b: FilterValue): boolean => {
  const left = Array.isArray(a) ? [...a].sort() : [];
  const right = Array.isArray(b) ? [...b].sort() : [];
  return left.length === right.length && left.every((value, index) => value === right[index]);
};

/** Whether a value differs from its default: dates by day, lists by their items in any order. */
function isFilterValueChanged(value: FilterValue, defaultValue: FilterValue, isDate = false): boolean {
  if (isDate) return !sameDay(value, defaultValue);
  if (Array.isArray(value) || Array.isArray(defaultValue)) return !sameItems(value, defaultValue);
  return value !== defaultValue;
}

/** A filter's value by config key. */
export function readFilterValue<F extends object>(filters: F, key: FilterKey<F>): FilterValue {
  return filters[key] as FilterValue;
}

/** Whether a config's field (or either end of its range) differs from the default; modal-only fields never are. */
function isFilterActive<F extends object>(config: FilterConfig<F>, filters: F, defaults: F): boolean {
  if (config.chip === false) return false;
  if (config.type === 'range') {
    const isDate = config.valueType === 'date';
    const { min, max } = config.rangeKeys;
    return (
      isFilterValueChanged(readFilterValue(filters, min), readFilterValue(defaults, min), isDate) ||
      isFilterValueChanged(readFilterValue(filters, max), readFilterValue(defaults, max), isDate)
    );
  }
  const value = readFilterValue(filters, config.key);
  // A cleared list is no restriction, whatever the default.
  if (config.type === 'array' && Array.isArray(value) && value.length === 0) return false;
  return isFilterValueChanged(value, readFilterValue(defaults, config.key), config.type === 'date');
}

/** The configs whose field (or range) differs from the default, in config order: the filters shown as chips. */
export function activeFilters<F extends object>(configs: readonly FilterConfig<F>[], filters: F, defaults: F): FilterConfig<F>[] {
  return configs.filter((config) => isFilterActive(config, filters, defaults));
}

/** How many configs are active; a range counts once. This is the number on a filter button's badge. */
export function countActiveFilters<F extends object>(configs: readonly FilterConfig<F>[], filters: F, defaults: F): number {
  return activeFilters(configs, filters, defaults).length;
}

/** The range configs' min/max keys. */
function rangeKeysOf<F extends object>(configs: readonly FilterConfig<F>[]): FilterRangeConfig<F>['rangeKeys'][] {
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
      const value = readFilterValue(filters, key);
      if (typeof value === 'number' && value !== readFilterValue(defaults, key)) changed[key] = value;
    }
  }
  return changed;
}

/** A stored date as a local date string; empty when there is none. */
function formatFilterDate(value: FilterValue, locale: string): string {
  return value ? new Date(String(value)).toLocaleDateString(locale) : '';
}

/** A config's current value as text: its own `displayValue`, else prefix + value + suffix, ranges as "min - max", dates in local format. */
export function formatFilterValue<F extends object>(config: FilterConfig<F>, filters: F, locale: string): string {
  const prefix = config.prefix ?? '';
  const suffix = config.suffix ?? '';
  const number = (value: FilterValue) => (typeof value === 'number' && config.decimals !== undefined ? value.toFixed(config.decimals) : value);
  if (config.type === 'range') {
    const min = number(readFilterValue(filters, config.rangeKeys.min));
    const max = number(readFilterValue(filters, config.rangeKeys.max));
    if (config.valueType === 'date') return `${formatFilterDate(min, locale)} - ${formatFilterDate(max, locale)}`;
    return `${prefix}${min} - ${max}${suffix}`;
  }
  const value = readFilterValue(filters, config.key);
  if (config.displayValue) return config.displayValue(value);
  switch (config.type) {
    case 'array': {
      const items = (Array.isArray(value) ? value : []).map((item) => (item === FILTER_NONE ? 'None' : item));
      return `${prefix}${items.join(', ')}${suffix}`;
    }
    case 'date':
      return formatFilterDate(value, locale);
    default:
      return `${prefix}${number(value)}${suffix}`;
  }
}

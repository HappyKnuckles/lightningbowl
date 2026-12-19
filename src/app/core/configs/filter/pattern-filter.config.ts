import { FilterConfig } from '../../models/filter.model';

const range = (key: string, label: string, suffix = ''): FilterConfig => ({
  key: key.toLowerCase(),
  label,
  type: 'range',
  isRange: true,
  rangeKeys: { min: `min${key}`, max: `max${key}` },
  suffix,
});

export const PATTERN_FILTER_CONFIGS: FilterConfig[] = [
  {
    key: 'categories',
    label: 'Categories',
    type: 'array',
  },
  range('Distance', 'Distance', ' ft'),
  range('Volume', 'Volume', ' mL'),
  range('Forward', 'Forward', ' mL'),
  range('Reverse', 'Reverse', ' mL'),
  range('Ratio', 'Ratio', ':1'),
  range('Pump', 'Pump', ' µL'),
];

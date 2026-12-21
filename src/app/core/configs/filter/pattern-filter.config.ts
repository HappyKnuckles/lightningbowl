import { inject } from '@angular/core';
import { PatternFilterService } from 'src/app/core/services/pattern-filter/pattern-filter.service';
import { PatternRangeField } from 'src/app/core/utils/pattern-utils/pattern-filter.utils';
import { FilterConfig, PatternFilter } from '../../models/filter.model';
import { createPatternCategoryTypeaheadConfig } from '../typeahead/pattern.config';

/** A range filter of `GET /api/v2/patterns`: `min<Field>` and `max<Field>`, edited as two numbers. */
const range = (field: PatternRangeField, label: string, unit: string, suffix: string): FilterConfig<PatternFilter> => ({
  label,
  inputLabel: `${label} (${unit})`,
  type: 'range',
  rangeKeys: { min: `min${field}`, max: `max${field}` },
  suffix,
  input: { kind: 'range' },
});

/** The pattern filter: modal rows and active-filter chips, in this order. */
export const PATTERN_FILTER_CONFIGS: FilterConfig<PatternFilter>[] = [
  {
    key: 'categories',
    label: 'Categories',
    type: 'array',
    input: {
      kind: 'typeahead',
      items: () => {
        const patternFilterService = inject(PatternFilterService);
        void patternFilterService.loadCategories();
        return patternFilterService.categoryItems;
      },
      config: createPatternCategoryTypeaheadConfig,
    },
  },
  range('Distance', 'Distance', 'ft', ' ft'),
  range('Volume', 'Volume', 'mL', ' mL'),
  range('Forward', 'Forward oil', 'mL', ' mL'),
  range('Reverse', 'Reverse oil', 'mL', ' mL'),
  range('Ratio', 'Ratio', ':1', ':1'),
  range('Pump', 'Pump', 'µL', ' µL'),
];

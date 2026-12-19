import { FilterConfig } from 'src/app/core/models/filter.model';
import { buildFilterChips, changedRangeValues, countActiveFilters, FILTER_ALL, FILTER_NONE, isFilterValueChanged } from './filter.utils';

interface TestFilter {
  onlyClean: boolean;
  weight: string;
  leagues: string[];
  minScore: number;
  maxScore: number;
  start: string;
  end: string;
}

const CONFIGS: FilterConfig<TestFilter>[] = [
  { key: 'onlyClean', label: 'Only Clean', type: 'boolean' },
  { key: 'weight', label: 'Weight', type: 'string', suffix: 'lbs' },
  { key: 'leagues', label: 'Leagues', type: 'array' },
  { label: 'Score', type: 'range', rangeKeys: { min: 'minScore', max: 'maxScore' } },
  { label: 'Time Range', type: 'range', valueType: 'date', rangeKeys: { min: 'start', max: 'end' } },
];

const defaults: TestFilter = {
  onlyClean: false,
  weight: '15',
  leagues: [FILTER_ALL],
  minScore: 0,
  maxScore: 300,
  start: '2026-01-01T00:00:00.000Z',
  end: '2026-12-31T00:00:00.000Z',
};

describe('filter utils', () => {
  it('compares dates by day and lists in any order', () => {
    expect(isFilterValueChanged('2026-01-01T10:00:00Z', '2026-01-01T22:00:00Z', true)).toBe(false);
    expect(isFilterValueChanged('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z', true)).toBe(true);
    expect(isFilterValueChanged(['b', 'a'], ['a', 'b'])).toBe(false);
    expect(isFilterValueChanged(['a'], ['a', 'b'])).toBe(true);
  });

  it('counts nothing for the defaults and a range once', () => {
    expect(countActiveFilters(CONFIGS, defaults, defaults)).toBe(0);
    expect(countActiveFilters(CONFIGS, { ...defaults, minScore: 100, maxScore: 200 }, defaults)).toBe(1);
    expect(countActiveFilters(CONFIGS, { ...defaults, onlyClean: true, weight: '14' }, defaults)).toBe(2);
  });

  it('does not count a cleared list', () => {
    expect(countActiveFilters(CONFIGS, { ...defaults, leagues: [] }, defaults)).toBe(0);
  });

  it('returns only the range ends that changed', () => {
    expect(changedRangeValues(CONFIGS, { ...defaults, maxScore: 250 }, defaults)).toEqual({ maxScore: 250 });
    expect(changedRangeValues(CONFIGS, defaults, defaults)).toEqual({});
  });

  it('builds one chip per active config, in config order', () => {
    const chips = buildFilterChips(
      CONFIGS,
      { ...defaults, onlyClean: true, weight: '14', minScore: 100, leagues: ['A', FILTER_NONE] },
      defaults,
      'en-US',
    );
    expect(chips).toEqual([
      { id: 'onlyClean', label: 'Only Clean' },
      { id: 'weight', label: 'Weight', value: '14lbs' },
      { id: 'leagues', label: 'Leagues', value: 'A, None' },
      { id: 'minScore-maxScore', label: 'Score', value: '100 - 300' },
    ]);
  });

  it('shows only "none" picked as "No <label>"', () => {
    expect(buildFilterChips(CONFIGS, { ...defaults, leagues: [FILTER_NONE] }, defaults, 'en-US')).toEqual([{ id: 'leagues', value: 'No Leagues' }]);
  });

  it('shows a date range as local dates', () => {
    const chips = buildFilterChips(CONFIGS, { ...defaults, start: '2026-03-04T12:00:00.000Z' }, defaults, 'en-US');
    expect(chips).toEqual([
      {
        id: 'start-end',
        label: 'Time Range',
        value: `${new Date('2026-03-04T12:00:00.000Z').toLocaleDateString('en-US')} - ${new Date(defaults.end).toLocaleDateString('en-US')}`,
      },
    ]);
  });
});

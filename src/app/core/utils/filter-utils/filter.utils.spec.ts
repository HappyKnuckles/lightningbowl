import { FilterConfig } from 'src/app/core/models/filter.model';
import { FILTER_ALL } from 'src/app/core/constants/app.constants';
import { changedRangeValues, countActiveFilters } from './filter.utils';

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
    expect(countActiveFilters(CONFIGS, { ...defaults, start: '2026-01-01T22:00:00.000Z' }, defaults)).toBe(0);
    expect(countActiveFilters(CONFIGS, { ...defaults, start: '2026-01-02T00:00:00.000Z' }, defaults)).toBe(1);
    const twoLeagues = { ...defaults, leagues: ['a', 'b'] };
    expect(countActiveFilters(CONFIGS, { ...defaults, leagues: ['b', 'a'] }, twoLeagues)).toBe(0);
    expect(countActiveFilters(CONFIGS, { ...defaults, leagues: ['a'] }, twoLeagues)).toBe(1);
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
});

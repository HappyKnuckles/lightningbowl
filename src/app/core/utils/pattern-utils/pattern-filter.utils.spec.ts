import { PatternFilter } from '../../models/filter.model';
import { buildPatternFilterParams, matchesPatternFilter, patternNumber, patternRangeValue } from './pattern-filter.utils';

const defaults: PatternFilter = {
  categories: [],
  minDistance: 0,
  maxDistance: 60,
  minVolume: 0,
  maxVolume: 50,
  minForward: 0,
  maxForward: 50,
  minReverse: 0,
  maxReverse: 50,
  minRatio: 0,
  maxRatio: 30,
  minPump: 0,
  maxPump: 100,
};

describe('pattern filter utils', () => {
  it('reads the first number of a printed value', () => {
    expect(patternNumber("37'")).toBe(37);
    expect(patternNumber('45µL')).toBe(45);
    expect(patternNumber('23.24')).toBe(23.24);
    expect(patternNumber('')).toBeUndefined();
    expect(patternNumber(undefined)).toBeUndefined();
    expect(patternRangeValue({ ratio: '3.5:1' }, 'Ratio')).toBe(3.5);
    expect(patternRangeValue({ ratio: '' }, 'Ratio')).toBeUndefined();
  });

  it('sends only categories and the range ends that changed from their defaults', () => {
    expect(buildPatternFilterParams(defaults, defaults)).toEqual({});
    expect(buildPatternFilterParams({ ...defaults, categories: ['House'], minDistance: 38, maxRatio: 4 }, defaults)).toEqual({
      category: ['House'],
      minDistance: 38,
      maxRatio: 4,
    });
  });

  it('matches offline the way the API does', () => {
    const house = { category: 'House', distance: "40'", volume: '24', ratio: '8:1', pump: '45µL' };
    const sport = { category: 'Sport', distance: "45'", volume: '30', ratio: '2.5:1', pump: '60µL' };
    const custom = { category: 'Custom Patterns', distance: '', ratio: '' };

    expect([house, sport, custom].filter((p) => matchesPatternFilter(p, defaults, defaults))).toHaveLength(3);
    expect(matchesPatternFilter(house, { ...defaults, categories: ['house'] }, defaults)).toBe(true);
    expect(matchesPatternFilter(sport, { ...defaults, categories: ['house'] }, defaults)).toBe(false);
    // a filtered field without a value doesn't match
    expect([house, sport, custom].filter((p) => matchesPatternFilter(p, { ...defaults, minDistance: 41 }, defaults))).toEqual([sport]);
    expect([house, sport, custom].filter((p) => matchesPatternFilter(p, { ...defaults, maxRatio: 3 }, defaults))).toEqual([sport]);
    expect(matchesPatternFilter(house, { ...defaults, minPump: 45, maxPump: 45 }, defaults)).toBe(true);
  });
});

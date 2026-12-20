import { TestBed } from '@angular/core/testing';
import { BALL_FILTER_CONFIGS } from 'src/app/core/configs/filter/ball-filter.config';
import { GAME_FILTER_CONFIGS } from 'src/app/core/configs/filter/game-filter.config';
import { FILTER_NONE } from 'src/app/core/constants/app.constants';
import { FilterConfig } from 'src/app/core/models/filter.model';
import { GenericFilterActiveComponent } from './generic-filter-active.component';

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
  leagues: ['all'],
  minScore: 0,
  maxScore: 300,
  start: '2026-01-01T00:00:00.000Z',
  end: '2026-12-31T00:00:00.000Z',
};

describe('GenericFilterActiveComponent', () => {
  function create(filters: TestFilter, title?: string) {
    const fixture = TestBed.createComponent(GenericFilterActiveComponent<TestFilter>);
    fixture.componentRef.setInput('filters', filters);
    fixture.componentRef.setInput('defaultFilters', defaults);
    fixture.componentRef.setInput('filterConfigs', CONFIGS);
    if (title) fixture.componentRef.setInput('title', title);
    fixture.detectChanges();
    return fixture;
  }

  const chipTexts = (element: HTMLElement) => [...element.querySelectorAll('ion-chip')].map((chip) => chip.textContent?.replace(/\s+/g, ' ').trim());

  it('shows no chips for the defaults', () => {
    expect(chipTexts(create(defaults).nativeElement)).toEqual([]);
  });

  it('shows a chip per active filter', () => {
    expect(chipTexts(create({ ...defaults, onlyClean: true, leagues: ['A', 'B'] }).nativeElement)).toEqual(['Only Clean', 'Leagues : A, B']);
  });

  it('shows the title', () => {
    expect(create(defaults, 'Filters').nativeElement.querySelector('.filter-title')?.textContent).toBe('Filters');
  });

  it('builds one chip per active config, in config order', () => {
    const { componentInstance } = create({ ...defaults, onlyClean: true, weight: '14', minScore: 100, leagues: ['A', FILTER_NONE] });
    expect(componentInstance.chips()).toEqual([
      { id: 'onlyClean', label: 'Only Clean' },
      { id: 'weight', label: 'Weight', value: '14lbs' },
      { id: 'leagues', label: 'Leagues', value: 'A, None' },
      { id: 'minScore-maxScore', label: 'Score', value: '100 - 300' },
    ]);
  });

  it('shows only "none" picked as "No <label>"', () => {
    expect(create({ ...defaults, leagues: [FILTER_NONE] }).componentInstance.chips()).toEqual([{ id: 'leagues', value: 'No Leagues' }]);
  });

  it('shows a date range as local dates', () => {
    const start = '2026-03-04T12:00:00.000Z';
    expect(create({ ...defaults, start }).componentInstance.chips()).toEqual([
      {
        id: 'start-end',
        label: 'Time Range',
        value: `${new Date(start).toLocaleDateString('en-US')} - ${new Date(defaults.end).toLocaleDateString('en-US')}`,
      },
    ]);
  });

  it('shows filtered balls as "Name 15lbs"', () => {
    const fixture = TestBed.createComponent(GenericFilterActiveComponent<{ balls: string[] }>);
    fixture.componentRef.setInput('filters', { balls: ['Phaze II15', 'Black Widow 3.014'] });
    fixture.componentRef.setInput('defaultFilters', { balls: [] });
    fixture.componentRef.setInput(
      'filterConfigs',
      GAME_FILTER_CONFIGS.filter((config) => config.type !== 'range' && config.key === 'balls'),
    );
    expect(fixture.componentInstance.chips()).toEqual([{ id: 'balls', label: 'Balls', value: 'Phaze II 15lbs, Black Widow 3.0 14lbs' }]);
  });

  it('shows RG and Diff with three decimals', () => {
    const ranges = BALL_FILTER_CONFIGS.filter((config) => config.type === 'range');
    const fixture = TestBed.createComponent(GenericFilterActiveComponent<{ minRg: number; maxRg: number; minDiff: number; maxDiff: number }>);
    fixture.componentRef.setInput('filters', { minRg: 2.46, maxRg: 2.55, minDiff: 0, maxDiff: 0.1 });
    fixture.componentRef.setInput('defaultFilters', { minRg: 0, maxRg: 3, minDiff: 0, maxDiff: 1 });
    fixture.componentRef.setInput('filterConfigs', ranges);
    expect(fixture.componentInstance.chips().map((chip) => chip.value)).toEqual(['2.460 - 2.550', '0.000 - 0.100']);
  });
});

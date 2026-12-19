import { TestBed } from '@angular/core/testing';
import { FilterConfig } from 'src/app/core/models/filter.model';
import { GenericFilterActiveComponent } from './generic-filter-active.component';

interface TestFilter {
  onlyClean: boolean;
  leagues: string[];
}

const CONFIGS: FilterConfig<TestFilter>[] = [
  { key: 'onlyClean', label: 'Only Clean', type: 'boolean' },
  { key: 'leagues', label: 'Leagues', type: 'array' },
];
const defaults: TestFilter = { onlyClean: false, leagues: ['all'] };

describe('GenericFilterActiveComponent', () => {
  function render(filters: TestFilter, title?: string): HTMLElement {
    const fixture = TestBed.createComponent(GenericFilterActiveComponent<TestFilter>);
    fixture.componentRef.setInput('filters', filters);
    fixture.componentRef.setInput('defaultFilters', defaults);
    fixture.componentRef.setInput('filterConfigs', CONFIGS);
    if (title) fixture.componentRef.setInput('title', title);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const chipTexts = (element: HTMLElement) => [...element.querySelectorAll('ion-chip')].map((chip) => chip.textContent?.replace(/\s+/g, ' ').trim());

  it('shows no chips for the defaults', () => {
    expect(chipTexts(render(defaults))).toEqual([]);
  });

  it('shows a chip per active filter', () => {
    expect(chipTexts(render({ onlyClean: true, leagues: ['A', 'B'] }))).toEqual(['Only Clean', 'Leagues : A, B']);
  });

  it('shows the title', () => {
    expect(render(defaults, 'Filters').querySelector('.filter-title')?.textContent).toBe('Filters');
  });
});

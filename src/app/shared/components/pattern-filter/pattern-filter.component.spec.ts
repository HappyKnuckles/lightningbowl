import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/lazy';
import { vi } from 'vitest';

import { PatternFilter } from 'src/app/core/models/filter.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { PatternFilterService } from 'src/app/core/services/pattern-filter/pattern-filter.service';
import { createSpyObj } from 'src/testing/spy-obj';

import { PatternFilterComponent } from './pattern-filter.component';

describe('PatternFilterComponent', () => {
  let component: PatternFilterComponent;
  let fixture: ComponentFixture<PatternFilterComponent>;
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
  let filterService: {
    activeFilterCount: ReturnType<typeof signal<number>>;
    categories: ReturnType<typeof signal<string[]>>;
    categoryItems: ReturnType<typeof signal<{ name: string }[]>>;
    countMatches: ReturnType<typeof vi.fn>;
    defaultFilters: PatternFilter;
    filterParams: ReturnType<typeof signal<Record<string, unknown>>>;
    filters: ReturnType<typeof signal<PatternFilter>>;
    loadCategories: ReturnType<typeof vi.fn>;
    resetFilters: ReturnType<typeof vi.fn>;
    restoreSavedFilters: ReturnType<typeof vi.fn>;
    saveFilters: ReturnType<typeof vi.fn>;
  };
  let modal: ReturnType<typeof createSpyObj<ModalController>>;
  let analytics: ReturnType<typeof createSpyObj<AnalyticsService>>;

  beforeEach(async () => {
    filterService = {
      defaultFilters: defaults,
      filters: signal({ ...defaults }),
      categories: signal(['House', 'Sport']),
      categoryItems: signal([{ name: 'House' }, { name: 'Sport' }]),
      activeFilterCount: signal(0),
      filterParams: signal({}),
      countMatches: vi.fn().mockResolvedValue(12),
      loadCategories: vi.fn().mockResolvedValue(undefined),
      saveFilters: vi.fn(),
      restoreSavedFilters: vi.fn(),
      resetFilters: vi.fn(),
    };
    modal = createSpyObj<ModalController>(['dismiss']);
    modal.dismiss.mockResolvedValue(true);
    analytics = createSpyObj<AnalyticsService>(['trackEvent']);
    await TestBed.configureTestingModule({
      imports: [PatternFilterComponent],
      providers: [
        { provide: PatternFilterService, useValue: filterService },
        { provide: AnalyticsService, useValue: analytics },
      ],
    })
      // the component provides its own ModalController
      .overrideComponent(PatternFilterComponent, { set: { providers: [{ provide: ModalController, useValue: modal }] } })
      .compileComponents();

    fixture = TestBed.createComponent(PatternFilterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads the categories and shows how many patterns match', async () => {
    expect(filterService.loadCategories).toHaveBeenCalled();
    await vi.waitFor(() => expect(component.matchCount()).toBe(12));
    expect(component.categoryTypeaheadConfig.valueKey).toBe('name');
    expect(fixture.nativeElement.querySelector('#select-categories').textContent).toContain('All');
    expect(component.ranges.map((range) => range.min)).toEqual(['minDistance', 'minVolume', 'minForward', 'minReverse', 'minRatio', 'minPump']);
  });

  it('shows the chosen categories from the typeahead', () => {
    component.updateFilter('categories', ['House', 'Sport']);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#select-categories').textContent).toContain('House, Sport');
  });

  it('takes decimal commas, ignores what is not a number and resets an emptied field', () => {
    component.updateNumericFilter('minDistance', '38,5');
    expect(filterService.filters().minDistance).toBe(38.5);
    component.updateNumericFilter('minDistance', 'far');
    component.updateNumericFilter('minDistance', '-3');
    expect(filterService.filters().minDistance).toBe(38.5);
    component.updateNumericFilter('minDistance', '');
    expect(filterService.filters().minDistance).toBe(0);
  });

  it('saves on confirm and restores the saved filters on cancel', async () => {
    filterService.activeFilterCount.set(1);
    filterService.filterParams.set({ category: ['House'] });
    await component.confirm();
    expect(filterService.saveFilters).toHaveBeenCalled();
    expect(analytics.trackEvent).toHaveBeenCalledWith('pattern_filter_applied', expect.objectContaining({ has_categories: true }));
    expect(modal.dismiss).toHaveBeenLastCalledWith('confirm');

    await component.cancel();
    expect(filterService.restoreSavedFilters).toHaveBeenCalled();
    expect(modal.dismiss).toHaveBeenLastCalledWith(null, 'cancel');
  });
});

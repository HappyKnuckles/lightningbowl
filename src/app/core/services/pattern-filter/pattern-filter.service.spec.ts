import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { PatternSummary } from 'src/app/core/models/pattern.model';
import { PatternsStore } from 'src/app/core/stores/patterns.store';

import { NetworkService } from '../network/network.service';
import { PatternService } from '../pattern/pattern.service';
import { PatternFilterService } from './pattern-filter.service';

describe('PatternFilterService', () => {
  let service: PatternFilterService;
  let online: boolean;
  const searchPatterns = vi.fn();
  const getPatternCategories = vi.fn();
  const knownPatterns = signal<Partial<PatternSummary>[]>([]);

  beforeEach(() => {
    localStorage.removeItem('pattern-filter');
    online = true;
    searchPatterns.mockReset();
    getPatternCategories.mockReset();
    knownPatterns.set([
      { id: 'a', title: 'Shark', category: 'Sport', distance: "44'" },
      { id: 'b', title: 'Typical House', category: 'House', distance: "40'" },
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: PatternService, useValue: { searchPatterns, getPatternCategories } },
        {
          provide: NetworkService,
          useValue: {
            get isOnline() {
              return online;
            },
            get isOffline() {
              return !online;
            },
          },
        },
        { provide: PatternsStore, useValue: { knownPatterns } },
      ],
    });
    service = TestBed.inject(PatternFilterService);
  });

  afterEach(() => localStorage.removeItem('pattern-filter'));

  it('counts each changed filter once, a range as one', () => {
    expect(service.activeFilterCount()).toBe(0);
    service.filters.update((f) => ({ ...f, categories: ['House'], minDistance: 38, maxDistance: 42, maxRatio: 4 }));
    expect(service.activeFilterCount()).toBe(3);
    expect(service.filterParams()).toEqual({ category: ['House'], minDistance: 38, maxDistance: 42, maxRatio: 4 });
  });

  it('counts matches with a one-pattern API page online, over the known patterns offline', async () => {
    searchPatterns.mockResolvedValue({ content: [], page: { number: 0, size: 1, totalElements: 17, totalPages: 17 } });
    const filters = { ...service.defaultFilters, minDistance: 42 };

    expect(await service.countMatches(filters)).toBe(17);
    expect(searchPatterns).toHaveBeenCalledWith(expect.objectContaining({ page: 0, size: 1, filters: { minDistance: 42 } }));

    online = false;
    expect(await service.countMatches(filters)).toBe(1);
  });

  it('falls back to the known patterns when the count fails', async () => {
    searchPatterns.mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await service.countMatches({ ...service.defaultFilters, categories: ['house'] })).toBe(1);
  });

  it('offers the API categories, or those of the known patterns before they load', async () => {
    expect(service.categories()).toEqual(['House', 'Sport']);
    getPatternCategories.mockResolvedValue(['Sport', 'Challenge', 'House']);
    await service.loadCategories();
    expect(service.categories()).toEqual(['Challenge', 'House', 'Sport']);
  });

  it('keeps confirmed filters, drops unconfirmed ones and starts new filters at their defaults', () => {
    service.filters.update((f) => ({ ...f, minVolume: 20 }));
    service.saveFilters();
    service.filters.update((f) => ({ ...f, maxVolume: 30 }));
    service.restoreSavedFilters();
    expect(service.filters()).toEqual({ ...service.defaultFilters, minVolume: 20 });

    localStorage.setItem('pattern-filter', JSON.stringify({ categories: ['House'] }));
    expect(service.loadInitialFilters()).toEqual({ ...service.defaultFilters, categories: ['House'] });

    service.resetFilters();
    expect(service.activeFilterCount()).toBe(0);
  });
});

import { computed, Injectable, Signal, signal } from '@angular/core';

import { FilterSource, PatternFilter } from 'src/app/core/models/filter.model';
import { PatternSortField, SortDirection } from 'src/app/core/models/sort.model';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { buildPatternFilterParams, matchesPatternFilter, PatternFilterParams } from 'src/app/core/utils/pattern-utils/pattern-filter.utils';

import { AnalyticsService } from '../analytics/analytics.service';
import { NetworkService } from '../network/network.service';
import { PatternService } from '../pattern/pattern.service';

const STORAGE_KEY = 'pattern-filter';

/** Ranges start wide open; only ends changed from these are sent or applied. */
export const DEFAULT_PATTERN_FILTER: Readonly<PatternFilter> = {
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

@Injectable({
  providedIn: 'root',
})
export class PatternFilterService implements FilterSource<PatternFilter> {
  readonly filters = signal<PatternFilter>(this.loadInitialFilters());

  readonly defaultFilters: PatternFilter = DEFAULT_PATTERN_FILTER;
  /** How many filters differ from the defaults; a range counts once. */
  readonly activeFilterCount: Signal<number> = computed(() => {
    const filters = this.filters();
    const params = buildPatternFilterParams(filters, this.defaultFilters);
    const ranges = new Set(Object.keys(params).map((key) => key.replace(/^(min|max)/, '')));
    return ranges.size;
  });

  readonly itemLabel = 'Patterns';

  /** The filters as query parameters of `GET /api/v2/patterns`. */
  readonly filterParams: Signal<PatternFilterParams> = computed(() => buildPatternFilterParams(this.filters(), this.defaultFilters));

  readonly #categories = signal<string[]>([]);

  /** Categories to choose from: the API's once loaded, else those of the known patterns. */
  readonly categories = computed(() => {
    const loaded = this.#categories();
    if (loaded.length > 0) return loaded;
    const known = this.patternsStore.knownPatterns().map((pattern) => pattern.category ?? '');
    return [...new Set(known.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  });

  /** The categories as items of the generic typeahead. */
  readonly categoryItems = computed(() => this.categories().map((name) => ({ name })));

  constructor(
    private patternService: PatternService,
    private patternsStore: PatternsStore,
    private networkService: NetworkService,
    private analyticsService: AnalyticsService,
  ) {}

  /** Loads the categories from the API, once it has answered with some. */
  async loadCategories(): Promise<void> {
    if (this.#categories().length > 0 || this.networkService.isOffline) return;
    const categories = await this.patternService.getPatternCategories();
    if (!Array.isArray(categories)) return;
    this.#categories.set(categories.filter((category) => typeof category === 'string' && category).sort((a, b) => a.localeCompare(b)));
  }

  /**
   * How many patterns match the filters: the whole library via the API when online (a one-pattern page,
   * only `totalElements` is used), the known patterns offline or when the request fails.
   */
  async countMatches(filters: PatternFilter): Promise<number> {
    if (this.networkService.isOnline) {
      try {
        const page = await this.patternService.searchPatterns({
          page: 0,
          size: 1,
          sortField: PatternSortField.TITLE,
          sortDirection: SortDirection.ASC,
          filters: buildPatternFilterParams(filters, this.defaultFilters),
        });
        return page.page.totalElements;
      } catch (error) {
        console.error('Error counting patterns:', error);
      }
    }
    return this.filterPatterns(this.patternsStore.knownPatterns(), filters).length;
  }

  /** Offline: the known patterns matching the filters (online, the API filters). */
  filterPatterns<T extends Parameters<typeof matchesPatternFilter>[0]>(patterns: T[], filters: PatternFilter = this.filters()): T[] {
    return patterns.filter((pattern) => matchesPatternFilter(pattern, filters, this.defaultFilters));
  }

  saveFilters(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.filters()));
  }

  trackApplied(filters: PatternFilter, activeFilterCount: number): void {
    const params = buildPatternFilterParams(filters, this.defaultFilters);
    void this.analyticsService.trackEvent('pattern_filter_applied', {
      active_filter_count: activeFilterCount,
      has_categories: 'category' in params,
      has_distance_range: 'minDistance' in params || 'maxDistance' in params,
      has_volume_range: 'minVolume' in params || 'maxVolume' in params,
      has_ratio_range: 'minRatio' in params || 'maxRatio' in params,
    });
  }

  loadInitialFilters(): PatternFilter {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      // merged over the defaults, so a filter added later starts at its default
      return stored ? { ...DEFAULT_PATTERN_FILTER, ...JSON.parse(stored) } : { ...DEFAULT_PATTERN_FILTER };
    } catch {
      return { ...DEFAULT_PATTERN_FILTER };
    }
  }
}

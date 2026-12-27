import { computed, Injectable, Signal, signal } from '@angular/core';

import { DEFAULT_PATTERN_FILTERS } from 'src/app/core/constants/app.constants';
import { PATTERN_FILTER_CONFIGS } from 'src/app/core/configs/filter/pattern-filter.config';
import { FilterSource, PatternFilter } from 'src/app/core/models/filter.model';
import { PatternSummary } from 'src/app/core/models/pattern.model';
import { PatternSortField, SortDirection } from 'src/app/core/models/sort.model';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { countActiveFilters } from 'src/app/core/utils/filter-utils/filter.utils';
import { buildPatternFilterParams, matchesPatternFilter, PatternFilterParams } from 'src/app/core/utils/pattern-utils/pattern-filter.utils';

import { AnalyticsService } from '../analytics/analytics.service';
import { NetworkService } from '../network/network.service';
import { PatternService } from '../pattern/pattern.service';

const STORAGE_KEY = 'pattern-filter';

@Injectable({
  providedIn: 'root',
})
export class PatternFilterService implements FilterSource<PatternFilter> {
  readonly filters = signal<PatternFilter>(this.loadInitialFilters());

  readonly defaultFilters: PatternFilter = DEFAULT_PATTERN_FILTERS;
  /** How many filters differ from the defaults; a range counts once. */
  readonly activeFilterCount: Signal<number> = computed(() => countActiveFilters(PATTERN_FILTER_CONFIGS, this.filters(), this.defaultFilters));

  /** The filters as query parameters of `GET /api/v2/patterns`. */
  readonly filterParams: Signal<PatternFilterParams> = computed(() => buildPatternFilterParams(this.filters(), this.defaultFilters));

  readonly itemLabel = 'Patterns';

  constructor(
    private patternService: PatternService,
    private patternsStore: PatternsStore,
    private networkService: NetworkService,
    private analyticsService: AnalyticsService,
  ) {}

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
  filterPatterns(patterns: PatternSummary[], filters: PatternFilter = this.filters()): PatternSummary[] {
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
      return stored ? { ...DEFAULT_PATTERN_FILTERS, ...JSON.parse(stored) } : { ...DEFAULT_PATTERN_FILTERS };
    } catch {
      return { ...DEFAULT_PATTERN_FILTERS };
    }
  }
}

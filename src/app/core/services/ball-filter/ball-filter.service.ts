import { computed, Injectable, Signal, signal } from '@angular/core';
import { Ball } from 'src/app/core/models/ball.model';
import { BallFilter, CoreType, CoverstockType, FilterSource, Market } from 'src/app/core/models/filter.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { BallSortField, SortDirection } from 'src/app/core/models/sort.model';
import { BALL_FILTER_CONFIGS } from 'src/app/core/configs/filter/ball-filter.config';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { buildBallQueryParams } from 'src/app/core/utils/ball-utils/ball-query.utils';
import { countActiveFilters } from 'src/app/core/utils/filter-utils/filter.utils';
import { BallService } from '../ball/ball.service';
import { NetworkService } from '../network/network.service';

@Injectable({
  providedIn: 'root',
})
export class BallFilterService implements FilterSource<BallFilter> {
  defaultFilters: BallFilter = {
    brands: [],
    coverstocks: [],
    coverstockTypes: [],
    cores: [],
    market: Market.ALL,
    coreType: CoreType.ALL,
    availability: false,
    releaseDate: 'all',
    weight: '15',
    minRg: 0,
    maxRg: 3,
    minDiff: 0,
    maxDiff: 0.1,
    inArsenal: false,
  };

  // eslint-disable-next-line perfectionist/sort-classes -- loadInitialFilters() reads defaultFilters, so it must be set first
  readonly filters = signal<BallFilter>(this.loadInitialFilters());

  /** Active filters for the badge; a range counts once, as on the chips. */
  activeFilterCount: Signal<number> = computed(() => countActiveFilters(BALL_FILTER_CONFIGS, this.filters(), this.defaultFilters));

  /** Offline only: filters the known balls (online, the ball API filters). */
  readonly filteredBalls = computed(() => {
    const balls = this.ballsStore.knownBalls();
    const filters = this.filters();
    return this.filterBalls(balls, filters);
  });

  readonly itemLabel = 'Balls';

  constructor(
    private ballsStore: BallsStore,
    private ballService: BallService,
    private networkService: NetworkService,
    private analyticsService: AnalyticsService,
  ) {}

  /**
   * How many balls match the filters: the whole catalog via the ball API when
   * online (one-ball page, only `totalElements` is used), the known balls
   * offline or when the request fails.
   */
  async countMatches(filters: BallFilter): Promise<number> {
    if (this.networkService.isOnline) {
      try {
        const params = buildBallQueryParams({
          filters,
          defaultFilters: this.defaultFilters,
          favorites: [],
          search: '',
          sort: { field: BallSortField.RELEVANCE, direction: SortDirection.DESC, label: '' },
          arsenalIds: this.ballsStore.arsenal().map((ball) => ball.ball_id),
          page: 0,
          size: 1,
        });
        const page = await this.ballService.searchBalls(params);
        return page.page.totalElements;
      } catch (error) {
        console.error('Error counting balls:', error);
      }
    }
    return this.filterBalls(this.ballsStore.knownBalls(), filters).length;
  }

  saveFilters(): void {
    localStorage.setItem('ball-filter', JSON.stringify(this.filters()));
  }

  resetFilters(): void {
    this.filters.update(() => ({ ...this.defaultFilters }));
  }

  restoreSavedFilters(): void {
    this.filters.set(this.loadInitialFilters());
  }

  trackApplied(filters: BallFilter, activeFilterCount: number): void {
    void this.analyticsService.trackBallFilterApplied({
      active_filter_count: activeFilterCount,
      has_brands: filters.brands.length > 0,
      has_cores: filters.cores.length > 0,
      has_coverstocks: filters.coverstocks.length > 0,
      has_core_type: filters.coreType !== CoreType.ALL,
      has_coverstock_types: filters.coverstockTypes.length > 0,
      has_market: filters.market !== Market.ALL,
      has_rg_range: filters.minRg > 0 || filters.maxRg < 999,
      has_diff_range: filters.minDiff > 0 || filters.maxDiff < 999,
      in_arsenal_only: filters.inArsenal,
    });
  }

  filterBalls(balls: Ball[], filters: BallFilter): Ball[] {
    const filteredBalls = balls.filter((ball) => {
      return (
        (!filters.weight || ball.core_weight === filters.weight) &&
        (filters.brands.length === 0 || filters.brands.includes(ball.brand_name ?? '')) &&
        (filters.cores.length === 0 || filters.cores.includes(ball.core_name ?? '')) &&
        (filters.coverstocks.length === 0 || filters.coverstocks.includes(ball.coverstock_name ?? '')) &&
        (filters.coverstockTypes.length === 0 || filters.coverstockTypes.includes(ball.coverstock_type as CoverstockType)) &&
        (filters.market === Market.ALL || filters.market === ball.us_int) &&
        (filters.coreType === CoreType.ALL || filters.coreType === ball.core_type) &&
        (!filters.availability || ball.availability === 'Available') &&
        (filters.releaseDate === 'all' || filters.releaseDate === ball.release_date) &&
        filters.minRg <= (ball.core_rg ?? NaN) &&
        filters.maxRg >= (ball.core_rg ?? NaN) &&
        filters.minDiff <= (ball.core_diff ?? NaN) &&
        filters.maxDiff >= (ball.core_diff ?? NaN) &&
        (!filters.inArsenal || this.ballsStore.arsenal().some((arsenalBall) => arsenalBall.ball_id === ball.ball_id))
      );
    });
    return filteredBalls;
  }

  loadInitialFilters(): BallFilter {
    const storedFilter = localStorage.getItem('ball-filter');
    return storedFilter ? JSON.parse(storedFilter) : { ...this.defaultFilters };
  }
}

import { computed, Injectable, Signal, signal } from '@angular/core';
import { GAME_FILTER_CONFIGS } from 'src/app/core/configs/filter/game-filter.config';
import { FilterSource, GameFilter, TimeRange } from 'src/app/core/models/filter.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { Game } from 'src/app/core/models/game.model';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';

import { getGameBalls, getThrowBallKey, toGameBall } from '../../utils/game-utils/game-ball.utils';
import { countActiveFilters } from '../../utils/filter-utils/filter.utils';
import { toDateInput } from '../../utils/league-utils/league.utils';
import { DEFAULT_GAME_FILTERS, FIFTY_YEARS_MS, FILTER_ALL, FILTER_NONE } from '../../constants/app.constants';

@Injectable({
  providedIn: 'root',
})
export class GameFilterService implements FilterSource<GameFilter> {
  readonly filters = signal<GameFilter>({ ...DEFAULT_GAME_FILTERS });
  defaultFilters: GameFilter = DEFAULT_GAME_FILTERS;

  /** Active filters for the badge; a range counts once, as on the chips. */
  activeFilterCount: Signal<number> = computed(() => countActiveFilters(GAME_FILTER_CONFIGS, this.filters(), this.defaultFilters));

  readonly filteredGames = computed(() => {
    const games = this.gamesStore.games();
    const filters = this.filters();
    return this.filterGames(games, filters);
  });

  readonly itemLabel = 'Games';

  constructor(
    private gamesStore: GamesStore,
    private ballsStore: BallsStore,
    private analyticsService: AnalyticsService,
  ) {
    this.setDefaultFilters();
  }

  filterGames(games: Game[], filters: GameFilter): Game[] {
    const formatDate = (date: string) => date.split('T')[0];
    const startDate = formatDate(filters.startDate ?? new Date(Date.now() - FIFTY_YEARS_MS).toISOString());
    const endDate = formatDate(filters.endDate ?? new Date(Date.now() + FIFTY_YEARS_MS).toISOString());

    const matchesMultiSelect = (selected: string[], gameValues: string[]): boolean => {
      if (selected.includes(FILTER_ALL) || selected.length === 0) {
        return true;
      }

      const wantsNone = selected.includes(FILTER_NONE);
      const specific = selected.filter((value) => value !== FILTER_NONE && value !== FILTER_ALL);

      const noneMatch = wantsNone && gameValues.length === 0;
      const specificMatch = specific.length > 0 && gameValues.some((value) => specific.includes(value));

      return noneMatch || specificMatch;
    };

    // Games hold canonical balls. A saved filter can predate that ("Phaze", "Phaze 15lbs"), so its
    // values are brought to the same key the games use.
    const arsenal = this.ballsStore.arsenal();
    const known = this.ballsStore.knownBalls();
    const toKey = (value: string) => (value === FILTER_NONE || value === FILTER_ALL ? value : getThrowBallKey(toGameBall(value, arsenal, known)));
    const selectedBalls = filters.balls.map(toKey);

    return games.filter((game) => {
      const gameDate = formatDate(new Date(game.date).toISOString());

      return (
        gameDate >= startDate &&
        // west of UTC an evening game is already on the next day there; the day it was bowled counts too
        (gameDate <= endDate || toDateInput(game.date) <= endDate) &&
        game.totalScore >= filters.minScore &&
        game.totalScore <= filters.maxScore &&
        (filters.excludePractice ? !game.isPractice : true) &&
        (!filters.isPerfect || game.isPerfect) &&
        (!filters.isClean || game.isClean) &&
        (filters.leagues.includes(FILTER_ALL) || filters.leagues.length === 0 || filters.leagues.includes(game.league || FILTER_NONE)) &&
        matchesMultiSelect(filters.patterns, game.patterns ?? []) &&
        matchesMultiSelect(selectedBalls, getGameBalls(game))
      );
    });
  }

  /**
   * The filter values that show one league ('' for practice), optionally only the games from `from`
   * to before `to` (a season). Dates are compared by day here, so a range is passed as the middle
   * of its first and last day, which keeps the day the same in every time zone.
   */
  leagueFilter(league: string, from?: number, to?: number): Pick<GameFilter, 'leagues' | 'timeRange' | 'startDate' | 'endDate'> {
    const halfDay = 12 * 60 * 60 * 1000;
    return {
      leagues: [league],
      timeRange: TimeRange.ALL,
      startDate: from !== undefined ? new Date(from + halfDay).toISOString() : this.defaultFilters.startDate,
      endDate: to !== undefined ? new Date(to - halfDay).toISOString() : this.defaultFilters.endDate,
    };
  }

  saveFilters(): void {
    localStorage.setItem('game-filter', JSON.stringify(this.filters()));
  }

  /** Lets the filter follow a league that was renamed or merged into `to`, under the old name it would match no games; '' drops it. */
  renameLeague(from: string, to: string): void {
    if (!this.filters().leagues.includes(from)) return;
    this.filters.update((filters) => {
      const leagues = [...new Set(filters.leagues.map((league) => (league === from ? to : league)))].filter(Boolean);
      return { ...filters, leagues: leagues.length > 0 ? leagues : [FILTER_ALL] };
    });
    this.saveFilters();
  }

  /** How many games match some filters; the filter modal's count for its draft. */
  countMatches(filters: GameFilter): number {
    return this.filterGames(this.gamesStore.games(), filters).length;
  }

  trackApplied(filters: GameFilter, activeFilterCount: number): void {
    void this.analyticsService.trackGameFilterApplied({
      active_filter_count: activeFilterCount,
      has_leagues: filters.leagues.length > 0,
      has_balls: filters.balls.length > 0,
      has_patterns: filters.patterns.length > 0,
      has_date_range: !!filters.startDate || !!filters.endDate,
      has_score_range: filters.minScore > 0 || filters.maxScore < 300,
      exclude_practice: filters.excludePractice,
      is_clean_only: filters.isClean,
      is_perfect_only: filters.isPerfect,
      time_range: filters.timeRange,
    });
  }

  setDefaultFilters(): void {
    const startDate = localStorage.getItem('first-game');
    const defaultStartDate = startDate ? new Date(parseInt(startDate)).toISOString() : new Date(0).toISOString();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + 7);

    this.defaultFilters = {
      ...this.defaultFilters,
      startDate: defaultStartDate,
      endDate: endDate.toISOString(),
    };

    this.filters.set(this.loadInitialFilters());
  }

  private loadInitialFilters(): GameFilter {
    localStorage.removeItem('filter');
    const storedFilter = localStorage.getItem('game-filter');
    if (!storedFilter) return { ...this.defaultFilters };
    return this.withCurrentAllTimeDates({ ...this.defaultFilters, ...JSON.parse(storedFilter) });
  }

  /**
   * "All time" saved on an earlier day kept that day's bounds (the first game, a week ahead), so it
   * no longer matched the defaults and showed as an active filter. Bounds that still cover
   * everything move with the defaults; a start or end picked inside the history stays.
   */
  private withCurrentAllTimeDates(filters: GameFilter): GameFilter {
    if (filters.timeRange !== TimeRange.ALL) return filters;
    const day = (date?: string) => (date ?? '').split('T')[0];
    const today = day(new Date().toISOString());
    const coversStart = !filters.startDate || day(filters.startDate) <= day(this.defaultFilters.startDate);
    const coversEnd = !filters.endDate || day(filters.endDate) >= today;
    return {
      ...filters,
      startDate: coversStart ? this.defaultFilters.startDate : filters.startDate,
      endDate: coversEnd ? this.defaultFilters.endDate : filters.endDate,
    };
  }
}

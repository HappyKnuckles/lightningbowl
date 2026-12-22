import { ChangeDetectionStrategy, Component, computed, inject, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonDatetime, IonDatetimeButton, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption } from '@ionic/angular';

import { FilterDraft, GameFilter, TimeRange } from 'src/app/core/models/filter.model';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { GamesStore } from 'src/app/core/stores/games.store';
import { UtilsService } from 'src/app/core/utils/utils.service';

/** Time range presets and the start/end date pickers, with game days highlighted. A field of the game filter modal. */
@Component({
  selector: 'app-game-filter-time-range',
  templateUrl: './game-filter-time-range.component.html',
  styleUrl: './game-filter-time-range.component.scss',
  imports: [FormsModule, IonDatetime, IonDatetimeButton, IonItem, IonLabel, IonModal, IonSelect, IonSelectOption],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameFilterTimeRangeComponent implements OnInit {
  readonly gameFilterService = inject(GameFilterService);
  readonly draft = inject<FilterDraft<GameFilter>>(FilterDraft).draft;
  readonly #gamesStore = inject(GamesStore);
  readonly #utilsService = inject(UtilsService);

  readonly minStartDate = computed(() => this.gameFilterService.defaultFilters.startDate);
  /** Days with games, marked in the date pickers. */
  readonly highlightedDates = computed(() => {
    const backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--ion-color-primary').trim();
    return this.#gamesStore.games().map((game) => ({
      date: this.#utilsService.transformDate(new Date(game.date)),
      textColor: '#000000',
      backgroundColor,
    }));
  });
  readonly timeRanges = [
    { value: TimeRange.TODAY, label: 'Today' },
    { value: TimeRange.WEEK, label: 'Last week' },
    { value: TimeRange.MONTH, label: 'Last month' },
    { value: TimeRange.QUARTER, label: 'Last 3 months' },
    { value: TimeRange.HALF, label: 'Last 6 months' },
    { value: TimeRange.YEAR, label: 'Last year' },
    { value: TimeRange.ALL, label: 'All time' },
  ];

  readonly dateFormat = { date: { month: '2-digit', day: '2-digit', year: 'numeric' } } as const;

  ngOnInit(): void {
    const games = this.#gamesStore.games();
    const filters = this.draft();
    if (!filters.startDate && !filters.endDate && games.length > 0) {
      this.draft.update((current) => ({
        ...current,
        startDate: new Date(games[games.length - 1].date).toISOString(),
        endDate: new Date(games[0].date).toISOString(),
      }));
    }
  }

  /** A preset moves the start date back from now; "All time" goes back to the default start. */
  updateTimeRange(timeRange: TimeRange): void {
    const now = new Date(Date.now());
    let startDate: string;
    switch (timeRange) {
      case TimeRange.TODAY:
        startDate = new Date(now.setHours(0, 0, 0, 0)).toISOString();
        break;
      case TimeRange.WEEK:
        startDate = new Date(now.setDate(now.getDate() - 7)).toISOString();
        break;
      case TimeRange.MONTH:
        startDate = new Date(now.setMonth(now.getMonth() - 1)).toISOString();
        break;
      case TimeRange.QUARTER:
        startDate = new Date(now.setMonth(now.getMonth() - 3)).toISOString();
        break;
      case TimeRange.HALF:
        startDate = new Date(now.setMonth(now.getMonth() - 6)).toISOString();
        break;
      case TimeRange.YEAR:
        startDate = new Date(now.setFullYear(now.getFullYear() - 1)).toISOString();
        break;
      case TimeRange.ALL:
      default:
        startDate = this.gameFilterService.defaultFilters.startDate!;
        break;
    }
    this.draft.update((filters) => ({ ...filters, startDate, timeRange }));
  }

  updateDate(key: 'startDate' | 'endDate', value: string | string[] | null | undefined): void {
    const date = Array.isArray(value) ? value[0] : value;
    this.draft.update((filters) => ({ ...filters, [key]: date ?? undefined }));
  }
}

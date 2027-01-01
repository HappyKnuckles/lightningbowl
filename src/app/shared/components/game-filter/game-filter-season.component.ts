import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonItem, IonSelect, IonSelectOption } from '@ionic/angular';

import { FILTER_ALL } from 'src/app/core/constants/app.constants';
import { FilterDraft, GameFilter, TimeRange } from 'src/app/core/models/filter.model';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { seasonRanges } from 'src/app/core/utils/league-utils/league.utils';
import { UtilsService } from 'src/app/core/utils/utils.service';

/** Picks a season: sets the league and the dates of the game filter. Shown once a league has seasons. */
@Component({
  selector: 'app-game-filter-season',
  templateUrl: './game-filter-season.component.html',
  imports: [FormsModule, IonItem, IonSelect, IonSelectOption],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameFilterSeasonComponent {
  readonly #draft = inject<FilterDraft<GameFilter>>(FilterDraft).draft;
  readonly #gameFilterService = inject(GameFilterService);
  readonly #leaguesStore = inject(LeaguesStore);
  readonly #utilsService = inject(UtilsService);

  /** Every season of every league, newest first; picking one filters to its league and dates. */
  readonly options = computed(() =>
    this.#leaguesStore.leagueList().flatMap((league) =>
      seasonRanges(league)
        .reverse()
        .map((range) => ({
          key: `${league.name}\u0000${range.season.id}`,
          label: `${league.name} · ${range.season.name}`,
          filter: this.#gameFilterService.leagueFilter(league.name, range.from, range.to),
        })),
    ),
  );
  /** The season the filter shows exactly, if it does. */
  readonly selected = computed(() => {
    const filters = this.#draft();
    const sameDay = (a?: string, b?: string) => !!a && !!b && this.#utilsService.areDatesEqual(a, b);
    const match = this.options().find(
      ({ filter }) =>
        filters.leagues.length === 1 &&
        filters.leagues[0] === filter.leagues[0] &&
        sameDay(filters.startDate, filter.startDate) &&
        sameDay(filters.endDate, filter.endDate),
    );
    return match?.key ?? '';
  });

  select(key: string): void {
    const { startDate, endDate } = this.#gameFilterService.defaultFilters;
    const filter = this.options().find((option) => option.key === key)?.filter ?? {
      leagues: [FILTER_ALL],
      timeRange: TimeRange.ALL,
      startDate,
      endDate,
    };
    this.#draft.update((filters) => ({ ...filters, ...filter }));
  }
}

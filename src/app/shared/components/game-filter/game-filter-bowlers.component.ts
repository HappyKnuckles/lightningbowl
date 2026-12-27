import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonItem, IonSelect, IonSelectOption } from '@ionic/angular';

import { FILTER_ALL } from 'src/app/core/constants/app.constants';
import { FilterDraft, GameFilter } from 'src/app/core/models/filter.model';
import { BowlersStore } from 'src/app/core/stores/bowlers.store';

/** The bowler select of the game filter modal, shown once there is more than one bowler. */
@Component({
  selector: 'app-game-filter-bowlers',
  templateUrl: './game-filter-bowlers.component.html',
  imports: [FormsModule, IonItem, IonSelect, IonSelectOption],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameFilterBowlersComponent {
  readonly #draft = inject<FilterDraft<GameFilter>>(FilterDraft).draft;
  readonly bowlersStore = inject(BowlersStore);

  readonly all = FILTER_ALL;
  readonly selected = computed(() => this.#draft().bowlers ?? [FILTER_ALL]);

  select(bowlers: string[]): void {
    this.#draft.update((filters) => ({ ...filters, bowlers: bowlers.length > 0 ? bowlers : [FILTER_ALL] }));
  }
}

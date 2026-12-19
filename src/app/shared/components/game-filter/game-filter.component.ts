import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { GAME_FILTER_CONFIGS } from 'src/app/core/configs/filter/game-filter.config';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { GenericFilterComponent } from '../generic-filter/generic-filter.component';

/** The game filter modal (stats and history): the generic filter with the game configs. */
@Component({
  selector: 'app-game-filter',
  template: '<app-generic-filter class="ion-page" [configs]="configs" [source]="gameFilterService" />',
  imports: [GenericFilterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameFilterComponent {
  readonly gameFilterService = inject(GameFilterService);
  readonly configs = GAME_FILTER_CONFIGS;
}

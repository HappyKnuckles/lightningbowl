import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { BALL_FILTER_CONFIGS } from 'src/app/core/configs/filter/ball-filter.config';
import { BallFilterService } from 'src/app/core/services/ball-filter/ball-filter.service';
import { GenericFilterComponent } from '../generic-filter/generic-filter.component';

/** The ball filter modal: the generic filter with the ball configs. */
@Component({
  selector: 'app-ball-filter',
  template: '<app-generic-filter class="ion-page" [configs]="configs" [source]="ballFilterService" />',
  imports: [GenericFilterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BallFilterComponent {
  readonly ballFilterService = inject(BallFilterService);
  readonly configs = BALL_FILTER_CONFIGS;
}

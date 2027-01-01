import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonItem, IonLabel, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronExpandOutline } from 'ionicons/icons';

import { FilterDraft, GameFilter } from 'src/app/core/models/filter.model';
import { ThrowBall } from 'src/app/core/models/game.model';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { FILTER_ALL } from 'src/app/core/constants/app.constants';
import { gameBallLabel } from 'src/app/core/utils/ball-utils/arsenal-ball.utils';
import { fromBallFilterValue, getThrowBallKey } from 'src/app/core/utils/game-utils/game-ball.utils';

import { alertEnterAnimation, alertLeaveAnimation } from '../../animations/alert.animation';
import { BallSelectComponent } from '../ball-select/ball-select.component';

/** The ball picker of the game filter modal: picks from the arsenal, stores the balls' keys. */
@Component({
  selector: 'app-game-filter-balls',
  templateUrl: './game-filter-balls.component.html',
  styleUrl: './game-filter-balls.component.scss',
  imports: [IonItem, IonLabel, IonModal, BallSelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameFilterBallsComponent {
  readonly #draft = inject<FilterDraft<GameFilter>>(FilterDraft).draft;
  readonly ballsStore = inject(BallsStore);

  readonly #values = computed(() => (this.#draft().balls ?? []).filter((value) => value && value !== FILTER_ALL));
  /** The filter's keys as balls, for the ball picker. */
  readonly selectedBalls = computed<ThrowBall[]>(() =>
    this.#values().map((value) => fromBallFilterValue(value, this.ballsStore.arsenal(), this.ballsStore.knownBalls())),
  );

  readonly summary = computed(() => {
    const arsenal = this.ballsStore.arsenal();
    return (
      this.selectedBalls()
        .map((ball) => gameBallLabel(ball, arsenal))
        .join(', ') || 'All'
    );
  });
  readonly enterAnimation = alertEnterAnimation;
  readonly leaveAnimation = alertLeaveAnimation;

  constructor() {
    addIcons({ chevronExpandOutline });
  }

  select(balls: ThrowBall[]): void {
    const keys = balls.map(getThrowBallKey);
    this.#draft.update((filters) => ({ ...filters, balls: keys.length > 0 ? keys : [FILTER_ALL] }));
  }
}

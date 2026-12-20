import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonItem, IonLabel, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronExpandOutline } from 'ionicons/icons';

import { ThrowBall } from 'src/app/core/models/game.model';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { FILTER_ALL } from 'src/app/core/constants/app.constants';
import { formatThrowBall, getThrowBallKey, toGameBall } from 'src/app/core/utils/game-utils/game-ball.utils';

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
  readonly #gameFilterService = inject(GameFilterService);
  readonly ballsStore = inject(BallsStore);

  readonly #values = computed(() => (this.#gameFilterService.filters().balls ?? []).filter((value) => value && value !== FILTER_ALL));
  /** The filter's "Name{weight}" keys as balls, for the ball picker. */
  readonly selectedBalls = computed<ThrowBall[]>(() =>
    this.#values().map((value) => toGameBall(value, this.ballsStore.arsenal(), this.ballsStore.knownBalls())),
  );

  readonly summary = computed(() => {
    const balls = this.selectedBalls();
    return balls.length > 0 ? balls.map(formatThrowBall).join(', ') : 'All';
  });
  readonly enterAnimation = alertEnterAnimation;
  readonly leaveAnimation = alertLeaveAnimation;

  constructor() {
    addIcons({ chevronExpandOutline });
  }

  select(balls: ThrowBall[]): void {
    const keys = balls.map(getThrowBallKey);
    this.#gameFilterService.filters.update((filters) => ({ ...filters, balls: keys.length > 0 ? keys : [FILTER_ALL] }));
  }
}

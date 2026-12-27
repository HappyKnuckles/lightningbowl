import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { IonItem, IonLabel, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronExpandOutline } from 'ionicons/icons';

import { Ball } from 'src/app/core/models/ball.model';
import { FilterDraft, GameFilter } from 'src/app/core/models/filter.model';
import { ThrowBall } from 'src/app/core/models/game.model';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { FILTER_ALL } from 'src/app/core/constants/app.constants';
import { formatThrowBall, getThrowBallKey, toGameBall } from 'src/app/core/utils/game-utils/game-ball.utils';
import { rankArsenalByUsage } from 'src/app/core/utils/game-utils/usage.utils';
import { ballPickerFor } from 'src/app/core/utils/ball-utils/ball-picker.utils';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';

import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';

/** The ball picker of the game filter modal: picks from the arsenal, stores the balls' keys. */
@Component({
  selector: 'app-game-filter-balls',
  templateUrl: './game-filter-balls.component.html',
  styleUrl: './game-filter-balls.component.scss',
  imports: [IonItem, IonLabel, IonModal, GenericTypeaheadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameFilterBallsComponent {
  readonly #draft = inject<FilterDraft<GameFilter>>(FilterDraft).draft;
  readonly ballsStore = inject(BallsStore);
  readonly #gamesStore = inject(GamesStore);

  readonly #values = computed(() => (this.#draft().balls ?? []).filter((value) => value && value !== FILTER_ALL));
  /** The filter's "Name{weight}" keys as balls, for the ball picker. */
  readonly selectedBalls = computed<ThrowBall[]>(() =>
    this.#values().map((value) => toGameBall(value, this.ballsStore.arsenal(), this.ballsStore.knownBalls())),
  );

  readonly summary = computed(() => {
    const balls = this.selectedBalls();
    return balls.length > 0 ? balls.map(formatThrowBall).join(', ') : 'All';
  });
  /** The typeahead's list, the arsenal's most used balls first, and which of them are selected. */
  readonly picker = computed(() =>
    ballPickerFor(this.selectedBalls(), rankArsenalByUsage(this.ballsStore.arsenal(), this.#gamesStore.games()), this.ballsStore.knownBalls()),
  );
  readonly typeaheadConfig = inject(TypeaheadConfigService).arsenalBall;
  readonly presentingElement = getPresentingElement();

  constructor() {
    addIcons({ chevronExpandOutline });
  }

  select(balls: Ball[]): void {
    const keys = balls.map((ball) => getThrowBallKey({ name: ball.ball_name, weight: ball.core_weight }));
    this.#draft.update((filters) => ({ ...filters, balls: keys.length > 0 ? keys : [FILTER_ALL] }));
  }
}

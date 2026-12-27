import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from '@angular/core';
import { IonButton, IonIcon, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowUndoOutline, barChartOutline, bowlingBallOutline, checkmarkOutline, closeCircleOutline } from 'ionicons/icons';
import { PINS } from 'src/app/core/constants/app.constants';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { Ball } from 'src/app/core/models/ball.model';
import { ThrowBall } from 'src/app/core/models/game.model';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { findBall, formatThrowBall } from 'src/app/core/utils/game-utils/game-ball.utils';
import { pinsKnockedDownByThrow, getThrowOutcome } from 'src/app/core/utils/game-utils/pin.utils';
import { alertEnterAnimation, alertLeaveAnimation } from '../../animations/alert.animation';
import { BallSelectComponent } from '../ball-select/ball-select.component';
import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';
import { ballImageUrl } from 'src/app/core/utils/ball-utils/ball-image.utils';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';

export interface ThrowConfirmedEvent {
  pinsKnockedDown: number[];
}

export type PinShortcut = 'gutter' | 'spare' | 'strike';

const SHORTCUT_LABELS: Record<PinShortcut, { aria: string; text: string }> = {
  gutter: { aria: 'Gutter', text: '-' },
  spare: { aria: 'Spare', text: '/' },
  strike: { aria: 'Strike', text: 'X' },
};

interface PinView {
  number: number;
  active: boolean;
  knockedDown: boolean;
  disabled: boolean;
}

const PIN_LAYOUT: readonly number[][] = [[7, 8, 9, 10], [4, 5, 6], [2, 3], [1]];

@Component({
  selector: 'app-pin-input',
  templateUrl: './pin-input.component.html',
  styleUrls: ['./pin-input.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonButton, IonIcon, IonModal, BallSelectComponent, GenericTypeaheadComponent],
})
export class PinInputComponent {
  ballsStore = inject(BallsStore);
  private toastService = inject(ToastService);
  private typeaheadConfigService = inject(TypeaheadConfigService);

  readonly ballTypeaheadConfig = this.typeaheadConfigService.ball;

  pinsLeftStanding = input<number[]>(PINS);
  canStrike = input<boolean>(false);
  canSpare = input<boolean>(false);
  canUndo = input<boolean>(false);
  /** Pad is read-only: the cursor sits on a finished game's last throw and there is nothing left to record. */
  inputLocked = input<boolean>(false);
  selectHitPins = input<boolean>(true);
  showStatsButton = input<boolean>(false);
  statsEnabled = input<boolean>();
  selectedBall = input<ThrowBall | undefined>(undefined);
  /** Off when the game records one ball for the whole game. The picker then lives in the game details. */
  showBallSelector = input<boolean>(true);
  /** Mobile installed presents the deck as a bottom sheet over the score grid. False means inline deck. */
  sheet = input<boolean>(false);

  /** Bowler whose arsenal the picker offers; empty means the active bowler. */
  bowlerId = input<string>('');

  throwConfirmed = output<ThrowConfirmedEvent>();
  undoRequested = output<void>();
  statsClick = output<void>();
  ballSelected = output<ThrowBall | undefined>();

  readonly isBallModalOpen = signal(false);
  readonly isAddBallModalOpen = signal(false);
  enterAnimation = alertEnterAnimation;
  leaveAnimation = alertLeaveAnimation;
  /** So the all-balls picker opens as a card like everywhere else, not full screen (#766). */
  readonly presentingElement = getPresentingElement();

  readonly arsenal = computed(() => (this.bowlerId() ? this.ballsStore.arsenalForBowler(this.bowlerId()) : this.ballsStore.activeArsenal()));

  /** Current ThrowBall as the selection list BallSelectComponent takes */
  readonly selectedBalls = computed<ThrowBall[]>(() => {
    const ball = this.selectedBall();
    return ball ? [ball] : [];
  });

  /** Arsenal thumbnail of the currently selected ball, if available */
  readonly selectedBallThumbnail = computed<string | undefined>(() => {
    const arsenalBall = findBall(this.selectedBall(), this.ballsStore.arsenal());
    return arsenalBall?.thumbnail_image ? ballImageUrl(arsenalBall) : undefined;
  });

  readonly selectedBallDisplayName = computed(() => formatThrowBall(this.selectedBall()));

  /** Pins tapped but not confirmed. A model, so a parent that destroys the deck can keep them. */
  readonly selectedPins = model<number[]>([]);

  readonly hasSelection = computed(() => this.selectedPins().length > 0);

  /** Pins the ball being entered knocks down, given what is tapped. */
  readonly pinsKnockedDown = computed(() => pinsKnockedDownByThrow(this.pinsLeftStanding(), this.selectedPins(), this.selectHitPins()));

  /**
   * The one shortcut that confirming an empty deck doesn't already cover. Tapping the pins knocked down,
   * an empty deck records a miss, so the shortcut is a strike (first ball) or a spare. Tapping the pins
   * left standing, an empty deck records the strike or spare, so the shortcut is a gutter.
   */
  readonly shortcut = computed<PinShortcut | undefined>(() => {
    if (!this.selectHitPins()) return 'gutter';
    if (this.canStrike()) return 'strike';
    if (this.canSpare()) return 'spare';
    return undefined;
  });

  readonly shortcutLabel = computed(() => SHORTCUT_LABELS[this.shortcut() ?? 'strike']);

  /** Leave, pins down and split for the ball being entered, so it can be checked before confirming. */
  readonly throwOutcome = computed(() => getThrowOutcome(this.pinsLeftStanding(), this.pinsKnockedDown()));

  readonly pinRows = computed<PinView[][]>(() => {
    const standing = this.pinsLeftStanding();
    const selected = this.selectedPins();
    const locked = this.inputLocked();
    const hitMode = this.selectHitPins();

    return PIN_LAYOUT.map((row) =>
      row.map((n) => {
        const available = standing.includes(n);
        const isSelected = selected.includes(n);
        return {
          number: n,
          knockedDown: !available,
          // "active" = lit/standing; only meaningful for available pins
          active: available && (hitMode ? !isSelected : isSelected),
          disabled: !available || locked,
        };
      }),
    );
  });

  constructor() {
    addIcons({ checkmarkOutline, arrowUndoOutline, closeCircleOutline, barChartOutline, bowlingBallOutline });
  }

  openBallSelector(): void {
    if (this.arsenal().length === 0) {
      this.isAddBallModalOpen.set(true);
      return;
    }
    this.isBallModalOpen.set(true);
  }

  closeBallSelector(): void {
    this.isBallModalOpen.set(false);
  }

  closeAddBallModal(): void {
    this.isAddBallModalOpen.set(false);
  }

  /**
   * Balls picked from the ball API when the arsenal is still empty. Every pick is
   * saved, not just the first: adding three balls and getting one is the kind of silent
   * loss you only notice much later. A single ball is used for this throw straight away;
   * with several there is no way to know which one is in hand, so the arsenal picker opens
   * for the user to choose.
   */
  async onBallAdd(balls: Ball[]): Promise<void> {
    this.isAddBallModalOpen.set(false);
    if (balls.length === 0) return;

    const failed = await this.ballsStore.saveBallsToArsenal(balls, this.bowlerId() || undefined);
    const saved = balls.filter((ball) => !failed.includes(ball));

    if (failed.length) {
      this.toastService.showToast(TOAST_MESSAGES.ballSaveError, 'bug', true);
    } else {
      this.toastService.showToast(TOAST_MESSAGES.ballSaveSuccess, 'checkmark-outline');
    }

    if (saved.length === 0) return;

    if (saved.length === 1) {
      this.ballSelected.emit({ name: saved[0].ball_name, weight: saved[0].core_weight });
      return;
    }

    this.isBallModalOpen.set(true);
  }

  onBallSelection(selected: ThrowBall[]): void {
    this.ballSelected.emit(selected[0]);
    this.isBallModalOpen.set(false);
  }

  togglePin(pinNumber: number): void {
    if (this.inputLocked()) return;
    if (!this.pinsLeftStanding().includes(pinNumber)) return;

    this.selectedPins.update((pins) => (pins.includes(pinNumber) ? pins.filter((p) => p !== pinNumber) : [...pins, pinNumber]));
  }

  clearSelectedPins(): void {
    this.selectedPins.set([]);
  }

  undoLastThrow(): void {
    this.selectedPins.set([]);
    this.undoRequested.emit();
  }

  confirmThrow(): void {
    if (this.inputLocked()) return;

    this.throwConfirmed.emit({ pinsKnockedDown: [...this.pinsKnockedDown()] });
    this.selectedPins.set([]);
  }

  recordShortcut(): void {
    const shortcut = this.shortcut();
    if (shortcut === 'strike') this.recordStrike();
    else if (shortcut === 'spare') this.recordSpare();
    else if (shortcut === 'gutter') this.recordGutter();
  }

  recordStrike(): void {
    if (!this.canStrike() || this.inputLocked()) return;
    this.throwConfirmed.emit({ pinsKnockedDown: [...this.pinsLeftStanding()] });
    this.selectedPins.set([]);
  }

  recordSpare(): void {
    if (!this.canSpare() || this.inputLocked()) return;
    this.throwConfirmed.emit({ pinsKnockedDown: [...this.pinsLeftStanding()] });
    this.selectedPins.set([]);
  }

  recordGutter(): void {
    if (this.inputLocked()) return;
    this.throwConfirmed.emit({ pinsKnockedDown: [] });
    this.selectedPins.set([]);
  }
}

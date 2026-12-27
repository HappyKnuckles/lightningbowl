import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { PINS } from 'src/app/core/constants/app.constants';
import { Ball } from 'src/app/core/models/ball.model';
import { ThrowBall } from 'src/app/core/models/game.model';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { makeBall } from 'src/testing/fixtures';
import { PinInputComponent, ThrowConfirmedEvent } from './pin-input.component';

describe('PinInputComponent', () => {
  let component: PinInputComponent;
  let fixture: ComponentFixture<PinInputComponent>;

  const arsenal = signal<Ball[]>([]);
  const saveBallsToArsenal = vi.fn<(balls: Ball[]) => Promise<Ball[]>>();
  const showToast = vi.fn();

  const host = (): HTMLElement => fixture.nativeElement;

  /** Every rendered pin button, in layout order (7-8-9-10, 4-5-6, 2-3, 1). */
  const pinButtons = (): HTMLElement[] => Array.from(host().querySelectorAll<HTMLElement>('.pin-deck .pin'));

  /** The pin button carrying `pinNumber`, whatever row it sits in. */
  const pinButton = (pinNumber: number): HTMLElement => {
    const button = pinButtons().find((el) => el.textContent?.trim() === String(pinNumber));
    if (!button) throw new Error(`No pin button rendered for pin ${pinNumber}`);
    return button;
  };

  /**
   * Ionic reflects `disabled` to the attribute on its own render cycle, so the
   * property is what the binding has actually set by the time a spec looks.
   */
  const isDisabled = (el: HTMLElement): boolean => (el as HTMLElement & { disabled?: boolean }).disabled === true;

  beforeEach(async () => {
    arsenal.set([]);
    saveBallsToArsenal.mockReset().mockResolvedValue([]);
    showToast.mockReset();

    await TestBed.configureTestingModule({
      imports: [PinInputComponent],
      providers: [
        { provide: BallsStore, useValue: { arsenal, activeArsenal: arsenal, saveBallsToArsenal, url: '' } },
        { provide: ToastService, useValue: { showToast } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PinInputComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('selectedBallThumbnail', () => {
    it('uses the image URL the ball API gives as it is', () => {
      arsenal.set([makeBall({ ball_name: 'IQ Tour', core_weight: '15', thumbnail_image: 'https://images.lightningbowl.de/balls/abc.png' })]);
      fixture.componentRef.setInput('selectedBall', { name: 'IQ Tour', weight: '15' });

      expect(component.selectedBallThumbnail()).toBe('https://images.lightningbowl.de/balls/abc.png');
    });

    it('completes a bowwwl.com path saved with an older arsenal ball', () => {
      arsenal.set([makeBall({ ball_name: 'IQ Tour', core_weight: '15', thumbnail_image: '/sites/default/files/iq.png' })]);
      fixture.componentRef.setInput('selectedBall', { name: 'IQ Tour', weight: '15' });

      expect(component.selectedBallThumbnail()).toBe('https://bowwwl.com/sites/default/files/iq.png');
    });
  });

  describe('onBallAdd', () => {
    const iq = makeBall({ ball_id: 'b1', ball_name: 'IQ Tour', core_weight: '15' });
    const phaze = makeBall({ ball_id: 'b2', ball_name: 'Phaze II', core_weight: '15' });

    it('saves every selected ball to the arsenal, not just the first', async () => {
      await component.onBallAdd([iq, phaze]);

      expect(saveBallsToArsenal).toHaveBeenCalledWith([iq, phaze], undefined);
    });

    it('uses the ball straight away when only one was added', async () => {
      const emitted: (ThrowBall | undefined)[] = [];
      component.ballSelected.subscribe((ball) => emitted.push(ball));

      await component.onBallAdd([iq]);

      expect(emitted).toEqual([{ name: 'IQ Tour', weight: '15' }]);
      expect(component.isBallModalOpen()).toBe(false);
    });

    it('asks which ball to use when several were added', async () => {
      const emitted: (ThrowBall | undefined)[] = [];
      component.ballSelected.subscribe((ball) => emitted.push(ball));

      await component.onBallAdd([iq, phaze]);

      expect(emitted).toEqual([]);
      expect(component.isBallModalOpen()).toBe(true);
    });

    it('still offers the balls that saved when one of them failed', async () => {
      saveBallsToArsenal.mockResolvedValue([phaze]);
      const emitted: (ThrowBall | undefined)[] = [];
      component.ballSelected.subscribe((ball) => emitted.push(ball));

      await component.onBallAdd([iq, phaze]);

      expect(emitted).toEqual([{ name: 'IQ Tour', weight: '15' }]);
    });

    it('does nothing when nothing was picked', async () => {
      await component.onBallAdd([]);

      expect(saveBallsToArsenal).not.toHaveBeenCalled();
    });
  });

  describe('pin rows', () => {
    it('lays the deck out back row first', () => {
      expect(component.pinRows().map((row) => row.map((pin) => pin.number))).toEqual([[7, 8, 9, 10], [4, 5, 6], [2, 3], [1]]);
      expect(pinButtons().map((el) => el.textContent?.trim())).toEqual(['7', '8', '9', '10', '4', '5', '6', '2', '3', '1']);
    });

    it('marks pins that are no longer standing as knocked down and disabled', () => {
      fixture.componentRef.setInput('pinsLeftStanding', [1, 5]);
      fixture.detectChanges();

      const pins = component.pinRows().flat();

      expect(pins.filter((pin) => !pin.knockedDown).map((pin) => pin.number)).toEqual([5, 1]);
      expect(pins.filter((pin) => pin.disabled).map((pin) => pin.number)).toEqual([7, 8, 9, 10, 4, 6, 2, 3]);
      expect(pinButton(7).classList).toContain('knocked-down');
      expect(pinButton(5).classList).not.toContain('knocked-down');
    });

    it('disables the whole deck once the game is complete', () => {
      fixture.componentRef.setInput('inputLocked', true);
      fixture.detectChanges();

      expect(
        component
          .pinRows()
          .flat()
          .every((pin) => pin.disabled),
      ).toBe(true);
    });

    it('dims a selected pin in hit mode — you tap what you knocked down', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      component.togglePin(5);
      fixture.detectChanges();

      const pins = component.pinRows().flat();

      expect(pins.find((pin) => pin.number === 5)?.active).toBe(false);
      expect(pins.find((pin) => pin.number === 1)?.active).toBe(true);
      expect(pinButton(5).classList).not.toContain('active');
    });

    it('lights a selected pin in leave mode — you tap what is left standing', () => {
      fixture.componentRef.setInput('selectHitPins', false);
      component.togglePin(5);
      fixture.detectChanges();

      const pins = component.pinRows().flat();

      expect(pins.find((pin) => pin.number === 5)?.active).toBe(true);
      expect(pins.find((pin) => pin.number === 1)?.active).toBe(false);
      expect(pinButton(5).classList).toContain('active');
    });
  });

  describe('throw outcome', () => {
    const outcomeText = (): string | undefined => host().querySelector('.throw-outcome')?.textContent?.replace(/\s+/g, ' ').trim();

    it('shows the leave and how many pins go down before the ball is confirmed', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      fixture.componentRef.setInput('pinsLeftStanding', [4, 6, 7, 8, 9, 10]);
      component.togglePin(4);
      component.togglePin(9);
      fixture.detectChanges();

      expect(outcomeText()).toBe('Leave 6 · 7 · 8 · 10 2 down');
    });

    it('tags a split left on a full rack', () => {
      fixture.componentRef.setInput('selectHitPins', false);
      component.togglePin(7);
      component.togglePin(10);
      fixture.detectChanges();

      expect(outcomeText()).toBe('Leave 7 · 10 8 down Split');
    });

    it('calls a full rack with nothing left a strike', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      for (const pin of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) component.togglePin(pin);
      fixture.detectChanges();

      expect(outcomeText()).toBe('Strike 10 down');
    });

    it('counts the pins when the leave is too long to list', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      component.togglePin(1);
      fixture.detectChanges();

      expect(outcomeText()).toBe('9 standing 1 down');
    });

    it('says what confirming records before the first tap', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      fixture.detectChanges();
      expect(outcomeText()).toBe('Miss 0 down');

      fixture.componentRef.setInput('selectHitPins', false);
      fixture.detectChanges();
      expect(outcomeText()).toBe('Strike 10 down');
    });

    it('shows only the tick once the game is complete', () => {
      fixture.componentRef.setInput('inputLocked', true);
      fixture.detectChanges();

      expect(outcomeText()).toBe('');
    });
  });

  describe('togglePin', () => {
    it('selects and deselects a standing pin', () => {
      component.togglePin(3);
      expect(component.selectedPins()).toEqual([3]);
      expect(component.hasSelection()).toBe(true);

      component.togglePin(3);
      expect(component.selectedPins()).toEqual([]);
      expect(component.hasSelection()).toBe(false);
    });

    it('ignores pins that are already down', () => {
      fixture.componentRef.setInput('pinsLeftStanding', [1, 2]);
      fixture.detectChanges();

      component.togglePin(7);

      expect(component.selectedPins()).toEqual([]);
    });

    it('ignores taps once the game is complete', () => {
      fixture.componentRef.setInput('inputLocked', true);
      fixture.detectChanges();

      component.togglePin(1);

      expect(component.selectedPins()).toEqual([]);
    });

    it('selects on click', () => {
      pinButton(10).click();
      fixture.detectChanges();

      expect(component.selectedPins()).toEqual([10]);
    });
  });

  describe('confirmThrow', () => {
    it('emits the selected pins in hit mode', () => {
      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.togglePin(1);
      component.togglePin(3);
      component.confirmThrow();

      expect(emitted).toEqual([{ pinsKnockedDown: [1, 3] }]);
    });

    it('emits the complement of the selection in leave mode', () => {
      fixture.componentRef.setInput('selectHitPins', false);
      fixture.componentRef.setInput('pinsLeftStanding', [1, 2, 3, 4]);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.togglePin(2);
      component.confirmThrow();

      expect(emitted).toEqual([{ pinsKnockedDown: [1, 3, 4] }]);
    });

    it('emits an empty miss when nothing is selected in hit mode', () => {
      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.confirmThrow();

      expect(emitted).toEqual([{ pinsKnockedDown: [] }]);
    });

    it('clears the selection so the next throw starts fresh', () => {
      component.togglePin(6);
      component.confirmThrow();

      expect(component.selectedPins()).toEqual([]);
    });

    it('does not emit a copy of the standing pins array', () => {
      fixture.componentRef.setInput('selectHitPins', false);
      const standing = [1, 2, 3];
      fixture.componentRef.setInput('pinsLeftStanding', standing);
      fixture.detectChanges();

      let emitted: number[] | undefined;
      component.throwConfirmed.subscribe((event) => (emitted = event.pinsKnockedDown));

      component.confirmThrow();

      expect(emitted).toEqual([1, 2, 3]);
      expect(emitted).not.toBe(standing);
    });

    it('emits nothing once the game is complete', () => {
      fixture.componentRef.setInput('inputLocked', true);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.confirmThrow();

      expect(emitted).toEqual([]);
    });
  });

  describe('score shortcuts', () => {
    it('records a strike as every standing pin when allowed', () => {
      fixture.componentRef.setInput('canStrike', true);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.togglePin(1);
      component.recordStrike();

      expect(emitted).toEqual([{ pinsKnockedDown: PINS }]);
      expect(component.selectedPins()).toEqual([]);
    });

    it('records a spare as the remaining standing pins when allowed', () => {
      fixture.componentRef.setInput('canSpare', true);
      fixture.componentRef.setInput('pinsLeftStanding', [4, 7]);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.recordSpare();

      expect(emitted).toEqual([{ pinsKnockedDown: [4, 7] }]);
    });

    it('records a gutter as no pins at all', () => {
      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.togglePin(5);
      component.recordGutter();

      expect(emitted).toEqual([{ pinsKnockedDown: [] }]);
      expect(component.selectedPins()).toEqual([]);
    });

    it('stays silent when the shortcut is not available', () => {
      fixture.componentRef.setInput('canStrike', false);
      fixture.componentRef.setInput('canSpare', false);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.recordStrike();
      component.recordSpare();

      expect(emitted).toEqual([]);
    });

    it('stays silent once the game is complete', () => {
      fixture.componentRef.setInput('canStrike', true);
      fixture.componentRef.setInput('canSpare', true);
      fixture.componentRef.setInput('inputLocked', true);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.recordStrike();
      component.recordSpare();
      component.recordGutter();

      expect(emitted).toEqual([]);
    });

    it('offers only the shortcut an empty confirm does not cover', () => {
      const shortcut = (): HTMLElement => host().querySelector<HTMLElement>('.shortcut-btn')!;

      fixture.componentRef.setInput('selectHitPins', true);
      fixture.componentRef.setInput('canStrike', true);
      fixture.detectChanges();
      expect(shortcut().textContent?.trim()).toBe('X');

      fixture.componentRef.setInput('canStrike', false);
      fixture.componentRef.setInput('canSpare', true);
      fixture.detectChanges();
      expect(shortcut().textContent?.trim()).toBe('/');

      // Tapping the pins left standing, an empty confirm is the strike or spare; the shortcut is the gutter.
      fixture.componentRef.setInput('selectHitPins', false);
      fixture.detectChanges();
      expect(shortcut().textContent?.trim()).toBe('-');
    });

    it('records the shortcut on offer', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      fixture.componentRef.setInput('canStrike', true);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));
      host().querySelector<HTMLElement>('.shortcut-btn')!.click();

      expect(emitted).toEqual([{ pinsKnockedDown: PINS }]);
    });

    it('disables the shortcut when the frame allows neither strike nor spare', () => {
      fixture.componentRef.setInput('selectHitPins', true);
      fixture.detectChanges();

      expect(component.shortcut()).toBeUndefined();
      expect(isDisabled(host().querySelector<HTMLElement>('.shortcut-btn')!)).toBe(true);
    });
  });

  describe('clear and undo', () => {
    it('clears the selection without emitting a throw', () => {
      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.togglePin(2);
      host().querySelector<HTMLElement>('.clear-btn')!.click();

      expect(component.selectedPins()).toEqual([]);
      expect(emitted).toEqual([]);
    });

    it('disables clear while nothing is tapped', () => {
      fixture.detectChanges();
      expect(isDisabled(host().querySelector<HTMLElement>('.clear-btn')!)).toBe(true);

      component.togglePin(2);
      fixture.detectChanges();
      expect(isDisabled(host().querySelector<HTMLElement>('.clear-btn')!)).toBe(false);
    });

    it('drops the selection and asks the parent to undo', () => {
      let undos = 0;
      component.undoRequested.subscribe(() => undos++);

      component.togglePin(9);
      component.undoLastThrow();

      expect(component.selectedPins()).toEqual([]);
      expect(undos).toBe(1);
    });
  });

  describe('stats button', () => {
    it('is hidden unless the series asks for it', () => {
      expect(host().querySelector('.stats-btn')).toBeNull();

      fixture.componentRef.setInput('showStatsButton', true);
      fixture.componentRef.setInput('statsEnabled', true);
      fixture.detectChanges();

      expect(host().querySelector('.stats-btn')).not.toBeNull();
    });

    it('is disabled while there are no live stats to show', () => {
      fixture.componentRef.setInput('showStatsButton', true);
      fixture.componentRef.setInput('statsEnabled', false);
      fixture.detectChanges();

      expect(isDisabled(host().querySelector<HTMLElement>('.stats-btn')!)).toBe(true);
    });

    it('emits statsClick when tapped', () => {
      fixture.componentRef.setInput('showStatsButton', true);
      fixture.componentRef.setInput('statsEnabled', true);
      fixture.detectChanges();

      let clicks = 0;
      component.statsClick.subscribe(() => clicks++);

      host().querySelector<HTMLElement>('.stats-btn')!.click();

      expect(clicks).toBe(1);
    });
  });

  describe('layout', () => {
    it('puts clear and undo in the corner beside the rack, in either layout', () => {
      for (const sheet of [false, true]) {
        fixture.componentRef.setInput('sheet', sheet);
        fixture.detectChanges();

        expect(host().querySelector('.pin-input-container')!.classList.contains('sheet')).toBe(sheet);
        expect(host().querySelector('.pin-deck > .corner-actions > .clear-btn')).not.toBeNull();
        expect(host().querySelector('.pin-deck > .corner-actions > .undo-btn')).not.toBeNull();
      }
    });

    it('lines up the shortcut, the throw outcome and confirm in one row below the rack', () => {
      const row = host().querySelector('.pin-input-container > .throw-row');
      const classes = Array.from(row?.children ?? []).map((el) => el.classList[0]);

      expect(classes).toEqual(['shortcut-btn', 'throw-outcome', 'confirm-btn']);
      expect(host().querySelector('.pin-deck')!.compareDocumentPosition(row!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('confirms the throw from the confirm button', () => {
      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      component.togglePin(1);
      fixture.detectChanges();
      host().querySelector<HTMLElement>('.confirm-btn')!.click();

      expect(emitted).toEqual([{ pinsKnockedDown: [1] }]);
    });

    it('drives the same throws from the sheet layout', () => {
      fixture.componentRef.setInput('sheet', true);
      fixture.detectChanges();

      const emitted: ThrowConfirmedEvent[] = [];
      component.throwConfirmed.subscribe((event) => emitted.push(event));

      pinButton(1).click();
      pinButton(3).click();
      fixture.detectChanges();
      component.confirmThrow();

      expect(emitted).toEqual([{ pinsKnockedDown: [1, 3] }]);
    });
  });
});

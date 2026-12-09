import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular';
import { vi } from 'vitest';

import { AddGamePage } from 'src/app/pages/add-game/add-game.page';

import { ScoreSheetService } from './score-sheet.service';

describe('ScoreSheetService', () => {
  const present = vi.fn().mockResolvedValue(undefined);
  const modalCtrl = { create: vi.fn().mockResolvedValue({ present }), getTop: vi.fn().mockResolvedValue(undefined) };
  let service: ScoreSheetService;

  beforeEach(() => {
    modalCtrl.create.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: ModalController, useValue: modalCtrl }] });
    service = TestBed.inject(ScoreSheetService);
  });

  it('opens New Game as a modal with how to start', async () => {
    await service.open({ mode: '3-Series' });

    expect(modalCtrl.create).toHaveBeenCalledWith({
      component: AddGamePage,
      componentProps: { isModal: true, start: { mode: '3-Series' } },
      cssClass: 'score-sheet-modal',
    });
    expect(present).toHaveBeenCalled();
  });

  it('does not stack a second sheet on a double tap', async () => {
    await Promise.all([service.open(), service.open()]);

    expect(modalCtrl.create).toHaveBeenCalledTimes(1);
  });
});

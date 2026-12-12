import { inject, Injectable } from '@angular/core';
import { ModalController } from '@ionic/angular';

/** How Home starts the score sheet: in a mode, with a league night's league and pattern, or resuming the draft. */
export interface ScoreSheetStart {
  league?: string;
  mode?: string;
  patterns?: string[];
  resume?: boolean;
}

/**
 * Opens the New Game page as a full-screen modal over the tabs, from the tab bar's + and from Home.
 * The page loads lazily, the same as its route.
 */
@Injectable({ providedIn: 'root' })
export class ScoreSheetService {
  readonly #modalCtrl = inject(ModalController);
  #opening = false;

  async open(start: ScoreSheetStart = {}): Promise<void> {
    // A double tap on + would stack two sheets.
    if (this.#opening) return;
    this.#opening = true;
    try {
      if ((await this.#modalCtrl.getTop())?.classList.contains('score-sheet-modal')) return;
      const { AddGamePage } = await import('src/app/pages/add-game/add-game.page');
      const modal = await this.#modalCtrl.create({
        component: AddGamePage,
        componentProps: { isModal: true, start },
        cssClass: 'score-sheet-modal',
      });
      await modal.present();
    } finally {
      this.#opening = false;
    }
  }
}

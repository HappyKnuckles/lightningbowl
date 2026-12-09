import { Component } from '@angular/core';
import { IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, homeOutline, receipt, statsChartOutline, trophyOutline } from 'ionicons/icons';

import { ScoreSheetService } from 'src/app/core/services/score-sheet/score-sheet.service';

/**
 * Home, Stats, History and Leagues as tabs, with the + in the middle opening the score sheet.
 * Everything else (equipment, lanes, data, settings) lives in the side menu.
 */
@Component({
  selector: 'app-tabs',
  templateUrl: 'tabs.page.html',
  styleUrls: ['tabs.page.scss'],
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel],
})
export class TabsPage {
  constructor(private scoreSheet: ScoreSheetService) {
    addIcons({ add, homeOutline, statsChartOutline, receipt, trophyOutline });
  }

  openScoreSheet(): void {
    void this.scoreSheet.open();
  }
}

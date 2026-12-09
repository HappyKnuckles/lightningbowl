import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import {
  ActionSheetController,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonMenuButton,
  IonNote,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { caretDown, caretUp, chevronForward, play } from 'ionicons/icons';

import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { ScoreSheetService } from 'src/app/core/services/score-sheet/score-sheet.service';
import { GamesStore } from 'src/app/core/stores/games.store';
import {
  draftTimeLabel,
  lastLeagueNight,
  recentForm,
  recentSessions,
  sparklinePoints,
  summarizeDraft,
} from 'src/app/core/utils/session-utils/session.utils';

/** Games the "Your form" card averages. */
const FORM_GAMES = 10;
/** Sessions the "Recent" list shows. */
const RECENT_SESSIONS = 3;
/** Size of the form card's trend line, in SVG units. */
const SPARKLINE = { width: 150, height: 48 };

/**
 * The start page: picks up an unfinished game, starts a new one, and shows how the last games went.
 * Scores go in on New Game, which this page and the tab bar's + open as a modal.
 */
@Component({
  selector: 'app-home',
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  imports: [
    DatePipe,
    DecimalPipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
    IonNote,
  ],
})
export class HomePage {
  readonly #draftService = inject(GameDraftService);
  readonly #gamesStore = inject(GamesStore);
  readonly #gameStatsService = inject(GameStatsService);
  readonly #navCtrl = inject(NavController);
  readonly #scoreSheet = inject(ScoreSheetService);
  readonly #actionSheetCtrl = inject(ActionSheetController);

  readonly draft = computed(() => {
    const draft = this.#draftService.draft();
    return draft ? summarizeDraft(draft) : undefined;
  });

  /** When the draft was last touched: "today, 19:42", or the date for an older one. */
  readonly draftTime = computed(() => {
    const draft = this.#draftService.draft();
    return draft ? draftTimeLabel(draft.timestamp) : '';
  });

  readonly overallStats = computed(() => this.#gameStatsService.overallStats());
  readonly hasGames = computed(() => this.#gamesStore.games().length > 0);
  readonly form = computed(() => recentForm(this.#gamesStore.games(), FORM_GAMES, this.overallStats().averageScore));
  readonly formLine = computed(() => sparklinePoints(this.form()?.scores ?? [], SPARKLINE.width, SPARKLINE.height));
  readonly leagueNight = computed(() => lastLeagueNight(this.#gamesStore.games()));
  readonly leagueNightDetail = computed(() => {
    const night = this.leagueNight();
    if (!night) return '';
    return [night.league, ...night.patterns, `${night.gameCount} ${night.gameCount === 1 ? 'game' : 'games'}`].join(' · ');
  });
  readonly sessions = computed(() => recentSessions(this.#gamesStore.games(), RECENT_SESSIONS));

  /** The usual starts; the longer series sit behind the "…" chip. */
  readonly startModes = [
    { mode: 'Single', label: 'Single' },
    { mode: '3-Series', label: '3-Series' },
    { mode: '4-Series', label: '4-Series' },
  ];
  readonly sparkline = SPARKLINE;

  constructor() {
    addIcons({ caretDown, caretUp, chevronForward, play });
  }

  continueDraft(): void {
    void this.#scoreSheet.open({ resume: true });
  }

  start(mode: string): void {
    void this.#scoreSheet.open({ mode });
  }

  async presentMoreModes(): Promise<void> {
    const sheet = await this.#actionSheetCtrl.create({
      header: 'Start a longer series',
      buttons: [
        { text: '5-Series', handler: () => this.start('5-Series') },
        { text: '6-Series', handler: () => this.start('6-Series') },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  /** Same league, pattern and number of games as the last league night. */
  startLeagueNight(): void {
    const night = this.leagueNight();
    if (!night) return;
    const mode = night.gameCount > 1 ? `${Math.min(night.gameCount, 6)}-Series` : 'Single';
    void this.#scoreSheet.open({ mode, league: night.league, patterns: night.patterns });
  }

  openHistory(): void {
    this.#navCtrl.navigateRoot('/tabs/history');
  }
}

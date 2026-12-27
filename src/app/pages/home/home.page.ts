import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import {
  ActionSheetController,
  AlertController,
  IonButton,
  IonButtons,
  IonCard,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonMenuButton,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bowlingBallOutline,
  caretDown,
  caretUp,
  checkmark,
  checkmarkCircle,
  chevronForwardOutline,
  cloudDoneOutline,
  cloudOfflineOutline,
  cloudUploadOutline,
  ellipseOutline,
  locationOutline,
  play,
  ribbonOutline,
  star,
  trophyOutline,
} from 'ionicons/icons';

import { Game } from 'src/app/core/models/game.model';
import { BALL_STAT_MIN_SAMPLES } from 'src/app/core/models/stats.model';
import { CloudSyncService } from 'src/app/core/services/cloud-sync/cloud-sync.service';
import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { HiddenLeagueSelectionService } from 'src/app/core/services/hidden-league/hidden-league.service';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { ScoreSheetService } from 'src/app/core/services/score-sheet/score-sheet.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import {
  draftTimeLabel,
  lastSession,
  leagueSummaries,
  leaveName,
  leaveTrend,
  Milestone,
  patternAverage,
  recentForm,
  recentMilestones,
  recentSessions,
  sessionBaseline,
  sparklinePoints,
  summarizeDraft,
  timeAgoLabel,
} from 'src/app/core/utils/session-utils/session.utils';
import { PinDeckComponent } from 'src/app/shared/components/pin-deck/pin-deck.component';

/** Games the "Your form" card averages. */
const FORM_GAMES = 10;
/** Sessions Home lists: the last one as a recap, the ones before it as rows. */
const RECENT_SESSIONS = 3;
/** Size of the form card's trend line, in SVG units. */
const SPARKLINE = { width: 150, height: 48 };
/** Leagues the Start section offers: the newest few bowled within LEAGUE_DAYS. */
const LEAGUE_ROWS = 3;
const LEAGUE_DAYS = 60;
/** How far back "Recently" looks for records and milestones. */
const MILESTONE_DAYS = 30;
const MILESTONES = 3;
/** Newest pin-mode games the spare to work on is picked from; the games before them are what it is compared with. */
const LEAVE_GAMES = 20;
/** Games on a pattern before its average is worth a mention. */
const PATTERN_MIN_GAMES = 3;
/** The setup checklist steps aside once every step is done or the bowler has this many games. */
const SETUP_GAMES = 10;
/** A change against the usual, ready to show: its size and which way it went. Hidden when it rounds to zero. */
function delta(difference: number, digits: number): { diffText?: string; up: boolean } {
  const text = Math.abs(difference).toFixed(digits);
  return { diffText: Number(text) === 0 ? undefined : text, up: difference > 0 };
}

const average = (games: Game[]): number => games.reduce((sum, game) => sum + game.totalScore, 0) / games.length;

const MILESTONE_ICONS: Record<Milestone['kind'], string> = {
  'high-game': 'trophy-outline',
  'high-series': 'trophy-outline',
  perfect: 'star',
  clean: 'checkmark-circle',
  games: 'ribbon-outline',
};

/**
 * The start page: picks up an unfinished game, starts a new one, and gives a short look at what changed lately,
 * each part leading on to the page with the full picture (History, Stats, Leagues).
 * It shows recent games against the bowler's usual rather than repeating the Stats page's all-time numbers.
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
    IonListHeader,
    IonItem,
    IonCard,
    IonLabel,
    PinDeckComponent,
  ],
})
export class HomePage {
  readonly #draftService = inject(GameDraftService);
  readonly #gamesStore = inject(GamesStore);
  readonly #gameStatsService = inject(GameStatsService);
  readonly #navCtrl = inject(NavController);
  readonly #scoreSheet = inject(ScoreSheetService);
  readonly #actionSheetCtrl = inject(ActionSheetController);
  readonly #alertCtrl = inject(AlertController);
  readonly #settingsStore = inject(SettingsStore);
  readonly #leaguesStore = inject(LeaguesStore);
  readonly #ballsStore = inject(BallsStore);
  readonly #hiddenLeagues = inject(HiddenLeagueSelectionService);
  readonly #cloudSync = inject(CloudSyncService);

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

  /** Backup state for a bowler with cloud sync set up, shown under the title. */
  readonly syncLine = computed(() => {
    if (!this.#cloudSync.isConfigured()) return undefined;
    const status = this.#cloudSync.syncStatus();
    if (status.syncInProgress) return { icon: 'cloud-upload-outline', text: 'Backing up…', failed: false };
    if (status.error) return { icon: 'cloud-offline-outline', text: 'Backup failed', failed: true };
    const last = this.#cloudSync.settings().lastSyncDate;
    return last ? { icon: 'cloud-done-outline', text: `Backed up ${timeAgoLabel(last)}`, failed: false } : undefined;
  });

  /** A row per league: its average and last night, with a start for the same kind of night. */
  readonly leagues = computed(() => {
    // Leagues switched off on the Leagues page stay off here; the service only fills in once that page opened.
    const saved: Record<string, boolean> = JSON.parse(localStorage.getItem('leagueSelection') ?? '{}');
    const visibility = { ...saved, ...this.#hiddenLeagues.selectionState() };
    const since = Date.now() - LEAGUE_DAYS * 86_400_000;
    return leagueSummaries(
      this.#gamesStore.games().filter((game) => !game.league || visibility[game.league] !== false),
      LEAGUE_ROWS,
      since,
    ).map((league) => ({
      ...league,
      detail: [`avg ${league.average.toFixed(1)}`, `last ${league.lastTotal}`, ...league.patterns].join(' · '),
      startLabel: league.lastGameCount === 1 ? '1 game' : `${Math.min(league.lastGameCount, 6)} games`,
    }));
  });

  readonly goal = computed(() => {
    const goal = this.#settingsStore.averageGoal();
    const form = this.form();
    if (!goal || !form) return undefined;
    const toGo = goal - form.average;
    return { goal, toGo, reached: toGo <= 0, progress: Math.min(100, Math.max(0, (form.average / goal) * 100)) };
  });

  /** The spare missed most in the newest pin-mode games, and how it went before them. */
  readonly spare = computed(() => {
    const pinGames = this.#gamesStore
      .games()
      .filter((game) => game.isPinMode)
      .sort((a, b) => b.date - a.date);
    const recent = pinGames.slice(0, LEAVE_GAMES);
    const trend = leaveTrend(
      this.#gameStatsService.calculateAllLeaves(recent),
      this.#gameStatsService.calculateAllLeaves(pinGames.slice(LEAVE_GAMES)),
      BALL_STAT_MIN_SAMPLES.leave,
    );
    if (!trend) return undefined;
    const { leave, before } = trend;
    return {
      pins: leave.pins,
      name: leaveName(leave.pins),
      percentage: leave.pickupPercentage,
      pickups: leave.pickups,
      occurrences: leave.occurrences,
      games: recent.length,
      before: before === undefined ? undefined : { percentage: before, ...delta(leave.pickupPercentage - before, 0) },
    };
  });

  readonly milestones = computed(() =>
    recentMilestones(this.#gamesStore.games(), Date.now() - MILESTONE_DAYS * 86_400_000, MILESTONES).map((milestone) => ({
      ...milestone,
      icon: MILESTONE_ICONS[milestone.kind],
    })),
  );

  /** First steps for a new bowler; gone once all are done or they have bowled a while. */
  readonly setup = computed(() => {
    if (this.#gamesStore.games().length >= SETUP_GAMES) return undefined;
    const steps = [
      { id: 'game', title: 'Log your first game', detail: 'Tap the pins you knock down', done: this.hasGames() },
      { id: 'arsenal', title: 'Add your arsenal', detail: 'See which ball strikes best', done: this.#ballsStore.arsenal().length > 0 },
      { id: 'league', title: 'Join a league', detail: 'Track league averages and series', done: this.#leaguesStore.leagues().length > 0 },
    ];
    const done = steps.filter((step) => step.done).length;
    return done === steps.length ? undefined : { steps, done, total: steps.length };
  });

  /** The last session against the bowler's usual: the league's other games on a league night, everything else for practice. */
  readonly recap = computed(() => {
    const games = this.#gamesStore.games();
    const session = lastSession(games);
    if (!session) return undefined;

    const scores = session.games.map((game) => game.totalScore);
    const best = Math.max(...scores);
    const sessionAverage = average(session.games);
    const stats = this.#gameStatsService.calculateBowlingStats(session.games);
    const baselineGames = sessionBaseline(games, session);
    const baseline = baselineGames.length > 0 ? this.#gameStatsService.calculateBowlingStats(baselineGames) : undefined;
    const usualAverage = baselineGames.length > 0 ? average(baselineGames) : undefined;

    return {
      title: session.title,
      date: session.date,
      gameCount: session.games.length,
      total: scores.reduce((sum, score) => sum + score, 0),
      games: session.games.map((game) => ({ id: game.gameId, score: game.totalScore, best: scores.length > 1 && game.totalScore === best })),
      usual:
        usualAverage === undefined ? undefined : `Compared with your ${session.league ? 'league' : 'overall'} average of ${usualAverage.toFixed(1)}`,
      numbers: [
        { label: 'Average', value: sessionAverage.toFixed(1), ...delta(usualAverage === undefined ? 0 : sessionAverage - usualAverage, 1) },
        {
          label: 'Strikes',
          value: `${stats.strikePercentage.toFixed(0)}%`,
          ...delta(baseline ? stats.strikePercentage - baseline.strikePercentage : 0, 0),
        },
        {
          label: 'Spares',
          value: `${stats.sparePercentage.toFixed(0)}%`,
          ...delta(baseline ? stats.sparePercentage - baseline.sparePercentage : 0, 0),
        },
      ],
      balls: [...new Set(session.games.flatMap((game) => (game.balls ?? []).map((ball) => ball.name)))],
      patterns: [...new Set(session.games.flatMap((game) => game.patterns ?? []))].map((pattern) => {
        const patternAvg = patternAverage(games, pattern, PATTERN_MIN_GAMES);
        return patternAvg === undefined ? pattern : `${pattern} · you average ${patternAvg.toFixed(0)} here`;
      }),
    };
  });

  /** The sessions before the last one. */
  readonly earlierSessions = computed(() =>
    recentSessions(this.#gamesStore.games(), RECENT_SESSIONS)
      .slice(1)
      .map((session) => ({ ...session, average: session.total / session.gameCount })),
  );

  /** Strikes and spares of the form games against everything, and their best game. */
  readonly formNumbers = computed(() => {
    const recent = [...this.#gamesStore.games()].sort((a, b) => b.date - a.date).slice(0, FORM_GAMES);
    if (recent.length === 0) return [];
    const stats = this.#gameStatsService.calculateBowlingStats(recent);
    const overall = this.overallStats();
    return [
      { label: 'Strikes', value: `${stats.strikePercentage.toFixed(0)}%`, ...delta(stats.strikePercentage - overall.strikePercentage, 0) },
      { label: 'Spares', value: `${stats.sparePercentage.toFixed(0)}%`, ...delta(stats.sparePercentage - overall.sparePercentage, 0) },
      { label: 'Best', value: String(Math.max(...recent.map((game) => game.totalScore))), ...delta(0, 0) },
    ];
  });

  /** The usual starts; the longer series sit behind the "…" chip. */
  readonly startModes = [
    { mode: 'Single', label: 'Single' },
    { mode: '3-Series', label: '3-Series' },
    { mode: '4-Series', label: '4-Series' },
  ];
  readonly sparkline = SPARKLINE;

  constructor() {
    addIcons({
      bowlingBallOutline,
      caretDown,
      caretUp,
      checkmark,
      checkmarkCircle,
      chevronForwardOutline,
      cloudDoneOutline,
      cloudOfflineOutline,
      cloudUploadOutline,
      ellipseOutline,
      locationOutline,
      play,
      ribbonOutline,
      star,
      trophyOutline,
    });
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

  /** A night in `league` like its last one: same patterns, same number of games. */
  startLeague(league: string): void {
    const summary = this.leagues().find((row) => row.league === league);
    if (!summary) return;
    const mode = summary.lastGameCount > 1 ? `${Math.min(summary.lastGameCount, 6)}-Series` : 'Single';
    void this.#scoreSheet.open({ mode, league: summary.league, patterns: summary.patterns });
  }

  async editGoal(): Promise<void> {
    const alert = await this.#alertCtrl.create({
      header: 'Average goal',
      inputs: [{ name: 'goal', type: 'number', min: 1, max: 300, placeholder: 'e.g. 190', value: this.#settingsStore.averageGoal() }],
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        ...(this.#settingsStore.averageGoal()
          ? [{ text: 'Remove', role: 'destructive', handler: () => this.#settingsStore.saveAverageGoal(undefined) }]
          : []),
        { text: 'Save', handler: (data: { goal: string }) => this.#settingsStore.saveAverageGoal(Math.round(Number(data.goal)) || undefined) },
      ],
    });
    await alert.present();
  }

  openSetupStep(id: string): void {
    if (id === 'game') this.start('Single');
    else if (id === 'league') this.openLeagues();
    else this.openArsenal();
  }

  openHistory(): void {
    this.#navCtrl.navigateRoot('/tabs/history');
  }

  openLeagues(): void {
    this.#navCtrl.navigateRoot('/tabs/league');
  }

  /** A tab of the Stats page: Overall for the form, Pins for the spare. */
  openStats(segment: 'Overall' | 'Pins'): void {
    this.#navCtrl.navigateRoot('/tabs/stats', { queryParams: { segment } });
  }

  openArsenal(): void {
    this.#navCtrl.navigateForward('/tabs/arsenal');
  }

  openMap(): void {
    this.#navCtrl.navigateForward('/tabs/map');
  }
}

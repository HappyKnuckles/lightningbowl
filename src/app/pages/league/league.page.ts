import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, CUSTOM_ELEMENTS_SCHEMA, effect, ElementRef, Signal, signal, ViewChild } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ImpactStyle } from '@capacitor/haptics';
import { RefresherCustomEvent, SegmentCustomEvent } from '@ionic/angular/lazy';
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardTitle,
  IonCheckbox,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonMenuButton,
  IonModal,
  IonRefresher,
  IonSegment,
  IonSegmentButton,
  IonSegmentContent,
  IonSegmentView,
  IonText,
  IonTitle,
  IonToolbar,
  ActionSheetController,
  ModalController,
} from '@ionic/angular';
import Chart from 'chart.js/auto';
import { addIcons } from 'ionicons';
import {
  addOutline,
  cameraOutline,
  checkmarkOutline,
  chevronBack,
  chevronDownOutline,
  chevronForward,
  createOutline,
  documentTextOutline,
  ellipsisHorizontal,
  gitMergeOutline,
  informationCircleOutline,
  shareOutline,
  trashOutline,
  trophyOutline,
} from 'ionicons/icons';
import { LEAGUE_STAT_DEFINITIONS, PIN_STAT_DEFINITIONS } from 'src/app/core/configs/stat-definitions/stat-definitions';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { LongPressDirective } from 'src/app/core/directives/long-press/long-press.directive';
import { Game } from 'src/app/core/models/game.model';
import { League, SeasonRange } from 'src/app/core/models/league.model';
import { LeagueLeaveStats, Stats } from 'src/app/core/models/stats.model';
import { ChartGenerationService } from 'src/app/core/services/chart/chart-generation.service';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { HiddenLeagueSelectionService } from 'src/app/core/services/hidden-league/hidden-league.service';
import { LeagueDialogService } from 'src/app/core/services/league-dialog/league-dialog.service';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { CurrentHandicap, currentHandicap } from 'src/app/core/utils/league-utils/handicap.utils';
import { currentSeason, isInRange, latestSeason, seasonRanges } from 'src/app/core/utils/league-utils/league.utils';
import { sortGameHistoryByDate, sortGamesByLeagues } from 'src/app/core/utils/sort-utils/sort.utils';
import { buildHighlights } from 'src/app/core/utils/stat-utils/stat.utils';
import { GameListComponent } from 'src/app/shared/components/game-list/game-list.component';
import { LeagueFormComponent } from 'src/app/shared/components/league-form/league-form.component';
import { StatDisplayComponent } from 'src/app/shared/components/stat-display/stat-display.component';
import { StatHighlightItemComponent } from 'src/app/shared/components/stat-highlight-item/stat-highlight-item.component';
import { StatPinLeaveComponent } from 'src/app/shared/components/stat-pin-leave/stat-pin-leave.component';
import { StatSpareComponent } from 'src/app/shared/components/stat-spare/stat-spare.component';
import { environment } from 'src/environments/environment';

import { BowlingRefresherComponent } from '../../shared/components/bowling-refresher/bowling-refresher.component';

const PRACTICE = 'Practice';
const ALL_SEASONS = 'all';

const VIEW_STORAGE_KEY = 'leagueView';
type LeagueView = 'all' | 'league' | 'tournament';
const VIEW_TITLES: Record<LeagueView, string> = { all: 'All Events', league: 'Leagues', tournament: 'Tournaments' };

/** What a league's row in the list shows. */
interface LeagueSummary {
  isTournament: boolean;
  finished: boolean;
  sanctioned: boolean;
  /** Carried over from before leagues had a type, seasons and handicap; not set up since. */
  needsReview: boolean;
  note?: string;
  /** The running season or the last one that ended, when the league has seasons; the numbers are that season's, otherwise all games'. */
  season?: string;
  seasonEnded: boolean;
  games: number;
  /** Undefined without games. */
  average?: number;
  high?: number;
  /** Undefined for scratch and finished events. */
  handicap?: CurrentHandicap;
}

function readStoredView(): LeagueView {
  try {
    const stored = localStorage.getItem(VIEW_STORAGE_KEY);
    return stored === 'league' || stored === 'tournament' ? stored : 'all';
  } catch {
    return 'all';
  }
}

@Component({
  selector: 'app-league',
  templateUrl: './league.page.html',
  styleUrls: ['./league.page.scss'],
  imports: [
    IonRefresher,
    IonModal,
    IonText,
    IonItemOptions,
    IonItemOption,
    IonItemSliding,
    IonLabel,
    IonItem,
    IonIcon,
    IonButtons,
    IonButton,
    IonChip,
    IonContent,
    IonHeader,
    IonTitle,
    IonMenuButton,
    IonToolbar,
    IonCheckbox,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    FormsModule,
    GameListComponent,
    ReactiveFormsModule,
    DecimalPipe,
    NgTemplateOutlet,
    StatDisplayComponent,
    IonSegmentButton,
    IonSegment,
    IonSegmentView,
    IonSegmentContent,
    LongPressDirective,
    StatHighlightItemComponent,
    StatSpareComponent,
    StatPinLeaveComponent,
    BowlingRefresherComponent,
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class LeaguePage {
  @ViewChild('modalContent') content!: IonContent;
  @ViewChild('scoreChart', { static: false }) scoreChart?: ElementRef;
  @ViewChild('pinChart', { static: false }) pinChart?: ElementRef;
  gamesByLeague: Signal<Record<string, Game[]>> = computed(() => {
    const games = this.gamesStore.games();
    return sortGamesByLeagues(games, true);
  });
  /** Leagues with games (most played first), then saved leagues without games yet; finished ones last. */
  leagueKeys: Signal<string[]> = computed(() => {
    const withGames = Object.keys(this.gamesByLeague());
    const withoutGames = this.leaguesStore.leagues().filter((league) => !withGames.includes(league));
    const all = [...withGames, ...withoutGames];
    const isFinished = (name: string) => !!this.leaguesStore.getLeague(name)?.finished;
    return [...all.filter((name) => !isFinished(name)), ...all.filter(isFinished)];
  });
  /** Which events the list shows; practice only shows with all of them. */
  readonly view = signal<LeagueView>(readStoredView());
  readonly viewTitle = computed(() => VIEW_TITLES[this.view()]);
  readonly shownLeagueKeys = computed(() => {
    const view = this.view();
    if (view === 'all') return this.leagueKeys();
    return this.leagueKeys().filter((name) => name !== PRACTICE && (this.leaguesStore.getLeague(name)?.type ?? 'league') === view);
  });

  overallStats: Signal<Stats> = computed(() => {
    const games = this.gamesStore.games();
    return this.statService.calculateBowlingStats(games);
  });

  readonly leagueSummaries = computed(() => {
    const summaries: Record<string, LeagueSummary> = {};
    for (const name of this.leagueKeys()) {
      const league = this.leaguesStore.getLeague(name);
      const season = latestSeason(league);
      const range = seasonRanges(league).find((candidate) => candidate.season.id === season?.id) ?? {};
      const leagueGames = this.gamesByLeague()[name] ?? [];
      const scores = leagueGames.filter((game) => isInRange(game.date, range)).map((game) => game.totalScore);
      summaries[name] = {
        isTournament: league?.type === 'tournament',
        finished: !!league?.finished,
        sanctioned: !!league?.sanctioned,
        needsReview: !!league?.needsReview,
        note: league?.note,
        season: season?.name,
        seasonEnded: !!season && !currentSeason(league),
        games: scores.length,
        ...(scores.length > 0 && { average: scores.reduce((sum, score) => sum + score, 0) / scores.length, high: Math.max(...scores) }),
        handicap: league?.finished ? undefined : currentHandicap(league, leagueGames),
      };
    }
    return summaries;
  });

  /** Names of the leagues carried over from the old league design that still need setting up. */
  readonly leaguesNeedingReview = computed(() => this.leaguesStore.leaguesNeedingReview().map((league) => league.name));

  // ---- the opened league: all its games, or those of one season ----

  selectedLeague = signal<string | null>(null);
  readonly detailLeague = computed<League | undefined>(() => this.leaguesStore.getLeague(this.selectedLeague() ?? undefined));

  readonly detailAllGames = computed(() => {
    const league = this.selectedLeague();
    return league ? (this.gamesByLeague()[league] ?? []) : [];
  });

  /** Seasons of the opened league, newest first, with their games. */
  readonly seasonOptions = computed(() => {
    const games = this.detailAllGames();
    return seasonRanges(this.detailLeague())
      .map((range) => ({ range, games: games.filter((game) => isInRange(game.date, range)) }))
      .reverse();
  });

  /** Season id, or 'all'. */
  selectedSeason = signal<string>(ALL_SEASONS);

  readonly #selectedRange = computed<SeasonRange | undefined>(
    () => this.seasonOptions().find((option) => option.range.season.id === this.selectedSeason())?.range,
  );
  readonly detailGames = computed(() => {
    const range = this.#selectedRange();
    return range ? this.seasonOptions().find((option) => option.range === range)!.games : this.detailAllGames();
  });
  readonly #previousSeason = computed(() => {
    const options = this.seasonOptions();
    const index = options.findIndex((option) => option.range.season.id === this.selectedSeason());
    return index === -1 ? undefined : options.slice(index + 1).find((option) => option.games.length > 0);
  });
  /** A season is compared with the season before it (named in the title); everything else with all your games. */
  readonly detailTitle = computed(() => {
    const range = this.#selectedRange();
    if (!range) return 'Overall Stats';
    const previous = this.#previousSeason();
    return previous ? `Season ${range.season.name} vs ${previous.range.season.name}` : `Season ${range.season.name}`;
  });
  /** The opened league's handicap now, next to all its games or the running season's. */
  readonly detailHandicap = computed(() => {
    const current = this.leagueSummaries()[this.selectedLeague() ?? '']?.handicap;
    if (current?.average === undefined) return undefined;
    const running = currentSeason(this.detailLeague())?.id;
    if (this.selectedSeason() !== ALL_SEASONS && this.selectedSeason() !== running) return undefined;
    const { basis, percentage, max } = current.rule;
    const formula = `${percentage}% of (${basis} − ${Math.floor(current.average)})${max === undefined ? '' : `, max ${max}`}`;
    return { value: current.handicap, formula };
  });
  readonly detailStats = computed(() => this.statService.calculateBowlingStats(this.detailGames()));
  readonly compareStats = computed(() => {
    const previous = this.#previousSeason();
    return previous ? this.statService.calculateBowlingStats(previous.games) : this.overallStats();
  });
  readonly #detailGamesAscending = computed(() => sortGameHistoryByDate([...this.detailGames()], true));
  readonly detailHighlights = computed(() => {
    const games = this.detailGames();
    return buildHighlights({
      mostPlayedBall: this.statService.calculateMostPlayedBallStats(games),
      bestBall: this.statService.calculateBestBallStats(games),
      allBalls: this.statService.calculateAllBallStats(games),
      mostPlayedPattern: this.statService.calculateMostPlayedPatternStats(games),
      bestPattern: this.statService.calculateBestPatternStats(games),
      allPatterns: this.statService.calculateAllPatternStats(games),
    });
  });
  readonly detailLeaves = computed<LeagueLeaveStats>(() => {
    const all = this.statService.calculateAllLeaves(this.detailGames());
    return {
      all,
      common: this.statService.calculateMostCommonLeaves(all),
      best: this.statService.calculateBestSpares(all),
      worst: this.statService.calculateWorstSpares(all),
    };
  });
  /** Whether every event of the current view is hidden. */
  readonly noLeaguesShown = computed(() => {
    const selection = this.hiddenLeagueSelectionService.selectionState();
    return !this.shownLeagueKeys().some((name) => selection[name]);
  });
  isVisibilityEdit = signal(false);
  isRefreshing = signal(false);
  imagesUrl = environment.imagesUrl;
  selectedSegment = 'Overall';
  segments: string[] = ['Overall', 'Spares', 'Pins', 'Games'];
  readonly practice = PRACTICE;
  readonly allSeasons = ALL_SEASONS;
  statDefinitions = LEAGUE_STAT_DEFINITIONS;
  PIN_STAT_DEFINITIONS = PIN_STAT_DEFINITIONS;
  readonly leagueSelectionState = this.hiddenLeagueSelectionService.selectionState;

  chartViewMode: 'week' | 'game' | 'session' | 'monthly' | 'yearly' = 'session';

  private scoreChartInstance?: Chart;
  private pinChartInstance?: Chart;
  private previousLeagueSelectionState: Record<string, boolean> = {};

  constructor(
    public gamesStore: GamesStore,
    public ballsStore: BallsStore,
    public leaguesStore: LeaguesStore,
    private hapticService: HapticService,
    private statService: GameStatsService,
    public loadingService: LoadingService,
    private modalController: ModalController,
    private actionSheetController: ActionSheetController,
    private toastService: ToastService,
    private chartService: ChartGenerationService,
    private hiddenLeagueSelectionService: HiddenLeagueSelectionService,
    private leagueDialogService: LeagueDialogService,
  ) {
    addIcons({
      addOutline,
      checkmarkOutline,
      trashOutline,
      createOutline,
      chevronBack,
      chevronDownOutline,
      chevronForward,
      cameraOutline,
      shareOutline,
      documentTextOutline,
      ellipsisHorizontal,
      gitMergeOutline,
      informationCircleOutline,
      trophyOutline,
    });
    effect(() => {
      this.hiddenLeagueSelectionService.setAvailableLeagues(this.leagueKeys());
    });
  }

  /** Opens a league on its running season (or the last one that ended), or on all games when that season has none yet. */
  openLeague(name: string): void {
    const league = this.leaguesStore.getLeague(name);
    const season = latestSeason(league);
    const games = this.gamesByLeague()[name] ?? [];
    const range = seasonRanges(league).find((candidate) => candidate.season.id === season?.id);
    const hasGames = range && games.some((game) => isInRange(game.date, range));
    this.selectedSeason.set(season && hasGames ? season.id : ALL_SEASONS);
    this.selectedLeague.set(name);
  }

  selectSeason(seasonId: string): void {
    if (seasonId === this.selectedSeason()) return;
    this.selectedSeason.set(seasonId);
    // the charts are drawn imperatively from the season's games
    setTimeout(() => this.generateCharts(true));
  }

  closeLeague(): void {
    this.destroyCharts();
    this.selectedSegment = 'Overall';
    this.selectedLeague.set(null);
  }

  updateLeagueSelection(league: string, checked: boolean) {
    this.hiddenLeagueSelectionService.updateSelection(league, checked);
  }

  cancelEdit() {
    this.hiddenLeagueSelectionService.selectionStateValue = this.previousLeagueSelectionState;
    this.editVisibility();
  }

  editVisibility() {
    const newState = !this.isVisibilityEdit();
    this.isVisibilityEdit.set(newState);

    if (newState) {
      this.previousLeagueSelectionState = { ...this.hiddenLeagueSelectionService.selectionState() };
      this.toastService.showToast(TOAST_MESSAGES.leagueEditMode, 'eye-outline');
    } else {
      const current = this.hiddenLeagueSelectionService.selectionState();
      const previous = this.previousLeagueSelectionState;

      const nowHiding: string[] = [];
      const nowShowing: string[] = [];

      for (const league of Object.keys(current)) {
        if (previous[league] && !current[league]) {
          nowHiding.push(league);
        } else if (!previous[league] && current[league]) {
          nowShowing.push(league);
        }
      }

      const parts: string[] = [];

      if (nowHiding.length) {
        parts.push(`Now Hiding: ${nowHiding.slice(0, 3).join(', ')}${nowHiding.length > 3 ? '...' : ''}`);
      }
      if (nowShowing.length) {
        parts.push(`Now Showing: ${nowShowing.slice(0, 3).join(', ')}${nowShowing.length > 3 ? '...' : ''}`);
      }

      const message = parts.length > 0 ? parts.join('<br>') : 'No changes made.';
      this.toastService.showToast(message, 'checkmark-outline');
    }
  }

  async handleRefresh(event: RefresherCustomEvent): Promise<void> {
    this.isRefreshing.set(true);
    try {
      this.hapticService.vibrate(ImpactStyle.Medium);
      await this.gamesStore.loadGameHistory();
    } catch (error) {
      console.error(error);
      this.toastService.showToast(TOAST_MESSAGES.gameLoadError, 'bug', true);
    } finally {
      event.target.complete();
    }
  }

  destroyCharts(): void {
    this.pinChartInstance?.destroy();
    this.scoreChartInstance?.destroy();
    this.pinChartInstance = undefined;
    this.scoreChartInstance = undefined;
  }

  onSegmentChanged(event: SegmentCustomEvent): void {
    this.selectedSegment = event.detail.value?.toString() || 'Overall';
    this.generateCharts();
    setTimeout(() => {
      this.content.scrollToTop(300);
    }, 300);
  }

  generateCharts(isReload?: boolean): void {
    if (this.gamesStore.games().length > 0) {
      if (this.selectedSegment === 'Overall') {
        this.generateScoreChart(isReload);
      } else if (this.selectedSegment === 'Spares') {
        this.generatePinChart(isReload);
      }
    }
  }

  async chooseView(): Promise<void> {
    const sheet = await this.actionSheetController.create({
      header: 'Show',
      buttons: [
        ...(Object.keys(VIEW_TITLES) as LeagueView[]).map((view) => ({
          text: VIEW_TITLES[view],
          role: view === this.view() ? 'selected' : undefined,
          handler: () => {
            this.view.set(view);
            try {
              localStorage.setItem(VIEW_STORAGE_KEY, view);
            } catch {
              // the view is only a convenience
            }
          },
        })),
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
  }

  /** New league or tournament. */
  async addLeague(): Promise<void> {
    await this.openLeagueForm();
  }

  /**
   * Edits a league; opening it as a league that isn't saved yet (only known from its games) saves it.
   * Returns how the form was closed.
   */
  async editLeague(name: string, newSeason = false): Promise<string | undefined> {
    const league = this.leaguesStore.getLeague(name) ?? (await this.leaguesStore.addLeague(name));
    return this.openLeagueForm(league, newSeason);
  }

  /** Edit, merge or delete the opened league. */
  async openActions(): Promise<void> {
    const name = this.selectedLeague();
    if (!name) return;
    const league = this.detailLeague();
    const canMerge = league?.type === 'league' && this.leagueDialogService.mergeTargets(name).length > 0;
    const sheet = await this.actionSheetController.create({
      buttons: [
        { text: 'Edit event', icon: 'create-outline', role: 'edit' },
        ...(canMerge ? [{ text: 'Merge into another league', icon: 'git-merge-outline', role: 'merge' }] : []),
        { text: 'Delete event', icon: 'trash-outline', role: 'destructive' },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await sheet.present();
    const { role } = await sheet.onDidDismiss();
    if (role === 'edit') {
      await this.editLeague(name);
    } else if (role === 'merge' && league) {
      const merged = await this.leagueDialogService.mergeLeague(league);
      if (!merged) return;
      // the merged league takes the place of the opened one
      this.openLeague(merged.name);
      setTimeout(() => this.generateCharts(true));
    } else if (role === 'destructive') {
      if (await this.leagueDialogService.deleteLeague(name)) this.selectedLeague.set(null);
    }
  }

  /** Keeps the carried-over leagues without seasons or handicap, so they stop asking to be set up. */
  async keepLeaguesAsTheyAre(): Promise<void> {
    try {
      await this.leaguesStore.markLeaguesReviewed();
      this.toastService.showToast(TOAST_MESSAGES.leaguesKeptAsTheyAre, 'checkmark-outline');
    } catch {
      this.toastService.showToast(TOAST_MESSAGES.leagueSaveError, 'bug', true);
    }
  }

  /** Starts a new season of the opened league and shows it. */
  async startNewSeason(): Promise<void> {
    const name = this.selectedLeague();
    if (!name) return;
    const role = await this.editLeague(name, true);
    if (role !== 'confirm') return;
    // read again: the form can also rename the league
    const season = currentSeason(this.detailLeague());
    if (season) this.selectSeason(season.id);
  }

  async deleteLeague(league: string): Promise<void> {
    this.hapticService.vibrate(ImpactStyle.Heavy);
    await this.leagueDialogService.deleteLeague(league);
  }

  private async openLeagueForm(league?: League, newSeason = false): Promise<string | undefined> {
    const modal = await this.modalController.create({
      component: LeagueFormComponent,
      componentProps: { league, newSeason },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<League>();
    // follow a rename in the opened league
    if (role === 'confirm' && data && league && this.selectedLeague() === league.name) {
      this.selectedLeague.set(data.name);
    }
    return role;
  }

  private generateScoreChart(isReload?: boolean): void {
    try {
      if (!this.scoreChart) return;

      this.scoreChartInstance = this.chartService.generateScoreChart(
        this.scoreChart,
        this.#detailGamesAscending(),
        this.scoreChartInstance!,
        this.chartViewMode,
        () => this.toggleChartView(),
        isReload,
      );
    } catch (error) {
      this.toastService.showToast(TOAST_MESSAGES.chartGenerationError, 'bug', true);
      console.error('Error generating score chart:', error);
    }
  }

  private generatePinChart(isReload?: boolean): void {
    try {
      if (!this.pinChart) return;

      this.pinChartInstance = this.chartService.generatePinChart(this.pinChart, this.detailStats(), this.pinChartInstance!, isReload);
    } catch (error) {
      this.toastService.showToast(TOAST_MESSAGES.chartGenerationError, 'bug', true);
      console.error('Error generating pin chart:', error);
    }
  }

  private toggleChartView() {
    if (this.chartViewMode === 'game') {
      this.chartViewMode = 'session';
    } else if (this.chartViewMode === 'session') {
      this.chartViewMode = 'week';
    } else if (this.chartViewMode === 'week') {
      this.chartViewMode = 'monthly';
    } else if (this.chartViewMode === 'monthly') {
      this.chartViewMode = 'yearly';
    } else {
      this.chartViewMode = 'game';
    }

    this.generateScoreChart(true);
  }
}

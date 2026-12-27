import { Component, computed, CUSTOM_ELEMENTS_SCHEMA, effect, HostListener, OnInit, QueryList, signal, untracked, ViewChildren } from '@angular/core';
import { ImpactStyle } from '@capacitor/haptics';
import { ModalController, SegmentCustomEvent, Platform } from '@ionic/angular/lazy';
import {
  ActionSheetController,
  AlertController,
  IonAlert,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonLabel,
  IonMenuButton,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonSegmentContent,
  IonSegmentView,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { defineCustomElements } from '@teamhive/lottie-player/loader';
import { addIcons } from 'ionicons';
import { chevronBack, chevronDown, chevronUp, personCircleOutline, trashOutline } from 'ionicons/icons';
import { LIVE_SERIES_STAT_DEFINTIONS } from 'src/app/core/configs/stat-definitions/stat-definitions';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { Frame, Game, GameDraft, PinModeState, ThrowBall } from 'src/app/core/models/game.model';
import { StatDefinition } from 'src/app/core/models/stat-definitions.model';
import { LiveSeriesStats, Stats } from 'src/app/core/models/stats.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { GameScoreCalculatorService } from 'src/app/core/services/game-score-calculator/game-score-calculator.service';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { GameDataTransformerService } from 'src/app/core/services/game-transform/game-data-transform.service';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { HighScoreAlertService } from 'src/app/core/services/high-score-alert/high-score-alert.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { BowlersStore } from 'src/app/core/stores/bowlers.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { filterGamesByBowlers, getGameBowlerId } from 'src/app/core/utils/bowler-utils/bowler.utils';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import {
  clearThrowBalls,
  getThrowBallForPosition,
  hasThrowLevelBalls,
  keepArsenalThrowBalls,
  resolveBallTracking,
  setThrowBall,
} from 'src/app/core/utils/game-utils/game-ball.utils';
import { cloneFrames, createEmptyGame, recordThrow, removeThrow, toCompletedFramesGame } from 'src/app/core/utils/game-utils/frame.utils';
import {
  canRecordSpare,
  canRecordStrike,
  canUndoLastThrow,
  isGameValid,
  isValidFrameScore,
} from 'src/app/core/utils/game-utils/game-validation.utils';
import { applyPinModeUndo, getAvailablePins, isCellAccessible, processPinThrow } from 'src/app/core/utils/game-utils/pin.utils';
import { parseInputValue } from 'src/app/core/utils/game-utils/score-input.utils';
import { UtilsService } from 'src/app/core/utils/utils.service';
import { GameScoreToolbarComponent } from 'src/app/shared/components/game-score-toolbar/game-score-toolbar.component';
import { GameComponent } from 'src/app/shared/components/game/game.component';
import { PinInputComponent, ThrowConfirmedEvent } from 'src/app/shared/components/pin-input/pin-input.component';
import { StatDisplayComponent } from 'src/app/shared/components/stat-display/stat-display.component';
import { StatPinLeaveComponent } from 'src/app/shared/components/stat-pin-leave/stat-pin-leave.component';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';

interface GameVm {
  bowlerId: string;
  /** The segment's text: the game, or in a multiplayer session whose game it is. */
  label: string;
  statsEnabled: boolean;
  canSpare: boolean;
  canStrike: boolean;
  canUndo: boolean;
  currentFrameIndex: number;
  currentThrowIndex: number;
  game: Game;
  inputLocked: boolean;
  isGameComplete: boolean;
  pinsLeftStanding: number[];
  segment: string;
  selectedBall: ThrowBall | undefined;
  showBallSelector: boolean;
  carryOverGames: Frame[][];
}

const enum SeriesMode {
  Single = 'Single',
  Series3 = '3-Series',
  Series4 = '4-Series',
  Series5 = '5-Series',
  Series6 = '6-Series',
}

defineCustomElements(window);

@Component({
  selector: 'app-add-game',
  templateUrl: 'add-game.page.html',
  styleUrls: ['add-game.page.scss'],
  providers: [ModalController],
  imports: [
    IonHeader,
    IonToolbar,
    IonButton,
    IonIcon,
    IonTitle,
    IonAlert,
    IonContent,
    IonFooter,
    IonModal,
    IonButtons,
    IonMenuButton,
    IonSegmentButton,
    IonSegment,
    IonSegmentContent,
    IonSegmentView,
    IonLabel,
    GameComponent,
    PinInputComponent,
    GameScoreToolbarComponent,
    StatDisplayComponent,
    StatPinLeaveComponent,
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class AddGamePage implements OnInit {
  // Live stats
  liveSeriesStats: LiveSeriesStats | null = null;
  // Comparison baseline for the open live-stats sheet: that bowler's full history.
  liveStatsBaseline = signal<Stats | null>(null);
  isLiveStatsOpen = false;
  // Live stats are per bowler: a track's button reflects only its own bowler's games.
  readonly liveStatsEnabledByTrack = computed<boolean[]>(() => {
    const games = this.games();
    const indexes = this.getActiveTrackIndexes();
    const hasDataByBowler = new Map<string, boolean>();

    for (const index of indexes) {
      const bowlerId = this.trackBowlerId(index);
      const hasData = toCompletedFramesGame(games[index]).frames.length > 0;
      hasDataByBowler.set(bowlerId, (hasDataByBowler.get(bowlerId) ?? false) || hasData);
    }

    return indexes.map((index) => hasDataByBowler.get(this.trackBowlerId(index)) ?? false);
  });
  readonly liveStatDefinitions: StatDefinition[] = LIVE_SERIES_STAT_DEFINTIONS;

  // UI State
  segments = signal<string[]>(['Game 1']);
  selectedSegment = signal('Game 1');
  selectedMode = signal<SeriesMode>(SeriesMode.Single);

  // Multiplayer session: participating bowlers. Empty = solo (active bowler).
  // Combines freely with series modes: tracks = games-per-bowler × participants,
  // laid out game-major (everyone's Game 1, then everyone's Game 2, …).
  sessionBowlerIds = signal<string[]>([]);
  readonly effectiveSessionBowlerIds = computed(() => {
    const bowlers = this.bowlersStore.bowlers();
    const ids = this.sessionBowlerIds().filter((id) => bowlers.some((bowler) => bowler.bowlerId === id));
    return ids.length ? ids : [this.bowlersStore.activeBowlerId()];
  });
  readonly isMultiplayer = computed(() => this.effectiveSessionBowlerIds().length > 1);
  readonly gamesPerBowler = computed(() => {
    const countMatch = this.selectedMode().match(/\d+/);
    return countMatch ? parseInt(countMatch[0], 10) : 1;
  });
  readonly hasSegments = computed(() => this.gamesPerBowler() > 1 || this.isMultiplayer());

  sheetOpen = false;
  isAlertOpen = false;
  is300 = false;
  showScoreToolbar = false;
  toolbarOffset = 0;
  toolbarDisabledState = { strikeDisabled: true, spareDisabled: true };

  // Game Data State
  games = signal(Array.from({ length: 19 }, () => createEmptyGame()));
  totalScores = signal(new Array(19).fill(0));
  maxScores = signal(new Array(19).fill(300));

  // Pin input mode state
  isPinInputMode = signal(true);

  pinModeState = signal<PinModeState[]>(
    Array.from({ length: 19 }, () => ({
      currentFrameIndex: 0,
      currentThrowIndex: 0,
      throwsData: Array.from({ length: 10 }, () => []),
    })),
  );

  // computed state
  /** The tracks that make up the open game's series: every game of its bowler. */
  private readonly seriesTrackIndexes = computed(() => {
    const bowlerId = this.trackBowlerId(this.activeSegmentIndex());
    return this.getActiveTrackIndexes().filter((index) => this.trackBowlerId(index) === bowlerId);
  });

  seriesCurrentScore = computed(() => {
    return this.seriesTrackIndexes().reduce((acc, idx) => acc + this.totalScores()[idx], 0);
  });

  /** The most the series can still reach. */
  seriesMaxscore = computed(() => this.seriesTrackIndexes().reduce((acc, idx) => acc + this.maxScores()[idx], 0));
  /**
   * The bars above Clear and Save: the open game, plus the series when there is one. Each runs to a
   * perfect score (300 per game); `reachable` is the most it can still get, and `max` repeats it as a
   * number until the game or series is finished (then it equals the score).
   */
  scoreBars = computed(() => {
    const index = this.activeSegmentIndex();
    const bar = (label: string, score: number, reachable: number, full: number) => ({
      label,
      score,
      reachable,
      full,
      max: reachable === score ? null : reachable,
    });
    const gameScore = this.totalScores()[index] ?? 0;
    const game = bar(this.hasSegments() ? this.segmentLabel(index) : 'Game', gameScore, this.maxScores()[index] ?? gameScore, 300);
    if (this.gamesPerBowler() === 1) return [game];
    return [game, bar('Series', this.seriesCurrentScore(), this.seriesMaxscore(), 300 * this.gamesPerBowler())];
  });
  saveLabel = computed(() => {
    if (this.isMultiplayer()) return 'Save all';
    return this.selectedMode() === SeriesMode.Single ? 'Save game' : 'Save series';
  });

  // View Children & DOM References
  @ViewChildren(GameComponent) gameComponents!: QueryList<GameComponent>;
  presentingElement!: HTMLElement | null;

  // Internal Logic State
  private isStorageReady = false;
  private seriesId = '';
  private activeGameIndex = 0;

  /** Index of the game the segment view is currently showing. */
  readonly activeSegmentIndex = computed(() => {
    const index = this.segments().indexOf(this.selectedSegment());
    return index === -1 ? 0 : index;
  });

  /**
   * Each bowler's most recently saved game bowled with a ball per throw, limited to balls still in their arsenal.
   * Seeds the carry-over of a new session, so the next game starts on the balls the last one ended on.
   */
  readonly #lastSavedThrowGameFrames = computed<Map<string, Frame[]>>(() => {
    const defaultBowlerId = this.bowlersStore.defaultBowlerId();
    const latest = new Map<string, Game>();
    for (const game of this.gamesStore.games()) {
      const bowlerId = getGameBowlerId(game, defaultBowlerId);
      const current = latest.get(bowlerId);
      if (hasThrowLevelBalls(game.frames ?? []) && (!current || game.date > current.date)) latest.set(bowlerId, game);
    }
    return new Map([...latest].map(([bowlerId, game]) => [bowlerId, keepArsenalThrowBalls(game.frames, this.ballsStore.arsenalForBowler(bowlerId))]));
  });

  /**
   * Everything one game's card and the deck read.
   */
  readonly gameVms = computed<GameVm[]>(() =>
    this.segments().map((segment, index) => ({
      segment,
      label: this.segmentLabel(index),
      bowlerId: this.trackBowlerId(index),
      statsEnabled: this.liveStatsEnabledByTrack()[index],
      game: this.games()[index],
      pinsLeftStanding: this.getPinsLeftStanding(index),
      currentFrameIndex: this.getCurrentFrameIndex(index),
      currentThrowIndex: this.getCurrentThrowIndex(index),
      canStrike: this.canRecordStrike(index),
      canSpare: this.canRecordSpare(index),
      canUndo: this.canUndoForPinMode(index),
      isGameComplete: this.isGameComplete(index),
      inputLocked: this.isPinPadLocked(index),
      showBallSelector: this.isThrowTracking(index),
      selectedBall: this.getCurrentThrowBall(index),
      carryOverGames: this.getCarryOverGames(index),
    })),
  );

  /** The game the deck's sheet is bowling, i.e. the one the segment view shows. */
  readonly pinSheetVm = computed(() => this.gameVms()[this.activeSegmentIndex()]);

  /** The throw the sheet is entering: game, frame and throw. */
  readonly #pinSheetThrowKey = computed(() => {
    const vm = this.pinSheetVm();
    return `${this.activeSegmentIndex()}:${vm.currentFrameIndex}:${vm.currentThrowIndex}`;
  });

  /**
   * Pins tapped on the sheet but not confirmed yet, with the throw they belong to. Kept here
   * because putting the sheet away destroys the deck, and with it the selection.
   */
  readonly #pinSheetDraft = signal<{ key: string; pins: number[] } | undefined>(undefined);

  /**
   * Mobile installed presents the deck as a bottom sheet over the score grid.
   */
  readonly sheetPinInput = this.platform.is('mobile');

  /** The draft for the throw on the sheet; a draft left on another throw doesn't carry over. */
  readonly pinSheetSelection = computed(() => {
    const draft = this.#pinSheetDraft();
    return draft?.key === this.#pinSheetThrowKey() ? draft.pins : [];
  });

  /**
   * Whether the deck's sheet is up. Raised by tapping a score cell, and put away
   * once the game is complete or the user taps outside it.
   */
  readonly pinSheetOpen = signal(false);

  constructor(
    private actionSheetCtrl: ActionSheetController,
    private alertController: AlertController,
    private toastService: ToastService,
    private gameScoreCalculatorService: GameScoreCalculatorService,
    private transformGameService: GameDataTransformerService,
    private hapticService: HapticService,
    private utilsService: UtilsService,
    private highScroreAlertService: HighScoreAlertService,
    private gamesStore: GamesStore,
    public bowlersStore: BowlersStore,
    private ballsStore: BallsStore,
    private analyticsService: AnalyticsService,
    private gameDraftService: GameDraftService,
    private gameStatsService: GameStatsService,
    public settingsStore: SettingsStore,
    private platform: Platform,
  ) {
    addIcons({
      chevronDown,
      chevronUp,
      chevronBack,
      personCircleOutline,
      trashOutline,
    });
    effect(() => {
      const games = this.games();
      const pinModeState = this.pinModeState();
      const totalScores = this.totalScores();
      const maxScores = this.maxScores();
      const sessionBowlerIds = this.sessionBowlerIds();

      const selectedMode = untracked(() => this.selectedMode());
      const isPinInputMode = untracked(() => this.isPinInputMode());
      const gameIndex = untracked(() => this.selectedSegment());
      const segments = untracked(() => this.segments());

      if (!this.isStorageReady) return;

      this.gameDraftService.save({
        games,
        pinModeState,
        totalScores,
        maxScores,
        selectedMode,
        isPinInputMode,
        gameIndex,
        segments,
        sessionBowlerIds,
      });
    });
  }

  async ngOnInit(): Promise<void> {
    this.loadPinInputMode();
    await this.checkAndRestoreDraft();
    this.presentingElement = getPresentingElement();
    this.focusCurrentThrowCell();
  }

  // PIN INPUT MODE
  getPinsLeftStanding(gameIndex: number): number[] {
    const state = this.pinModeState()[gameIndex];
    const { currentFrameIndex, currentThrowIndex, throwsData } = state;
    const throws = throwsData[currentFrameIndex] || [];

    return getAvailablePins(currentFrameIndex, currentThrowIndex, throws);
  }

  canRecordStrike(gameIndex: number): boolean {
    const state = this.pinModeState()[gameIndex];
    const game = this.games()[gameIndex];
    return canRecordStrike(state.currentFrameIndex, state.currentThrowIndex, game.frames);
  }

  canRecordSpare(gameIndex: number): boolean {
    const state = this.pinModeState()[gameIndex];
    const game = this.games()[gameIndex];
    return canRecordSpare(state.currentFrameIndex, state.currentThrowIndex, game.frames);
  }

  canUndoForPinMode(gameIndex: number): boolean {
    const game = this.games()[gameIndex];
    const state = this.pinModeState()[gameIndex];

    if (!game || !state) return false;

    return canUndoLastThrow(game.frames, state.currentFrameIndex, state.currentThrowIndex);
  }

  isGameComplete(gameIndex: number): boolean {
    const game = this.games()[gameIndex];
    return isGameValid(game);
  }

  getCurrentFrameIndex(gameIndex: number): number {
    return this.pinModeState()[gameIndex].currentFrameIndex;
  }

  getCurrentThrowIndex(gameIndex: number): number {
    return this.pinModeState()[gameIndex].currentThrowIndex;
  }

  /**
   * The sheet's pad locks on a finished game's very last throw, where a stray confirm would
   * overwrite the score just bowled. Mirrors `GameComponent.isPinPadLocked`, which the inline
   * deck uses; tapping an earlier cell moves the cursor off that spot and reopens the pad.
   */
  isPinPadLocked(gameIndex: number): boolean {
    if (!this.isGameComplete(gameIndex)) return false;

    const frames = this.games()[gameIndex]?.frames ?? [];
    for (let frameIndex = frames.length - 1; frameIndex >= 0; frameIndex--) {
      const throwCount = frames[frameIndex]?.throws?.length ?? 0;
      if (throwCount > 0) {
        return this.getCurrentFrameIndex(gameIndex) === frameIndex && this.getCurrentThrowIndex(gameIndex) === throwCount - 1;
      }
    }
    return true;
  }

  /**
   * Per-throw picking needs the pin pad, so the sheet only offers it in pin input mode.
   * Same rule as `GameComponent.ballTracking` (`resolveBallTracking`): a game carrying ball data
   * keeps its own mode, one without follows the user's default — `getBallTracking` would call
   * that one 'game' and silently drop the picker from a fresh game's sheet.
   */
  isThrowTracking(gameIndex: number): boolean {
    const game = this.games()[gameIndex];
    if (!game || !this.isPinInputMode()) return false;
    return resolveBallTracking(game, this.settingsStore.ballTracking()) === 'throw';
  }

  /** Games a game's ball carry-over continues from, oldest first: the last saved game, then the bowler's earlier games of this series. */
  getCarryOverGames(gameIndex: number): Frame[][] {
    const bowlerId = this.trackBowlerId(gameIndex);
    const lastSaved = this.#lastSavedThrowGameFrames().get(bowlerId);
    const earlierInSeries = this.games()
      .filter((_, index) => index < gameIndex && this.trackBowlerId(index) === bowlerId)
      .map((game) => game.frames ?? []);
    return lastSaved ? [lastSaved, ...earlierInSeries] : earlierInSeries;
  }

  /** Ball for the throw the sheet's pad is currently on. */
  getCurrentThrowBall(gameIndex: number): ThrowBall | undefined {
    const frames = this.games()[gameIndex]?.frames ?? [];
    return getThrowBallForPosition(
      frames,
      this.getCurrentFrameIndex(gameIndex),
      this.getCurrentThrowIndex(gameIndex),
      this.getCarryOverGames(gameIndex),
    );
  }

  /** Ball picked on the sheet's pad, applied to the throw the pad is currently on. */
  onSheetBallSelected(ball: ThrowBall | undefined, gameIndex: number): void {
    this.onThrowBallChange({ frameIndex: this.getCurrentFrameIndex(gameIndex), throwIndex: this.getCurrentThrowIndex(gameIndex), ball }, gameIndex);
  }

  onPinSheetSelectionChange(pins: number[]): void {
    this.#pinSheetDraft.set({ key: this.#pinSheetThrowKey(), pins });
  }

  onPinThrowConfirmed(event: ThrowConfirmedEvent, gameIndex: number): void {
    const state = this.pinModeState()[gameIndex];
    const game = this.games()[gameIndex];

    const result = processPinThrow(
      game.frames,
      state.currentFrameIndex,
      state.currentThrowIndex,
      event.pinsKnockedDown,
      this.getCarryOverGames(gameIndex),
    );

    this.pinModeState.update((states) => {
      const newStates = [...states];
      newStates[gameIndex] = {
        currentFrameIndex: result.nextFrameIndex,
        currentThrowIndex: result.nextThrowIndex,
        throwsData: result.updatedFrames.map((f) => f.throws),
      };
      return newStates;
    });

    this.updateGameState(result.updatedFrames, gameIndex);

    if (this.isGameComplete(gameIndex)) {
      this.pinSheetOpen.set(false);
    }
  }

  @HostListener('click', ['$event'])
  onPageTap(event: MouseEvent): void {
    if (!this.pinSheetOpen()) return;

    const target = event.target as HTMLElement;

    if (target.closest('app-pin-input') || target.closest('.score-throw, .score-throw-rack')) return;

    this.pinSheetOpen.set(false);
  }

  handlePinUndoRequested(gameIndex: number): void {
    const state = this.pinModeState()[gameIndex];
    const game = this.games()[gameIndex];

    const result = applyPinModeUndo(game.frames, state.currentFrameIndex, state.currentThrowIndex);

    if (!result) return;

    this.pinModeState.update((states) => {
      const newStates = [...states];
      newStates[gameIndex] = {
        currentFrameIndex: result.nextFrameIndex,
        currentThrowIndex: result.nextThrowIndex,
        throwsData: result.updatedFrames.map((f) => f.throws),
      };
      return newStates;
    });

    this.updateGameState(result.updatedFrames, gameIndex);
  }

  onScoreCellClick(event: { frameIndex: number; throwIndex: number }, gameIndex: number): void {
    if (!this.isPinInputMode()) return;

    const { frameIndex, throwIndex } = event;
    const game = this.games()[gameIndex];
    const state = this.pinModeState()[gameIndex];

    const canClick = isCellAccessible(game.frames, frameIndex, throwIndex);

    if (canClick) {
      this.pinModeState.update((states) => {
        const newStates = [...states];
        newStates[gameIndex] = {
          ...state,
          currentFrameIndex: frameIndex,
          currentThrowIndex: throwIndex,
        };
        return newStates;
      });
      this.activeGameIndex = gameIndex;
      this.pinSheetOpen.set(true);
    }
  }

  // GAME STATE UPDATE HANDLERS
  onGameChange(game: Game, index = 0): void {
    this.games.update((games) => games.map((g, i) => (i === index ? { ...game } : g)));
  }

  updateSingleGameProperty<K extends keyof Game>(key: K, value: Game[K], index: number): void {
    this.games.update((games) => games.map((g, i) => (i === index ? { ...g, [key]: value } : g)));
  }

  updateSeriesProperty<K extends keyof Game>(key: K, value: Game[K]): void {
    const league = key === 'league' ? (value as Game['league']) : undefined;
    const isPractice = league === '' || league === 'New';
    const trackIndexes = this.getActiveTrackIndexes();

    this.games.update((games) =>
      games.map((g, i) => {
        if (trackIndexes.includes(i)) {
          const updates: Partial<Game> = { [key]: value };

          if (key === 'league') {
            updates.isPractice = isPractice;
          }
          if (key === 'patterns' && Array.isArray(value) && value.length > 2) {
            updates.patterns = value.slice(-2) as Game['patterns'];
          }
          return { ...g, ...updates };
        }
        return g;
      }),
    );

    if (key === 'league') {
      this.gameComponents.forEach((game, i) => {
        if (trackIndexes.includes(i)) {
          game.leagueSelector.selectedLeague.set(league as string);
        }
      });
    }
  }

  // Wrapper methods for Template Binding
  onNoteChange(note: string, index = 0) {
    this.updateSingleGameProperty('note', note, index);
  }
  onBallsChange(balls: ThrowBall[], index = 0) {
    this.games.update((games) =>
      games.map((g, i) => {
        if (i !== index) return g;
        // One selection for the game replaces any per-throw balls; the game component confirmed it.
        // Picking nothing adds no ball data, so it leaves the game to follow the default mode.
        const frames = cloneFrames(g.frames);
        clearThrowBalls(frames);
        return { ...g, frames, balls, ballTracking: balls.length > 0 ? ('game' as const) : undefined };
      }),
    );
  }
  onThrowBallChange(event: { frameIndex: number; throwIndex: number; ball: ThrowBall | undefined }, index = 0) {
    const { frameIndex, throwIndex, ball } = event;
    this.games.update((games) =>
      games.map((g, i) => {
        if (i !== index) return g;
        const frames = cloneFrames(g.frames);
        setThrowBall(frames, frameIndex, throwIndex, ball);
        return { ...g, frames, ballTracking: 'throw' as const };
      }),
    );
  }
  onLeagueChange(league: string) {
    this.updateSeriesProperty('league', league);
  }
  onPatternChange(patterns: string[]) {
    this.updateSeriesProperty('patterns', patterns);
  }

  // GRID MODE INPUT & SCORING LOGIC
  handleThrowInput(event: { frameIndex: number; throwIndex: number; value: string }, index: number): void {
    const { frameIndex, throwIndex, value } = event;
    const frames = cloneFrames(this.games()[index].frames);

    if (value.length === 0) {
      removeThrow(frames, frameIndex, throwIndex);
      this.updateGameState(frames, index);
      return;
    }

    const parsedValue = parseInputValue(value, frameIndex, throwIndex, frames);
    const isValidNumber = this.utilsService.isValidNumber0to10(parsedValue);
    const isValidScore = isValidFrameScore(parsedValue, frameIndex, throwIndex, frames);

    if (!isValidNumber || !isValidScore) {
      this.handleInvalidInputUI(index, frameIndex, throwIndex);
      return;
    }

    recordThrow(frames, frameIndex, throwIndex, parsedValue);
    this.updateGameState(frames, index);
    this.focusNextInputUI(index, frameIndex, throwIndex);
  }

  // UI INTERACTION
  onSegmentChange(event: SegmentCustomEvent): void {
    this.selectedSegment.set(event.detail.value as string);
    this.pinSheetOpen.set(false);
  }

  togglePinInputMode(): void {
    this.isPinInputMode.update((mode) => !mode);
    localStorage.setItem('pinInputMode', String(this.isPinInputMode()));
    this.focusCurrentThrowCell();
  }

  onInputFocused(event: { frameIndex: number; throwIndex: number }, index: number): void {
    this.activeGameIndex = index;
    this.pinModeState.update((states) => {
      const newStates = [...states];
      newStates[index] = {
        ...newStates[index],
        currentFrameIndex: event.frameIndex,
        currentThrowIndex: event.throwIndex,
      };
      return newStates;
    });
    this.updateToolbarDisabledState(index);
  }

  onToolbarStateChange(state: { show: boolean; offset: number }): void {
    this.showScoreToolbar = state.show;
    this.toolbarOffset = state.offset;
  }

  onToolbarButtonClick(char: string): void {
    const activeGrid = this.gameComponents.toArray().find((_, i) => i === this.activeGameIndex);
    if (activeGrid) {
      activeGrid.selectSpecialScore(char);
    }
  }

  /**
   * Session participant picker: one checked bowler = solo entry (also becomes the
   * active bowler), several = a multiplayer session with one game track each.
   */
  async presentBowlerSheet(): Promise<void> {
    this.hapticService.vibrate(ImpactStyle.Light);
    const selected = this.effectiveSessionBowlerIds();
    const alert = await this.alertController.create({
      header: 'Who is bowling?',
      inputs: this.bowlersStore.bowlers().map((bowler) => ({
        name: bowler.bowlerId,
        type: 'checkbox' as const,
        label: bowler.name,
        value: bowler.bowlerId,
        checked: selected.includes(bowler.bowlerId),
      })),
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'OK',
          handler: (bowlerIds: string[]) => {
            if (!bowlerIds?.length) {
              return false;
            }
            this.applySessionBowlers(bowlerIds);
            return true;
          },
        },
      ],
    });
    await alert.present();
  }

  private applySessionBowlers(bowlerIds: string[]): void {
    if (bowlerIds.length === 1) {
      this.bowlersStore.setActiveBowler(bowlerIds[0]);
      this.sessionBowlerIds.set([]);
    } else {
      this.sessionBowlerIds.set(bowlerIds);
    }
    this.updateSegments();
    this.propagateMetadataToSeries();
    this.recalculateActiveGameScores();
  }

  async presentActionSheet(): Promise<void> {
    const buttons: { text: string; handler?: () => void; role?: string }[] = [];
    this.hapticService.vibrate(ImpactStyle.Medium);
    this.sheetOpen = true;

    const modes = [SeriesMode.Single, SeriesMode.Series3, SeriesMode.Series4, SeriesMode.Series5, SeriesMode.Series6];

    modes.forEach((mode) => {
      if (mode !== this.selectedMode()) {
        buttons.push({
          text: mode,
          handler: () => {
            this.selectedMode.set(mode);
            this.propagateMetadataToSeries();
            this.recalculateActiveGameScores();
          },
        });
      }
    });

    buttons.push({ text: 'Cancel', role: 'cancel' });

    const actionSheet = await this.actionSheetCtrl.create({
      header: 'Choose series mode',
      buttons,
    });

    actionSheet.onWillDismiss().then(() => {
      this.sheetOpen = false;
      this.updateSegments();
    });
    await actionSheet.present();
  }

  /** A single game clears straight away; a series or multiplayer session asks whether to clear the game on screen or all of them. */
  async onClearClick(): Promise<void> {
    if (!this.hasSegments()) {
      this.clearFrames();
      return;
    }

    const index = this.activeSegmentIndex();
    const actionSheet = await this.actionSheetCtrl.create({
      header: 'Clear scores',
      buttons: [
        { text: this.isMultiplayer() ? `Clear ${this.segmentLabel(index)}` : `Clear game ${index + 1}`, handler: () => this.clearFrames(index) },
        { text: 'Clear all games', role: 'destructive', handler: () => this.clearFrames() },
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await actionSheet.present();
  }

  // SAVE & RESET LOGIC
  isGameValid(game: Game): boolean {
    return isGameValid(game);
  }

  clearFrames(index?: number): void {
    if (index !== undefined && index >= 0) {
      this.games.update((games) => games.map((g, i) => (i === index ? createEmptyGame() : g)));
      this.pinModeState.update((states) => {
        const newStates = [...states];
        newStates[index] = {
          currentFrameIndex: 0,
          currentThrowIndex: 0,
          throwsData: Array.from({ length: 10 }, () => []),
        };
        return newStates;
      });
    } else {
      this.initializeGames();
      this.pinModeState.set(
        Array.from({ length: Math.max(19, this.getActiveTrackIndexes().length) }, () => ({
          currentFrameIndex: 0,
          currentThrowIndex: 0,
          throwsData: Array.from({ length: 10 }, () => []),
        })),
      );
      this.gameDraftService.clear();
    }
    this.toastService.showToast(TOAST_MESSAGES.gameResetSuccess, 'refresh-outline');
  }

  async calculateScore(): Promise<void> {
    const activeIndexes = this.getActiveTrackIndexes();
    const gamesToSave = activeIndexes.map((idx) => this.games()[idx]);
    const bowlerIds = activeIndexes.map((idx) => this.trackBowlerId(idx));
    const isSeries = this.gamesPerBowler() > 1;

    // Each bowler's games form their own series.
    let seriesIds: string[] = [];
    if (isSeries) {
      const seriesIdByBowler = new Map(this.effectiveSessionBowlerIds().map((id) => [id, this.utilsService.generateUniqueSeriesId()]));
      seriesIds = activeIndexes.map((idx) => seriesIdByBowler.get(this.trackBowlerId(idx))!);
      this.seriesId = seriesIds[0];
    }

    const success = await this.processAndSaveGames(gamesToSave, isSeries, seriesIds, bowlerIds);
    if (success) {
      this.gameDraftService.clear();
      const perfectGame = gamesToSave.some((g) => g.totalScore === 300);
      if (perfectGame) {
        this.is300 = true;
        setTimeout(() => (this.is300 = false), 4000);
      }
      this.initializeGames();
      this.pinModeState.set(
        Array.from({ length: this.games().length }, () => ({
          currentFrameIndex: 0,
          currentThrowIndex: 0,
          throwsData: Array.from({ length: 10 }, () => []),
        })),
      );
    }
  }

  private async processAndSaveGames(games: Game[], isSeries = false, seriesIds: string[] | string = '', bowlerIds?: string[]): Promise<boolean> {
    if (!games.every((g) => this.isGameValid(g))) {
      this.hapticService.vibrate(ImpactStyle.Heavy);
      this.isAlertOpen = true;
      return false;
    }

    try {
      const gamesToPersist: Game[] = [];
      const baseDate = Date.now();
      for (const [i, game] of games.entries()) {
        if (game.league === 'New') {
          this.toastService.showToast(TOAST_MESSAGES.selectLeague, 'bug', true);
          return false;
        }
        game.date = baseDate + i;
        const seriesId = Array.isArray(seriesIds) ? seriesIds[i] : seriesIds;
        const seriesConfig = isSeries && seriesId ? { isSeries, seriesId } : undefined;
        // Apply isPinMode and the owning bowler to the game before saving
        const bowlerId = bowlerIds?.[i] ?? this.bowlersStore.activeBowlerId();
        const gameWithPinMode: Game = { ...game, isPinMode: this.isPinInputMode(), bowlerId };
        gamesToPersist.push(this.transformGameService.transformGameData(gameWithPinMode, seriesConfig));
      }

      if (gamesToPersist.length > 0) {
        await this.gamesStore.saveGamesToLocalStorage(gamesToPersist);
      }

      const savedGames = gamesToPersist;

      if (savedGames.length > 0) {
        savedGames.forEach((gameData) => this.analyticsService.trackGameSaved({ score: gameData.totalScore }));
        await this.showHighScoreAlertsPerBowler(savedGames);
        this.hapticService.vibrate(ImpactStyle.Medium);
        this.toastService.showToast(TOAST_MESSAGES.gameSaveSuccess, 'add');
        return true;
      }
    } catch (error) {
      console.error(error);
      this.toastService.showToast(TOAST_MESSAGES.gameSaveError, 'bug', true);
      await this.analyticsService.trackError('game_save_error', error instanceof Error ? error.message : String(error));
    }
    return false;
  }

  // High score alerts only compare a game against its owning bowler's history.
  private async showHighScoreAlertsPerBowler(savedGames: Game[]): Promise<void> {
    const defaultId = this.bowlersStore.defaultBowlerId();
    const byBowler = new Map<string, Game[]>();
    for (const game of savedGames) {
      const bowlerId = game.bowlerId ?? this.bowlersStore.activeBowlerId();
      byBowler.set(bowlerId, [...(byBowler.get(bowlerId) ?? []), game]);
    }

    for (const [bowlerId, games] of byBowler) {
      const bowlerGames = filterGamesByBowlers(this.gamesStore.games(), [bowlerId], defaultId);
      if (games.length === 1) {
        await this.highScroreAlertService.checkAndDisplayHighScoreAlerts(games[0], bowlerGames);
      } else {
        await this.highScroreAlertService.checkAndDisplayHighScoreAlertsForMultipleGames(games, bowlerGames);
      }
    }
  }

  // PRIVATE HELPERS - GAME STATE
  /**
   * Raise the deck on the throw that's up next, without waiting for a score cell
   * tap — the highlighted cell is what tells pin mode apart from the classic
   * grid at a glance.
   */
  private focusCurrentThrowCell(): void {
    if (!this.isPinInputMode() || !this.sheetPinInput) {
      this.pinSheetOpen.set(false);
      return;
    }

    const index = this.activeSegmentIndex();
    if (this.isGameComplete(index)) return;

    this.activeGameIndex = index;

    setTimeout(() => this.pinSheetOpen.set(true));
  }

  private loadPinInputMode(): void {
    const pinInputMode = localStorage.getItem('pinInputMode');
    this.isPinInputMode.set(pinInputMode === null ? true : pinInputMode === 'true');
  }

  private updateGameState(frames: Frame[], index: number): void {
    const scoreResult = this.gameScoreCalculatorService.calculateScoreFromFrames(frames);
    const maxScore = this.gameScoreCalculatorService.calculateMaxScoreFromFrames(frames, scoreResult.totalScore);
    const updatedGameData = { frames, frameScores: scoreResult.frameScores, totalScore: scoreResult.totalScore };

    this.games.update((games) => games.map((g, i) => (i === index ? { ...g, ...updatedGameData } : g)));
    this.totalScores.update((scores) => {
      const s = [...scores];
      s[index] = scoreResult.totalScore;
      return s;
    });
    this.maxScores.update((scores) => {
      const s = [...scores];
      s[index] = maxScore;
      return s;
    });
  }

  private initializeGames(): void {
    const count = Math.max(19, this.getActiveTrackIndexes().length);
    this.maxScores.set(new Array(count).fill(300));
    this.totalScores.set(new Array(count).fill(0));
    this.games.set(Array.from({ length: count }, () => createEmptyGame()));
  }

  private getActiveTrackIndexes(): number[] {
    const count = this.gamesPerBowler() * this.effectiveSessionBowlerIds().length;
    return Array.from({ length: count }, (_, i) => i);
  }

  /** Owner of a game track (game-major layout: track = gameIndex × participants + bowlerIndex). */
  trackBowlerId(index: number): string {
    const participants = this.effectiveSessionBowlerIds();
    return participants[index % participants.length] ?? this.bowlersStore.activeBowlerId();
  }

  /** 1-based game number of a track within its bowler's series. */
  private trackGameNumber(index: number): number {
    return Math.floor(index / this.effectiveSessionBowlerIds().length) + 1;
  }

  private segmentLabel(index: number): string {
    const segment = `Game ${index + 1}`;
    if (!this.isMultiplayer()) return segment;
    const name = this.bowlersStore.bowlers().find((bowler) => bowler.bowlerId === this.trackBowlerId(index))?.name ?? segment;
    return this.gamesPerBowler() > 1 ? `${name} ${this.trackGameNumber(index)}` : name;
  }

  // Stats for the bowler whose track the button was pressed on, not the whole session.
  onSeriesStatsClick(trackIndex: number): void {
    const bowlerId = this.trackBowlerId(trackIndex);
    const games = this.getActiveTrackIndexes()
      .filter((index) => this.trackBowlerId(index) === bowlerId)
      .map((index) => this.games()[index]);

    this.liveSeriesStats = this.gameStatsService.calculateLiveSeriesStats(games);
    if (this.liveSeriesStats) {
      const history = filterGamesByBowlers(this.gamesStore.games(), [bowlerId], this.bowlersStore.defaultBowlerId());
      this.liveStatsBaseline.set(this.gameStatsService.calculateBowlingStats(history));
      this.isLiveStatsOpen = true;
    }
  }

  private propagateMetadataToSeries(): void {
    const activeIndexes = this.getActiveTrackIndexes();
    const sourceGame = this.games()[0];

    this.games.update((games) =>
      games.map((g, i) => {
        if (activeIndexes.includes(i) && i !== 0) {
          return {
            ...g,
            league: sourceGame.league,
            isPractice: sourceGame.isPractice,
            patterns: [...sourceGame.patterns],
          };
        }
        return g;
      }),
    );

    setTimeout(() => {
      this.gameComponents.forEach((component, i) => {
        if (activeIndexes.includes(i)) {
          if (component.leagueSelector) {
            component.leagueSelector.selectedLeague.set(sourceGame.league || '');
          }
        }
      });
    }, 50);
  }

  private updateSegments(): void {
    const activeIndexes = this.getActiveTrackIndexes();
    this.ensureTrackCapacity(activeIndexes.length);
    const oldSelectedSegment = this.selectedSegment();
    // Segment ids stay "Game N" (they are DOM content ids); multiplayer labels show bowler names.
    this.segments.set(activeIndexes.map((i) => `Game ${i + 1}`));

    // Reset to Game 1 if current segment is beyond the new series range
    if (!this.segments().includes(oldSelectedSegment)) {
      this.selectedSegment.set('Game 1');
    }
  }

  // The track arrays start at 19 slots; large sessions (bowlers × series games) grow them in place.
  private ensureTrackCapacity(count: number): void {
    if (this.games().length >= count) {
      return;
    }
    const pad = <T>(arr: T[], make: () => T): T[] => [...arr, ...Array.from({ length: count - arr.length }, make)];
    this.games.update((games) => pad(games, createEmptyGame));
    this.pinModeState.update((states) =>
      pad(states, () => ({ currentFrameIndex: 0, currentThrowIndex: 0, throwsData: Array.from({ length: 10 }, () => []) })),
    );
    this.totalScores.update((scores) => pad(scores, () => 0));
    this.maxScores.update((scores) => pad(scores, () => 300));
  }

  private recalculateActiveGameScores(): void {
    const activeIndexes = this.getActiveTrackIndexes();
    const currentGames = this.games();
    const newTotalScores = [...this.totalScores()];
    const newMaxScores = [...this.maxScores()];

    activeIndexes.forEach((index) => {
      const game = currentGames[index];
      const scoreResult = this.gameScoreCalculatorService.calculateScoreFromFrames(game.frames);
      const maxScore = this.gameScoreCalculatorService.calculateMaxScoreFromFrames(game.frames, scoreResult.totalScore);

      newTotalScores[index] = scoreResult.totalScore;
      newMaxScores[index] = maxScore;
    });

    this.totalScores.set(newTotalScores);
    this.maxScores.set(newMaxScores);
  }

  // PRIVATE HELPERS - VALIDATION
  private handleInvalidInputUI(index: number, frameIndex: number, throwIndex: number): void {
    this.hapticService.vibrate(ImpactStyle.Heavy);
    const grid = this.gameComponents.toArray()[index];
    if (grid) grid.handleInvalidInput(frameIndex, throwIndex);
  }

  private focusNextInputUI(index: number, frameIndex: number, throwIndex: number): void {
    const grid = this.gameComponents.toArray()[index];
    if (grid) grid.focusNextInput(frameIndex, throwIndex);
  }

  private updateToolbarDisabledState(index: number): void {
    this.toolbarDisabledState = {
      strikeDisabled: !this.canRecordStrike(index),
      spareDisabled: !this.canRecordSpare(index),
    };
  }

  // SESSION DRAFT
  private async checkAndRestoreDraft(): Promise<void> {
    const draft = this.gameDraftService.load();

    if (!draft) {
      this.isStorageReady = true;
      return;
    }

    const isSeries = draft.selectedMode !== SeriesMode.Single;
    const typeText = isSeries ? 'series' : 'game';

    const alert = await this.alertController.create({
      header: 'Resume Session?',
      message: `We found an unfinished ${typeText} from earlier. Do you want to restore it?`,
      backdropDismiss: false,
      buttons: [
        {
          text: 'No, Start New',
          role: 'cancel',
          handler: () => {
            this.gameDraftService.clear();
            this.isStorageReady = true;
          },
        },
        {
          text: 'Yes, Resume',
          handler: () => {
            this.restoreDraft(draft);
          },
        },
      ],
    });
    await alert.present();
    await alert.onDidDismiss();
  }

  private restoreDraft(draft: GameDraft): void {
    this.isStorageReady = true;

    this.selectedMode.set(draft.selectedMode as SeriesMode);
    this.isPinInputMode.set(draft.isPinInputMode);
    this.sessionBowlerIds.set(draft.sessionBowlerIds ?? []);

    this.games.set(draft.games);
    this.totalScores.set(draft.totalScores);
    this.maxScores.set(draft.maxScores);
    this.pinModeState.set(draft.pinModeState);
    // After the arrays: updateSegments also grows track capacity for large sessions.
    this.updateSegments();
    this.selectedSegment.set(draft.gameIndex);

    setTimeout(() => {
      this.propagateMetadataToSeries();
    }, 100);

    this.toastService.showToast('Session restored successfully.', 'refresh-outline');
  }
}

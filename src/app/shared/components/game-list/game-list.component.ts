import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal, viewChild, viewChildren } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ImpactStyle } from '@capacitor/haptics';
import { AlertController, InfiniteScrollCustomEvent, ModalController } from '@ionic/angular/lazy';
import {
  IonAccordion,
  IonAccordionGroup,
  IonBadge,
  IonButton,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonItemDivider,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonModal,
  IonText,
  IonTextarea,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bowlingBallOutline,
  chevronExpandOutline,
  cloudDownloadOutline,
  cloudUploadOutline,
  createOutline,
  documentTextOutline,
  filterOutline,
  gridOutline,
  layersOutline,
  personCircleOutline,
  shareOutline,
  trashOutline,
  trophyOutline,
} from 'ionicons/icons';

import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { Game, ThrowBall } from 'src/app/core/models/game.model';
import {
  countThrowsByBall,
  findBall,
  formatThrowBall,
  getBallTracking,
  getGameBallNames,
  getThrowBallKey,
  getUniqueGameBalls,
  throwBallSummary,
} from 'src/app/core/utils/game-utils/game-ball.utils';
import { Pattern } from 'src/app/core/models/pattern.model';
import { GameEditService } from 'src/app/core/services/game-edit/game-edit.service';
import { GameShareService } from 'src/app/core/services/game-share/game-share.service';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { BowlersStore } from 'src/app/core/stores/bowlers.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import { getGameBowlerId } from 'src/app/core/utils/bowler-utils/bowler.utils';
import { isGameValid } from 'src/app/core/utils/game-utils/game-validation.utils';
import { UtilsService } from 'src/app/core/utils/utils.service';

import { AccordionDelayedCloseDirective } from 'src/app/core/directives/accordion-delayed-close/accordion-delayed-close.directive';
import { LongPressDirective } from 'src/app/core/directives/long-press/long-press.directive';
import { Ball } from 'src/app/core/models/ball.model';
import { TypeaheadConfig } from 'src/app/core/models/typeahead-config.model';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { alertEnterAnimation, alertLeaveAnimation } from '../../animations/alert.animation';
import { BallSelectComponent } from '../ball-select/ball-select.component';
import { GameReadonlyComponent } from '../game-readonly/game-readonly.component';
import { GameComponent } from '../game/game.component';
import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';
import { GameCardTemplateDirective } from './game-card-template.directive';
import { LeagueSelectorComponent } from '../league-selector/league-selector.component';
import { BALL_PLACEHOLDER_IMAGE, ballImageUrl } from 'src/app/core/utils/ball-utils/ball-image.utils';
import { ballPickerFor } from 'src/app/core/utils/ball-utils/ball-picker.utils';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';

interface MonthRow {
  kind: 'month';
  id: string;
  name: string;
  count: number;
  avg: number;
}

interface SingleRow {
  kind: 'single';
  id: string;
  game: Game;
  title: string;
  meta: string;
  numberTag: string;
}

interface SeriesRow {
  kind: 'series';
  id: string;
  games: Game[];
  count: number;
  total: number;
  avg: number;
  firstNumber: number;
  lastNumber: number;
}

type DisplayRow = MonthRow | SingleRow | SeriesRow;

interface GameBallVm {
  /** The bowler the game belongs to, whose arsenal the ball pickers offer. */
  bowlerId: string;
  hasArsenal: boolean;
  names: string[];
  text: string;
  throwSummary: string;
  throwTracked: boolean;
  /** Every ball of the game with its picture, most thrown first in per-throw games. */
  balls: GameBallThumb[];
  /** The first few of `balls`, for the closed game row. */
  thumbs: GameBallThumb[];
  moreThumbs: number;
}

interface GameBallThumb {
  key: string;
  label: string;
  src: string;
}

/** Ball thumbnails a closed game row shows before "+N". */
const ROW_BALL_THUMBS = 3;

@Component({
  selector: 'app-game-list',
  templateUrl: './game-list.component.html',
  styleUrls: ['./game-list.component.scss'],
  providers: [DatePipe, ModalController, GameEditService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonModal,
    IonBadge,
    IonLabel,
    IonItemDivider,
    IonList,
    IonText,
    IonInfiniteScrollContent,
    IonInfiniteScroll,
    IonTextarea,
    IonAccordion,
    IonItem,
    IonAccordionGroup,
    IonItemOption,
    IonItemOptions,
    IonItemSliding,
    IonButton,
    IonIcon,
    NgTemplateOutlet,
    ReactiveFormsModule,
    FormsModule,
    DatePipe,
    LongPressDirective,
    AccordionDelayedCloseDirective,
    GameCardTemplateDirective,
    GameComponent,
    GameReadonlyComponent,
    GenericTypeaheadComponent,
    BallSelectComponent,
    LeagueSelectorComponent,
  ],
})
export class GameListComponent implements OnInit {
  // DOM
  accordionGroup = viewChild.required<IonAccordionGroup>('accordionGroup');
  delayedClose = viewChild.required(AccordionDelayedCloseDirective);
  gameComponents = viewChildren(GameComponent);

  // Inputs
  games = input.required<Game[]>();
  isLeaguePage = input<boolean>(false);
  batchSize = input<number>(100);
  initialBatchSize = input<number>(25);

  // Services
  public editService = inject(GameEditService);
  public gamesStore = inject(GamesStore);
  public ballsStore = inject(BallsStore);
  public settingsStore = inject(SettingsStore);
  public patternsStore = inject(PatternsStore);
  public bowlersStore = inject(BowlersStore);

  // Label rows with the owning bowler only when the list actually mixes bowlers.
  readonly showBowlerNames = computed(() => {
    if (!this.bowlersStore.hasMultipleBowlers()) {
      return false;
    }
    const defaultId = this.bowlersStore.defaultBowlerId();
    const owners = new Set(this.games().map((game) => getGameBowlerId(game, defaultId)));
    return owners.size > 1;
  });

  // gameId -> owning bowler's name, so the template never calls a method per row.
  readonly bowlerNameByGameId = computed<Record<string, string>>(() => {
    this.gameEditVersion();
    const defaultId = this.bowlersStore.defaultBowlerId();
    const namesById = new Map(this.bowlersStore.bowlers().map((bowler) => [bowler.bowlerId, bowler.name]));
    const map: Record<string, string> = {};
    for (const game of this.games()) {
      map[game.gameId] = namesById.get(getGameBowlerId(game, defaultId)) ?? '';
    }
    return map;
  });

  private alertController = inject(AlertController);
  private toastService = inject(ToastService);
  private hapticService = inject(HapticService);
  private utilsService = inject(UtilsService);
  private router = inject(Router);
  private modalCtrl = inject(ModalController);
  private shareService = inject(GameShareService);
  private typeaheadConfigService = inject(TypeaheadConfigService);

  // Computed
  leagues = computed(() => {
    return this.games().reduce((acc: string[], game: Game) => {
      if (game.league && !acc.includes(game.league)) acc.push(game.league);
      return acc;
    }, []);
  });

  sortedGames = computed(() => [...this.games()].sort((a, b) => b.date - a.date));
  /** The ball typeahead's list and selection per game id. */
  ballPickers = computed(() => {
    const arsenal = this.ballsStore.arsenal();
    const known = this.ballsStore.knownBalls();
    return Object.fromEntries(this.games().map((game) => [game.gameId, ballPickerFor(game.balls, arsenal, known)]));
  });

  showingGames = computed(() => {
    const games = this.sortedGames();
    let end = Math.min(this.loadedCount(), games.length);

    // Never cut a series at the pagination boundary — extend to the end of its run.
    const boundarySeriesId = end > 0 ? games[end - 1].seriesId : undefined;
    if (boundarySeriesId) {
      while (end < games.length && games[end].seriesId === boundarySeriesId) end++;
    }

    return games.slice(0, end);
  });

  /**
   * Ball text, thumbnails and per-throw summary for every visible game.
   */
  ballVms = computed<Record<string, GameBallVm>>(() => {
    this.gameEditVersion();
    const known = this.ballsStore.knownBalls();

    const defaultBowlerId = this.bowlersStore.defaultBowlerId();
    const arsenalSizes = new Map<string, number>();
    const hasArsenal = (bowlerId: string) => {
      if (!arsenalSizes.has(bowlerId)) arsenalSizes.set(bowlerId, this.ballsStore.arsenalForBowler(bowlerId).length);
      return arsenalSizes.get(bowlerId)! > 0;
    };

    const vms: Record<string, GameBallVm> = {};
    for (const game of this.showingGames()) {
      const names = getGameBallNames(game);
      const throwTracked = getBallTracking(game) === 'throw';
      const balls = getUniqueGameBalls(game).map((ball) => ({
        key: getThrowBallKey(ball),
        label: formatThrowBall(ball),
        src: ballImageUrl(findBall(ball, known)),
      }));
      if (throwTracked) {
        const throws = countThrowsByBall(game.frames ?? []);
        balls.sort((a, b) => (throws.get(b.key) ?? 0) - (throws.get(a.key) ?? 0));
      }

      const bowlerId = getGameBowlerId(game, defaultBowlerId);
      vms[game.gameId] = {
        bowlerId,
        hasArsenal: hasArsenal(bowlerId),
        names,
        text: balls.length > 0 ? balls.map((ball) => ball.label).join(', ') : 'None',
        balls,
        thumbs: balls.slice(0, ROW_BALL_THUMBS),
        moreThumbs: Math.max(balls.length - ROW_BALL_THUMBS, 0),
        throwTracked,
        throwSummary: throwTracked ? throwBallSummary(game.frames ?? []) : '',
      };
    }
    return vms;
  });

  gameNumberMap = computed(() => {
    const allGames = this.sortedGames();
    const total = allGames.length;
    const map = new Map<string, number>();
    allGames.forEach((game, idx) => map.set(game.gameId, total - idx));
    return map;
  });

  // One pass over the (date-sorted) visible games producing the rows the template renders:
  // month dividers, standalone games, and multi-game series (adjacent games sharing a
  // seriesId) with their combined total and average.
  displayRows = computed<DisplayRow[]>(() => {
    const games = this.showingGames();
    const numbers = this.gameNumberMap();
    const onLeaguePage = this.isLeaguePage();
    const rows: DisplayRow[] = [];

    const getMonthKey = (timestamp: number) => {
      const d = new Date(timestamp);
      return `${d.getFullYear()}-${d.getMonth()}`;
    };

    const monthCounts = new Map<string, number>();
    const monthTotals = new Map<string, number>();
    for (const game of games) {
      const key = getMonthKey(game.date);
      monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
      monthTotals.set(key, (monthTotals.get(key) || 0) + game.totalScore);
    }

    let currentMonthKey = '';
    let i = 0;
    while (i < games.length) {
      const game = games[i];

      const monthKey = getMonthKey(game.date);
      if (monthKey !== currentMonthKey) {
        currentMonthKey = monthKey;
        const count = monthCounts.get(monthKey) || 0;
        rows.push({
          kind: 'month',
          id: `month-${monthKey}`,
          name: new Date(game.date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
          count,
          avg: count ? Math.round((monthTotals.get(monthKey) || 0) / count) : 0,
        });
      }

      if (game.seriesId) {
        let j = i;
        while (j < games.length && games[j].seriesId === game.seriesId) j++;

        if (j - i > 1) {
          // Chronological inside the series block (#1 first), unlike the newest-first outer list.
          const run = games.slice(i, j).reverse();
          const total = run.reduce((sum, g) => sum + g.totalScore, 0);
          rows.push({
            kind: 'series',
            id: `series-${run[0].gameId}`,
            games: run,
            count: run.length,
            total,
            avg: Math.round(total / run.length),
            firstNumber: numbers.get(run[0].gameId) ?? 0,
            lastNumber: numbers.get(run[run.length - 1].gameId) ?? 0,
          });
          i = j;
          continue;
        }
      }

      const number = numbers.get(game.gameId) ?? 0;
      rows.push({
        kind: 'single',
        id: game.gameId,
        game,
        title: onLeaguePage ? `Game ${number}` : game.league || 'Practice',
        meta: game.patterns && game.patterns.length > 0 ? game.patterns.join(', ') : '',
        numberTag: onLeaguePage ? '' : `#${number}`,
      });
      i++;
    }

    return rows;
  });

  /** Bumped when an edit changes a game's balls or bowler in place, which no signal would otherwise see. */
  private readonly gameEditVersion = signal(0);

  // Pagination state
  public loadedCount = signal(0);
  public presentingElement?: HTMLElement;

  // Series header editing: league and patterns stay a draft until Save. Changing them in the store right
  // away would move the series out of a league's list or a filtered history while it's being edited.
  seriesDraft = signal<{ rowId: string; league: string; patterns: string[]; bowlerId: string } | null>(null);
  editingSeriesId = computed(() => this.seriesDraft()?.rowId ?? null);
  seriesDraftBowlerName = computed(() => this.bowlersStore.getBowlerName(this.seriesDraft()?.bowlerId));

  // Accordion open state per game before editing started, restored when editing ends
  private editAccordionWasOpen = new Map<string, boolean>();

  // Config
  patternTypeaheadConfig: TypeaheadConfig<Partial<Pattern>> = this.typeaheadConfigService.partialPattern;
  ballTypeaheadConfig: TypeaheadConfig<Ball> = this.typeaheadConfigService.ball;
  ballPlaceholder = BALL_PLACEHOLDER_IMAGE;

  enterAnimation = alertEnterAnimation;
  leaveAnimation = alertLeaveAnimation;

  constructor() {
    addIcons({
      trashOutline,
      createOutline,
      shareOutline,
      bowlingBallOutline,
      gridOutline,
      documentTextOutline,
      trophyOutline,
      cloudUploadOutline,
      cloudDownloadOutline,
      filterOutline,
      layersOutline,
      chevronExpandOutline,
      personCircleOutline,
    });
  }

  ngOnInit(): void {
    this.loadedCount.set(this.initialBatchSize());

    this.presentingElement = getPresentingElement() ?? undefined;
  }

  // PAGINATION
  loadMoreGames(event: InfiniteScrollCustomEvent): void {
    setTimeout(() => {
      this.loadedCount.update((count) => count + this.batchSize());
      event.target.complete();
    }, 50);
  }

  // ACCORDION
  private isAccordionOpen(accordionId: string): boolean {
    const value = this.accordionGroup().value;
    return Array.isArray(value) ? value.includes(accordionId) : value === accordionId;
  }

  private openAccordion(accordionId: string): void {
    if (this.isAccordionOpen(accordionId)) return;
    const value = this.accordionGroup().value;
    const open = Array.isArray(value) ? value : value ? [value] : [];
    this.accordionGroup().value = [...open, accordionId];
  }

  private closeAccordion(accordionId: string): void {
    const value = this.accordionGroup().value;
    const open = Array.isArray(value) ? value : value ? [value] : [];
    this.accordionGroup().value = open.filter((id) => id !== accordionId);
  }

  // NAVIGATION
  navigateToBallsPage(balls: string[]): void {
    const searchQuery = balls.join(', ');
    if (this.isLeaguePage()) this.modalCtrl.dismiss();
    this.router.navigate(['tabs/balls'], { queryParams: { search: searchQuery } });
  }

  // DELETE
  async deleteGame(gameId: string): Promise<void> {
    this.hapticService.vibrate(ImpactStyle.Heavy);
    const alert = await this.alertController.create({
      header: 'Confirm Deletion',
      message: 'Are you sure you want to delete this game?',
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          handler: async () => {
            try {
              await this.gamesStore.deleteGame(gameId);
              this.toastService.showToast(TOAST_MESSAGES.gameDeleteSuccess, 'remove-outline');
            } catch (error) {
              console.error('Error deleting game:', error);
              this.toastService.showToast(TOAST_MESSAGES.gameDeleteError, 'bug', true);
            }
          },
        },
      ],
    });
    await alert.present();
  }

  async deleteSeries(row: SeriesRow): Promise<void> {
    this.hapticService.vibrate(ImpactStyle.Heavy);
    const seriesId = row.games[0].seriesId;
    const seriesGames = this.gamesStore.games().filter((g) => g.seriesId === seriesId);
    const alert = await this.alertController.create({
      header: 'Confirm Deletion',
      message: `Are you sure you want to delete this series and its ${seriesGames.length} games?`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Delete',
          handler: async () => {
            try {
              for (const game of seriesGames) {
                await this.gamesStore.deleteGame(game.gameId);
              }
              this.toastService.showToast(TOAST_MESSAGES.seriesDeleteSuccess, 'remove-outline');
            } catch (error) {
              console.error('Error deleting series:', error);
              this.toastService.showToast(TOAST_MESSAGES.seriesDeleteError, 'bug', true);
            }
          },
        },
      ],
    });
    await alert.present();
  }

  // SHARE
  async takeScreenshotAndShare(game: Game): Promise<void> {
    this.delayedClose().markVisible(game.gameId);

    const accordion = document.getElementById(game.gameId);
    if (!accordion) {
      console.error('Accordion not found');
      return;
    }

    await new Promise((r) => setTimeout(r, 30));

    const scoreTemplate = accordion.querySelector('.grid-container') as HTMLElement;
    if (!scoreTemplate) {
      console.error('Score template not found');
      return;
    }

    const previousValue = this.accordionGroup().value;
    if (!this.isAccordionOpen(game.gameId)) this.openAccordion(game.gameId);

    try {
      await this.shareService.shareGame(game, scoreTemplate);
    } finally {
      this.accordionGroup().value = previousValue;
      this.delayedClose().clear(game.gameId);
    }
  }

  // EDIT
  saveOriginalStateAndEnableEdit(game: Game): void {
    if (!this.editService.isEditMode(game.gameId)) {
      this.editAccordionWasOpen.set(game.gameId, this.isAccordionOpen(game.gameId));
      this.editService.startEdit(game);
      this.openAccordion(game.gameId);
      this.delayedClose().markVisible(game.gameId);
    } else {
      this.cancelEdit(game);
    }
  }

  cancelEdit(game: Game): void {
    this.editService.cancelEdit(game);
    this.gameEditVersion.update((v) => v + 1);
    this.restoreAccordionAfterEdit(game.gameId);
  }

  async saveEdit(game: Game): Promise<void> {
    if (!(await this.confirmSeriesChange(game))) return;
    const success = await this.editService.saveEdit(game);
    if (!success) return;

    this.restoreAccordionAfterEdit(game.gameId);
  }

  // Editing always opens the accordion; afterwards it returns to its pre-edit state.
  private restoreAccordionAfterEdit(gameId: string): void {
    const wasOpen = this.editAccordionWasOpen.get(gameId) ?? false;
    this.editAccordionWasOpen.delete(gameId);

    if (!wasOpen) {
      this.closeAccordion(gameId);
      this.delayedClose().clear(gameId);
    }
  }

  // EDIT INPUT
  onEditThrowInput(event: { frameIndex: number; throwIndex: number; value: string }, game: Game): void {
    const result = this.editService.handleThrowInput(event, game);

    if (result === 'invalid') {
      const grid = this.gameComponents().find((g) => g.game()?.gameId === game.gameId);
      grid?.handleInvalidInput(event.frameIndex, event.throwIndex);
      return;
    }

    if (result === 'recorded') {
      const grid = this.gameComponents().find((g) => g.game()?.gameId === game.gameId);
      grid?.focusNextInput(event.frameIndex, event.throwIndex);
    }
  }

  // PIN MODE
  onScoreCellClick(game: Game, frameIndex: number, throwIndex: number): void {
    this.editService.selectCell(game, frameIndex, throwIndex);
  }

  onPinThrowConfirmed(event: { pinsKnockedDown: number[] }, game: Game): void {
    this.editService.confirmPinThrow(event.pinsKnockedDown ?? [], game);
  }

  handlePinUndoRequested(game: Game): void {
    this.editService.undoPinThrow(game);
  }

  getPinsLeftStandingForEditedGame(game: Game): number[] {
    return this.editService.getPinsLeftStanding(game);
  }

  canRecordStrike(game: Game): boolean {
    return this.editService.canRecordStrike(game);
  }

  canRecordSpare(game: Game): boolean {
    return this.editService.canRecordSpare(game);
  }

  canUndoForPinMode(game: Game): boolean {
    return this.editService.canUndoPinThrow(game);
  }

  // BALLS / SERIES
  async onBallAdd(selected: Ball[], game: Game, modal: IonModal) {
    // picked balls may come from an API search, so keep them resolvable offline
    void this.ballsStore.rememberBalls(selected);
    const applied = await this.onBallSelect(
      selected.map((b) => ({ name: b.ball_name, weight: b.core_weight })),
      game,
      modal,
    );
    if (applied) this.saveBallToArsenal(selected, this.ballVms()[game.gameId].bowlerId);
  }

  async onBallSelect(selectedBalls: ThrowBall[], game: Game, modal: IonModal): Promise<boolean> {
    modal.dismiss();
    if (!(await this.confirmReplaceThrowBalls(game))) return false;

    this.editService.clearThrowBalls(game);
    game.balls = selectedBalls;
    game.ballTracking = 'game';
    this.gameEditVersion.update((v) => v + 1);
    return true;
  }

  onThrowBallChange(event: { frameIndex: number; throwIndex: number; ball: ThrowBall | undefined }, game: Game): void {
    this.editService.setThrowBall(game, event.frameIndex, event.throwIndex, event.ball);
    game.ballTracking = 'throw';
    this.gameEditVersion.update((v) => v + 1);
  }

  // SERIES HEADER EDIT
  toggleSeriesEdit(row: SeriesRow): void {
    if (this.editingSeriesId() === row.id) {
      this.cancelSeriesEdit();
      return;
    }
    const lead = row.games[0];
    this.seriesDraft.set({
      rowId: row.id,
      league: lead.league ?? '',
      patterns: [...lead.patterns],
      bowlerId: getGameBowlerId(lead, this.bowlersStore.defaultBowlerId()),
    });
  }

  cancelSeriesEdit(): void {
    this.seriesDraft.set(null);
  }

  async saveSeriesEdit(row: SeriesRow): Promise<void> {
    const draft = this.seriesDraft();
    if (draft?.rowId !== row.id) return;
    await this.editService.saveSeriesFields(row.games[0], draft.league, draft.patterns, draft.bowlerId);
    this.seriesDraft.set(null);
  }

  onSeriesLeagueChanged(league: string): void {
    this.seriesDraft.update((draft) => draft && { ...draft, league });
  }

  onSeriesPatternsChanged(patterns: string[]): void {
    this.seriesDraft.update((draft) => draft && { ...draft, patterns });
  }

  // LEAGUE
  // Only on the game being edited: Save writes it, to the rest of its series too.
  onEditLeagueChanged(game: Game, league: string): void {
    game.league = league;
  }

  /** Reassigns the edited game to another bowler. */
  openBowlerEdit(game: Game): Promise<void> {
    return this.pickBowler(getGameBowlerId(game, this.bowlersStore.defaultBowlerId()), (bowlerId) => this.onEditBowlerChanged(game, bowlerId));
  }

  /** Reassigns the edited series to another bowler, once it's saved. */
  async openSeriesBowlerEdit(): Promise<void> {
    const draft = this.seriesDraft();
    if (!draft) return;
    await this.pickBowler(draft.bowlerId, (bowlerId) => this.seriesDraft.update((current) => current && { ...current, bowlerId }));
  }

  private async pickBowler(currentBowlerId: string, onPick: (bowlerId: string) => void): Promise<void> {
    const alert = await this.alertController.create({
      header: 'Bowler',
      inputs: this.bowlersStore.bowlers().map((bowler) => ({
        name: 'bowler',
        type: 'radio' as const,
        label: bowler.name,
        value: bowler.bowlerId,
        checked: bowler.bowlerId === currentBowlerId,
      })),
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        {
          text: 'Select',
          handler: (bowlerId: string) => {
            if (bowlerId) {
              onPick(bowlerId);
            }
          },
        },
      ],
    });
    await alert.present();
  }

  private onEditBowlerChanged(game: Game, bowlerId: string): void {
    game.bowlerId = bowlerId;
    this.gameEditVersion.update((v) => v + 1);
  }

  // HELPERS
  isGameValid(game: Game): boolean {
    return isGameValid(game);
  }

  parseIntValue(value: string): number {
    return this.utilsService.parseIntValue(value) as number;
  }

  private async saveBallToArsenal(balls: Ball[], bowlerId: string): Promise<void> {
    const failed = await this.ballsStore.saveBallsToArsenal(balls, bowlerId);
    const saved = balls.filter((b) => !failed.includes(b));

    if (saved.length) {
      this.toastService.showToast(`Balls added to arsenal: ${saved.map((b) => b.ball_name).join(', ')}`, 'checkmark-outline');
    }
    if (failed.length) {
      this.toastService.showToast(`Failed to add: ${failed.map((b) => b.ball_name).join(', ')}.`, 'bug', true);
    }
  }

  /**
   * A series game shown on its own (when a filter hides the rest of its series) can have its league or
   * patterns changed, and those belong to the whole series. Asks first, so the other games aren't
   * changed unnoticed.
   */
  private async confirmSeriesChange(game: Game): Promise<boolean> {
    const changed = this.editService.changedSeriesFields(game);
    if (changed.length === 0) return true;

    const count = this.gamesStore.games().filter((g) => g.seriesId === game.seriesId).length;
    const fields = changed.join(' and ');
    const alert = await this.alertController.create({
      header: 'Change the whole series?',
      message: `This game is part of a ${count}-game series. The new ${fields} will apply to all ${count} games.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Change series', role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }

  /**
   * One selection for the whole game replaces the balls recorded per throw. Asks first when
   * there are any, so they are never dropped silently.
   */
  private async confirmReplaceThrowBalls(game: Game): Promise<boolean> {
    const throwCount = this.editService.countThrowBalls(game);
    if (throwCount === 0) return true;

    const alert = await this.alertController.create({
      header: 'Use one ball selection for this game?',
      message: `The balls picked for ${throwCount} ${throwCount === 1 ? 'throw' : 'throws'} will be removed.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Replace', role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }
}

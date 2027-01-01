import { ChangeDetectionStrategy, Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import {
  AlertController,
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonText,
  IonTextarea,
  IonTitle,
  IonToggle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, trashOutline } from 'ionicons/icons';

import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { HandicapRule, League, LeagueType, Season } from 'src/app/core/models/league.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { LeagueDialogService } from 'src/app/core/services/league-dialog/league-dialog.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { normalizeHandicap } from 'src/app/core/utils/league-utils/handicap.utils';
import {
  defaultSeasonName,
  fromDateInput,
  isInRange,
  isReservedLeagueName,
  newSeasonId,
  nextSeasonDraft,
  parseNumber,
  seasonEndError,
  seasonRanges,
  sortSeasons,
  toDateInput,
  withNewSeason,
} from 'src/app/core/utils/league-utils/league.utils';

type HandicapField = 'basis' | 'percentage' | 'max' | 'startingAverage';

/** A season as it is being edited: start and end are values of date inputs, the end empty when there is none. */
interface SeasonDraft {
  id: string;
  name: string;
  start: string;
  end: string;
  handicap: HandicapDraft;
}

/** A handicap rule as typed; the values stay while it's switched off. */
type HandicapDraft = Record<HandicapField, string> & { enabled: boolean };

const NO_HANDICAP: HandicapDraft = { enabled: false, basis: '220', percentage: '90', max: '', startingAverage: '' };

function toHandicapDraft(rule: HandicapRule | undefined): HandicapDraft {
  if (!rule) return NO_HANDICAP;
  const text = (value?: number) => (value === undefined ? '' : `${value}`);
  return {
    enabled: true,
    basis: text(rule.basis),
    percentage: text(rule.percentage),
    max: text(rule.max),
    startingAverage: text(rule.startingAverage),
  };
}

function toHandicapRule(draft: HandicapDraft): HandicapRule | undefined {
  if (!draft.enabled) return undefined;
  return normalizeHandicap({
    basis: parseNumber(draft.basis),
    percentage: parseNumber(draft.percentage),
    max: parseNumber(draft.max),
    startingAverage: parseNumber(draft.startingAverage),
  });
}

function handicapError({ enabled, basis, percentage, max, startingAverage }: HandicapDraft): string | null {
  if (!enabled) return null;
  if (!(parseNumber(basis)! > 0)) return 'Enter the handicap basis, e.g. 220.';
  const percent = parseNumber(percentage);
  if (!(percent! > 0) || percent! > 100) return 'Enter the handicap percentage, 1 to 100.';
  if ([max, startingAverage].some((value) => value.trim() && !(parseNumber(value)! >= 0))) return 'Max and starting average must be numbers.';
  return null;
}

/**
 * Creates or edits a league or tournament: name, type and, for leagues, its seasons. Opened with
 * `newSeason`, it starts with a new season added, ready to save. Saves itself and dismisses with
 * the saved or merged league (role 'confirm'), or with role 'delete' and the league its games are in
 * now (an empty name for none) when the league was deleted.
 */
@Component({
  selector: 'app-league-form',
  imports: [
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonItemOption,
    IonItemOptions,
    IonItemSliding,
    IonLabel,
    IonList,
    IonNote,
    IonSegment,
    IonSegmentButton,
    IonSelect,
    IonSelectOption,
    IonText,
    IonTextarea,
    IonTitle,
    IonToggle,
    IonToolbar,
  ],
  templateUrl: './league-form.component.html',
  styleUrl: './league-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeagueFormComponent implements OnInit {
  readonly #modalCtrl = inject(ModalController);
  readonly #alertCtrl = inject(AlertController);

  readonly #leaguesStore = inject(LeaguesStore);
  readonly #gamesStore = inject(GamesStore);
  readonly #appFacade = inject(AppFacade);
  readonly #toastService = inject(ToastService);
  readonly #analyticsService = inject(AnalyticsService);
  readonly #leagueDialogService = inject(LeagueDialogService);
  // plain inputs: ModalController hands componentProps over by assigning them
  @Input() league?: League;
  @Input() newSeason = false;
  /** Name to start a new event with, e.g. what was typed in the league picker. */
  @Input() suggestedName = '';

  readonly isEdit = computed(() => !!this.league);
  readonly #leagueGames = computed(() => {
    const name = this.league?.name;
    return name ? this.#gamesStore.games().filter((game) => game.league === name) : [];
  });
  /** Games each season would have with the seasons as entered, by season id. */
  readonly seasonGameCounts = computed(() => {
    const ranges = seasonRanges(this.#draftLeague());
    const games = this.#leagueGames();
    return Object.fromEntries(ranges.map((range) => [range.season.id, games.filter((game) => isInRange(game.date, range)).length])) as Record<
      string,
      number | undefined
    >;
  });
  /** Games no season covers with the seasons as entered. */
  readonly gamesWithoutSeason = computed(() => {
    const counts = Object.values(this.seasonGameCounts());
    return counts.length > 0 ? counts.reduce<number>((rest, count) => rest - (count ?? 0), this.#leagueGames().length) : 0;
  });
  readonly type = signal<LeagueType>('league');

  /** Newest first, the way they are listed. */
  readonly seasons = signal<SeasonDraft[]>([]);
  readonly #handicapSeasonId = signal<string | null>(null);

  /** The season whose handicap is shown, the newest unless another is picked; none when the event has no seasons. */
  readonly handicapSeason = computed(() => {
    if (this.type() === 'tournament') return undefined;
    return this.seasons().find((season) => season.id === this.#handicapSeasonId()) ?? this.seasons()[0];
  });
  /** The rule of a tournament or a league without seasons; with seasons, each has its own. */
  readonly #eventHandicap = signal<HandicapDraft>(NO_HANDICAP);
  /** The handicap shown, as typed. */
  readonly handicap = computed(() => this.handicapSeason()?.handicap ?? this.#eventHandicap());
  readonly name = signal('');
  readonly error = computed(() => {
    const name = this.name().trim();
    if (!name) return 'Enter a name.';
    const taken = this.#leaguesStore.leagues().some((other) => other !== this.league?.name && other.toLowerCase() === name.toLowerCase());
    if (taken) return 'An event with this name already exists.';
    if (isReservedLeagueName(name)) return `An event can't be named "${name}".`;
    if (this.type() === 'league') {
      const starts = this.seasons().map((season) => fromDateInput(season.start));
      if (starts.some((start) => start === undefined)) return 'Every season needs a start date.';
      if (new Set(starts).size !== starts.length) return "Two seasons can't start on the same day.";
      const endError = seasonEndError(this.#draftLeague().seasons);
      if (endError) return endError;
    }
    if (!this.handicapSeason()) return handicapError(this.#eventHandicap());
    for (const season of this.seasons()) {
      const error = handicapError(season.handicap);
      // the season can be another one than the one shown
      if (error) return this.seasons().length > 1 ? `${season.name.trim() || season.start}: ${error}` : error;
    }
    return null;
  });
  /** What keeps the event from being saved, except a missing name, which the disabled Save already shows. */
  readonly footerError = computed(() => (this.name().trim() ? this.error() : null));
  readonly canMerge = computed(
    () => this.isEdit() && this.type() === 'league' && this.#leagueDialogService.mergeTargets(this.league!.name).length > 0,
  );
  /** The league as the form opened, to tell whether something was changed. */
  readonly #unchanged = signal('');
  /** Merging takes the league as it's saved, so changes made here would be lost. */
  readonly hasChanges = computed(() => JSON.stringify(this.#draftLeague()) !== this.#unchanged());
  readonly finished = signal(false);
  readonly sanctioned = signal(false);
  readonly note = signal('');
  readonly saving = signal(false);

  constructor() {
    addIcons({ addOutline, trashOutline });
  }

  ngOnInit(): void {
    const league = this.league;
    if (league) {
      this.name.set(league.name);
      this.type.set(league.type);
      this.seasons.set(this.#toDrafts(league.seasons));
      this.finished.set(!!league.finished);
      this.sanctioned.set(!!league.sanctioned);
      this.note.set(league.note ?? '');
      this.#eventHandicap.set(toHandicapDraft(league.handicap));
    } else {
      this.name.set(this.suggestedName.trim());
      // most leagues are tracked by season: start with one beginning today
      this.seasons.set(this.#toDrafts([{ id: newSeasonId(), ...nextSeasonDraft() }]));
    }
    this.#unchanged.set(JSON.stringify(this.#draftLeague()));
    if (this.newSeason) this.startNewSeason();
  }

  setName(event: CustomEvent): void {
    this.name.set(String(event.detail.value ?? ''));
  }

  setType(event: CustomEvent): void {
    const type = event.detail.value === 'tournament' ? 'tournament' : 'league';
    // a tournament has no seasons: it goes on with the handicap shown
    if (type === 'tournament') this.#eventHandicap.set(this.handicap());
    this.type.set(type);
  }

  setToggle(field: 'finished' | 'sanctioned', event: CustomEvent): void {
    this[field].set(!!event.detail.checked);
  }

  setNote(event: CustomEvent): void {
    this.note.set(String(event.detail.value ?? ''));
  }

  setHandicapSeason(event: CustomEvent): void {
    this.#handicapSeasonId.set(event.detail.value);
  }

  toggleHandicap(event: CustomEvent): void {
    this.#updateHandicap({ enabled: !!event.detail.checked });
  }

  setHandicap(field: HandicapField, event: CustomEvent): void {
    this.#updateHandicap({ [field]: String(event.detail.value ?? '') });
  }

  setSeason(id: string, field: 'name' | 'start' | 'end', event: CustomEvent): void {
    const value = String(event.detail.value ?? '');
    this.seasons.update((seasons) => seasons.map((season) => (season.id === id ? { ...season, [field]: value } : season)));
  }

  /**
   * Adds a season starting today, with the handicap of the one before. A league without seasons also
   * gets one for the games already played.
   */
  startNewSeason(): void {
    const firstGame = this.#leagueGames().reduce<number | undefined>(
      (first, game) => (first === undefined ? game.date : Math.min(first, game.date)),
      undefined,
    );
    const updated = withNewSeason(this.#draftLeague(), nextSeasonDraft(), firstGame);
    const current = this.seasons();
    const handicap = current[0]?.handicap ?? this.#eventHandicap();
    const added = this.#toDrafts(updated.seasons)
      .filter((season) => !current.some((existing) => existing.id === season.id))
      .map((season) => ({ ...season, handicap }));
    // date input values sort like the dates
    this.seasons.set([...added, ...current].sort((a, b) => b.start.localeCompare(a.start)));
    this.#handicapSeasonId.set(added[0].id);
  }

  removeSeason(id: string): void {
    // without seasons the league goes on with the handicap of its last one
    if (this.seasons().length === 1) this.#eventHandicap.set(this.seasons()[0].handicap);
    this.seasons.update((seasons) => seasons.filter((season) => season.id !== id));
  }

  cancel(): void {
    void this.#modalCtrl.dismiss(null, 'cancel');
  }

  async save(): Promise<void> {
    if (this.error() || this.saving()) return;
    const previous = this.league;
    const league: League = { ...this.#draftLeague(), createdAt: previous?.createdAt || Date.now() };
    if (previous?.seasons.length && league.type === 'tournament' && !(await this.#confirmLosingSeasons(previous))) return;
    this.saving.set(true);
    try {
      if (previous) {
        await this.#appFacade.updateLeague(league, previous.name);
        this.#toastService.showToast(TOAST_MESSAGES.leagueEditSuccess, 'checkmark-outline');
      } else {
        await this.#leaguesStore.addLeague(league);
        this.#toastService.showToast(TOAST_MESSAGES.leagueSaveSuccess, 'add');
        void this.#analyticsService.trackLeagueCreated({ name: league.name });
      }
      await this.#modalCtrl.dismiss(league, 'confirm');
    } catch (error) {
      console.error('Error saving league:', error);
      this.#toastService.showToast(previous ? TOAST_MESSAGES.leagueEditError : TOAST_MESSAGES.leagueSaveError, 'bug', true);
    } finally {
      this.saving.set(false);
    }
  }

  async delete(): Promise<void> {
    const league = this.league;
    if (!league) return;
    const movedTo = await this.#leagueDialogService.deleteLeague(league.name);
    if (movedTo) await this.#modalCtrl.dismiss(movedTo, 'delete');
  }

  /** Merges this league into another one, which takes its place. */
  async merge(): Promise<void> {
    const league = this.league;
    if (!league || this.hasChanges()) return;
    const merged = await this.#leagueDialogService.mergeLeague(league);
    if (merged) await this.#modalCtrl.dismiss(merged, 'confirm');
  }

  /** Tournaments have no seasons, so a league turned into one loses its own. */
  async #confirmLosingSeasons(league: League): Promise<boolean> {
    const count = league.seasons.length === 1 ? '1 season' : `${league.seasons.length} seasons`;
    const alert = await this.#alertCtrl.create({
      header: 'Change to tournament?',
      message: `Tournaments have no seasons. "${league.name}" loses its ${count}, and all its games count together.`,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: 'Change', role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'destructive';
  }

  #updateHandicap(changes: Partial<HandicapDraft>): void {
    const id = this.handicapSeason()?.id;
    if (!id) {
      this.#eventHandicap.update((handicap) => ({ ...handicap, ...changes }));
      return;
    }
    this.seasons.update((seasons) =>
      seasons.map((season) => (season.id === id ? { ...season, handicap: { ...season.handicap, ...changes } } : season)),
    );
  }

  /** The league as entered; seasons only count for leagues, and unnamed ones are named after their start. */
  #draftLeague(): League {
    const seasons: Season[] =
      this.type() === 'tournament'
        ? []
        : this.seasons().flatMap((draft) => {
            const start = fromDateInput(draft.start);
            if (start === undefined) return [];
            const end = fromDateInput(draft.end);
            const handicap = toHandicapRule(draft.handicap);
            const name = draft.name.trim() || defaultSeasonName(start);
            return [{ id: draft.id, name, start, ...(end !== undefined && { end }), ...(handicap && { handicap }) }];
          });
    const league: League = { name: this.name().trim(), type: this.type(), seasons: sortSeasons(seasons), createdAt: this.league?.createdAt ?? 0 };
    if (this.finished()) league.finished = true;
    if (this.sanctioned()) league.sanctioned = true;
    if (this.note().trim()) league.note = this.note().trim();
    const handicap = seasons.length === 0 ? toHandicapRule(this.#eventHandicap()) : undefined;
    if (handicap) league.handicap = handicap;
    return league;
  }

  #toDrafts(seasons: Season[]): SeasonDraft[] {
    return sortSeasons(seasons)
      .reverse()
      .map((season) => ({
        id: season.id,
        name: season.name,
        start: toDateInput(season.start),
        end: season.end === undefined ? '' : toDateInput(season.end),
        handicap: toHandicapDraft(season.handicap),
      }));
  }
}

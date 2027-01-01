import { inject, Injectable } from '@angular/core';
import { AlertController } from '@ionic/angular';

import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { League } from 'src/app/core/models/league.model';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { mergeLeagues } from 'src/app/core/utils/league-utils/league-merge.utils';

/** Asks before leagues are deleted or merged, does it and reports the result; shared by every place offering it. */
@Injectable({ providedIn: 'root' })
export class LeagueDialogService {
  readonly #alertCtrl = inject(AlertController);
  readonly #appFacade = inject(AppFacade);
  readonly #gamesStore = inject(GamesStore);
  readonly #leaguesStore = inject(LeaguesStore);
  readonly #toastService = inject(ToastService);

  /**
   * Deletes a league after asking, when it has games, what happens to them. Returns the league to go on
   * with (an empty name for none, also when the games were kept as they are), or null when nothing was deleted.
   */
  async deleteLeague(name: string): Promise<{ name: string } | null> {
    const count = this.#countGames(name);
    const moveTo = count > 0 ? await this.#askAboutGames(name, count) : await this.#confirmDeletion(name);
    if (moveTo === null) return null;
    try {
      await this.#appFacade.deleteLeague(name, moveTo);
      this.#toastService.showToast(TOAST_MESSAGES.leagueDeleteSuccess, 'remove-outline');
      return { name: moveTo ?? '' };
    } catch (error) {
      console.error('Error deleting league:', error);
      this.#toastService.showToast(TOAST_MESSAGES.leagueDeleteError, 'bug', true);
      return null;
    }
  }

  /** Leagues another one can be merged into. Tournaments have no seasons, so they can't take part. */
  mergeTargets(name: string): string[] {
    return this.#leaguesStore
      .leagueList()
      .filter((league) => league.type === 'league' && league.name !== name)
      .map((league) => league.name);
  }

  /** Merges a league into one the user picks, after showing what comes out. Returns the merged league, or null. */
  async mergeLeague(source: League): Promise<League | null> {
    const targetName = await this.#pickEvent(`Merge "${source.name}" into`, 'Next', this.mergeTargets(source.name));
    const target = this.#leaguesStore.getLeague(targetName ?? undefined);
    if (!target || !(await this.#confirmMerge(source, target))) return null;
    try {
      const merged = await this.#appFacade.mergeLeague(source.name, target.name);
      this.#toastService.showToast(TOAST_MESSAGES.leagueMergeSuccess, 'checkmark-outline');
      return merged;
    } catch (error) {
      console.error('Error merging leagues:', error);
      this.#toastService.showToast(TOAST_MESSAGES.leagueMergeError, 'bug', true);
      return null;
    }
  }

  /** '' to move the games to practice, a league's name to move them there, undefined to keep them as they are, null when cancelled. */
  async #askAboutGames(name: string, count: number): Promise<string | undefined | null> {
    const others = this.#leaguesStore.leagues().filter((league) => league !== name);
    // for a league only known from its games, keeping them would change nothing
    const canKeep = !!this.#leaguesStore.getLeague(name);
    const keepNote = canKeep ? ` Games kept as they are still show under "${name}".` : '';
    const alert = await this.#alertCtrl.create({
      header: 'Delete event?',
      message: `"${name}" has ${gamesText(count)}. What should happen to ${count === 1 ? 'it' : 'them'}?${keepNote}`,
      buttons: [
        { text: 'Move to practice', role: 'practice' },
        ...(others.length > 0 ? [{ text: 'Move to another event', role: 'move' }] : []),
        ...(canKeep ? [{ text: 'Keep as they are', role: 'keep' }] : []),
        { text: 'Cancel', role: 'cancel' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role === 'practice') return '';
    if (role === 'keep') return undefined;
    return role === 'move' ? this.#pickEvent('Move games to', 'Move and delete', others) : null;
  }

  /** '' (no games to move) when confirmed, null when cancelled. */
  async #confirmDeletion(name: string): Promise<'' | null> {
    const hasSeasons = !!this.#leaguesStore.getLeague(name)?.seasons.length;
    const isConfirmed = await this.#confirm('Delete event?', `"${name}" ${hasSeasons ? 'and its seasons are' : 'is'} removed.`, 'Delete');
    return isConfirmed ? '' : null;
  }

  async #confirmMerge(source: League, target: League): Promise<boolean> {
    const { league, regroupedGames } = mergeLeagues(source, target, this.#gamesStore.games());
    const count = this.#countGames(source.name);
    const moved = count > 0 ? `${gamesText(count)} of "${source.name}" will move to "${target.name}". ` : '';
    const parts = [`${moved}"${source.name}" will be removed. This can't be undone.`];
    if (league.seasons.length > 0) parts.push(`Seasons afterwards: ${league.seasons.map((season) => season.name).join(', ')}.`);
    if (regroupedGames > 0) {
      parts.push(
        `The dates overlap: ${gamesText(regroupedGames)} will change season, because games count toward the season running on their day. Their handicap can change too.`,
      );
    }
    return this.#confirm('Merge leagues?', parts.join('<br><br>'), regroupedGames > 0 ? 'Merge anyway' : 'Merge');
  }

  async #confirm(header: string, message: string, action: string): Promise<boolean> {
    const alert = await this.#alertCtrl.create({
      header,
      message,
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: action, role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'destructive';
  }

  async #pickEvent(header: string, action: string, names: string[]): Promise<string | null> {
    const alert = await this.#alertCtrl.create({
      header,
      inputs: names.map((name, index) => ({ type: 'radio' as const, label: name, value: name, checked: index === 0 })),
      buttons: [
        { text: 'Cancel', role: 'cancel' },
        { text: action, role: 'confirm' },
      ],
    });
    await alert.present();
    const { data, role } = await alert.onDidDismiss<{ values?: string }>();
    return role === 'confirm' ? (data?.values ?? null) : null;
  }

  #countGames(name: string): number {
    return this.#gamesStore.games().filter((game) => game.league === name).length;
  }
}

function gamesText(count: number): string {
  return count === 1 ? '1 game' : `${count} games`;
}

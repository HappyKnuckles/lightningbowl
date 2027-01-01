import { Injectable } from '@angular/core';
import { Game } from 'src/app/core/models/game.model';
import { League } from 'src/app/core/models/league.model';
import { mergeLeagues } from 'src/app/core/utils/league-utils/league-merge.utils';
import { createLeague } from 'src/app/core/utils/league-utils/league.utils';
import { renameRecentLeague } from 'src/app/core/utils/league-utils/recent-leagues.utils';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { HiddenLeagueSelectionService } from 'src/app/core/services/hidden-league/hidden-league.service';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { BallsStore } from './balls.store';
import { GamesStore } from './games.store';
import { LeaguesStore } from './leagues.store';
import { PatternsStore } from './patterns.store';
import { SettingsStore } from './settings.store';

@Injectable({ providedIn: 'root' })
export class AppFacade {
  #initPromise: Promise<void> | null = null;

  constructor(
    private storageRepository: StorageRepository,
    private gamesStore: GamesStore,
    private ballsStore: BallsStore,
    private patternsStore: PatternsStore,
    private leaguesStore: LeaguesStore,
    private settingsStore: SettingsStore,
    private ballService: BallService,
    private analyticsService: AnalyticsService,
    private gameFilterService: GameFilterService,
    private hiddenLeagueSelectionService: HiddenLeagueSelectionService,
    private gameDraftService: GameDraftService,
  ) {}

  async init(): Promise<void> {
    if (this.#initPromise) {
      return this.#initPromise;
    }

    this.#initPromise = this.runInit();
    return this.#initPromise;
  }

  async loadInitialData(): Promise<void> {
    try {
      this.settingsStore.loadPinInputMode();
      this.settingsStore.loadBallTracking();
      this.settingsStore.loadHandedness();
      const ballData = Promise.all([this.ballsStore.loadBallCache(), this.gamesStore.loadGameHistory(), this.ballsStore.loadArsenal()]).then(() =>
        this.gamesStore.migrateBallWeights(this.ballsStore.arsenal(), this.ballsStore.knownBalls()),
      );
      await Promise.all([
        this.patternsStore.loadPatternCache(),
        ballData,
        this.leaguesStore.loadLeagues(),
        this.settingsStore.loadFit(),
        this.settingsStore.loadLayoutPresets(),
        this.ballService.getBrands(),
        this.ballService.getCores(),
        this.ballService.getCoverstocks(),
        this.ballService.getCoverstockTypes(),
      ]);
      // needs both leagues and games loaded
      await this.leaguesStore.migrateLeaguesOnStart(this.gamesStore.games());
      await this.gamesStore.recordHandicaps().catch((error) => console.error('Error saving handicaps:', error));
      // Make the balls named in games available offline (fetches only unknown names).
      // Then migrate again, so games take the catalog spelling of balls resolved just now.
      void this.ballsStore
        .resolveBallNames(this.gamesStore.games().flatMap((game) => game.balls ?? []))
        .then(() => this.gamesStore.migrateBallWeights(this.ballsStore.arsenal(), this.ballsStore.knownBalls()));
      // Arsenal and favorite balls saved before the ball API get its data (images on its own host) once.
      void this.ballsStore.refreshSavedBalls(true).catch((error) => console.error('Error refreshing saved balls:', error));
    } catch (error) {
      console.error('Error during initial data load:', error);
      throw error;
    }
  }

  /** Renames a league, keeping its type and seasons, and moves its games over. */
  async editLeague(newLeague: string, oldLeague: string): Promise<void> {
    const existing = this.leaguesStore.getLeague(oldLeague) ?? createLeague(oldLeague);
    await this.updateLeague({ ...existing, name: newLeague }, oldLeague);
  }

  /** Saves a league (type, seasons, name). When it was renamed, its games and everything else that refers to it by name follow. */
  async updateLeague(league: League, previousName: string): Promise<void> {
    try {
      // the games bowled so far keep the handicap of the rule before this change
      await this.gamesStore.recordHandicaps();
      await this.leaguesStore.saveLeague(league, previousName);
      if (league.name !== previousName) {
        await this.moveGames(previousName, league.name, true);
        this.gameFilterService.renameLeague(previousName, league.name);
        this.hiddenLeagueSelectionService.renameLeague(previousName, league.name);
        this.gameDraftService.renameLeague(previousName, league.name);
        renameRecentLeague(previousName, league.name);
      }
      await this.gamesStore.clearScratchHandicaps(league);
      await this.gamesStore.recordHandicaps();
      this.analyticsService.trackLeagueEdited();
    } catch (error) {
      console.error('Error editing league:', error);
      throw error;
    }
  }

  /**
   * Merges a league into another one: its seasons are added there, its games move over with the handicap
   * they were bowled with, and it is removed last, so a failure on the way loses nothing.
   */
  async mergeLeague(sourceName: string, targetName: string): Promise<League> {
    try {
      const source = this.leaguesStore.getLeague(sourceName);
      const target = this.leaguesStore.getLeague(targetName);
      if (!source || !target) throw new Error('League not found');
      await this.gamesStore.recordHandicaps();
      const { league } = mergeLeagues(source, target, this.gamesStore.games());
      await this.leaguesStore.saveLeague(league);
      await this.moveGames(sourceName, targetName, true);
      await this.leaguesStore.deleteLeague(sourceName, targetName);
      this.forgetLeague(sourceName, targetName);
      await this.gamesStore.clearScratchHandicaps(league);
      await this.gamesStore.recordHandicaps();
      return league;
    } catch (error) {
      console.error('Error merging leagues:', error);
      throw error;
    }
  }

  /**
   * Deletes a league, never its games: they move to the league `moveTo` ('' for practice), or keep the
   * league's name without it. Games in progress have to go somewhere that exists, so they become practice then.
   */
  async deleteLeague(name: string, moveTo?: string): Promise<void> {
    try {
      if (moveTo !== undefined) {
        // the games of the other league keep the handicap from before more games count toward its average
        await this.gamesStore.recordHandicaps();
        await this.moveGames(name, moveTo, false);
      }
      await this.leaguesStore.deleteLeague(name, moveTo);
      if (moveTo === undefined) {
        // the kept games can still be filtered and hidden by the name
        this.gameDraftService.renameLeague(name, '');
        renameRecentLeague(name, '');
        return;
      }
      this.forgetLeague(name, moveTo);
      await this.gamesStore.recordHandicaps();
    } catch (error) {
      console.error('Error deleting league:', error);
      throw error;
    }
  }

  async deleteAllData(): Promise<void> {
    try {
      await this.storageRepository.clear();
      this.gamesStore.clearGames();
      this.ballsStore.clearArsenal();
      this.leaguesStore.clearLeagues();
    } catch (error) {
      console.error('Error deleting all data:', error);
      throw error;
    }
  }

  /** Moves the games of a league to another one, or to practice ('' as the name). */
  private async moveGames(from: string, to: string, keepHandicap: boolean): Promise<void> {
    const isMoved = (game: Game) => game.league === from;
    const games = this.gamesStore.games();
    if (!games.some(isMoved)) return;
    const updatedGames = games.map((game) =>
      isMoved(game)
        ? { ...game, league: to, isPractice: !to, ...(keepHandicap && game.handicap && { handicap: { ...game.handicap, league: to } }) }
        : game,
    );
    await this.gamesStore.saveGamesToLocalStorage(updatedGames.filter((_, index) => isMoved(games[index])));
    // saving moves the saved games to the top; keep the order they had
    this.gamesStore.updateGamesInMemory(() => updatedGames);
  }

  /** Points everything that holds a league by name, other than games, to the one its games moved to ('' for practice). */
  private forgetLeague(name: string, movedTo: string): void {
    this.gameFilterService.renameLeague(name, movedTo);
    this.hiddenLeagueSelectionService.removeLeague(name);
    this.gameDraftService.renameLeague(name, movedTo);
    renameRecentLeague(name, movedTo);
  }

  private async runInit(): Promise<void> {
    try {
      await this.storageRepository.create();

      if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) {
          const requested = await navigator.storage.persist();
          if (!requested) {
            console.warn('Persistent storage request was denied or not granted.');
          }
        }
      } else {
        console.warn('Persistent Storage API is not supported by this browser.');
      }

      await this.loadInitialData();
    } catch (error) {
      console.error('Error during AppFacade init:', error);
    }
  }
}

import { Injectable } from '@angular/core';
import { Bowler } from 'src/app/core/models/bowler.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { AlleyFavoritesService } from 'src/app/core/services/alley/alley-favorites.service';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { BOWLER_KEYS } from 'src/app/core/services/storage/storage-keys';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { getGameBowlerId } from '../utils/bowler-utils/bowler.utils';
import { sortGameHistoryByDate } from '../utils/sort-utils/sort.utils';
import { BallsStore } from './balls.store';
import { BowlersStore } from './bowlers.store';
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
    private bowlersStore: BowlersStore,
    private ballService: BallService,
    private analyticsService: AnalyticsService,
    private gameFilterService: GameFilterService,
    private favoritesService: FavoritesService,
    private alleyFavoritesService: AlleyFavoritesService,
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
        this.bowlersStore.loadBowlers(),
        this.settingsStore.loadFit(),
        this.settingsStore.loadLayoutPresets(),
        this.ballService.getBrands(),
        this.ballService.getCores(),
        this.ballService.getCoverstocks(),
        this.ballService.getCoverstockTypes(),
      ]);
      await this.runBowlerMigration();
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

  /**
   * One-way, versioned, idempotent: ensures a default bowler exists (seeded from
   * the stored username) and stamps its id onto games/arsenal records that predate
   * multi-bowler support. Safe to re-run after a mid-migration interruption; only
   * adds fields, never renames keys or deletes data.
   */
  async runBowlerMigration(): Promise<void> {
    const migrationDone = await this.storageRepository.get<boolean>(BOWLER_KEYS.migrationV1);

    // Invariant: at least one bowler always exists (also restores it after deleteAllData).
    let defaultId = this.bowlersStore.defaultBowlerId();
    if (this.bowlersStore.bowlers().length === 0) {
      const name = localStorage.getItem('username') || 'Me';
      const bowler = await this.bowlersStore.addBowler(name);
      defaultId = bowler.bowlerId;
      await this.bowlersStore.setDefaultBowlerId(defaultId);
    } else if (!defaultId) {
      defaultId = this.bowlersStore.bowlers()[0].bowlerId;
      await this.bowlersStore.setDefaultBowlerId(defaultId);
    }

    if (migrationDone) {
      return;
    }

    const unstampedGames = this.gamesStore.games().filter((game) => !game.bowlerId);
    if (unstampedGames.length > 0) {
      await this.gamesStore.saveGamesToLocalStorage(unstampedGames.map((game) => ({ ...game, bowlerId: defaultId })));
      // saveGamesToLocalStorage moves updated games to the top; restore date order.
      this.gamesStore.updateGamesInMemory((games) => sortGameHistoryByDate([...games], false));
    }

    const untaggedBalls = this.ballsStore.arsenal().filter((ball) => !ball.bowlerIds?.length);
    if (untaggedBalls.length > 0) {
      await this.ballsStore.updateArsenalBalls(untaggedBalls.map((ball) => ({ ...ball, bowlerIds: [defaultId] })));
    }

    await this.leaguesStore.stampUntaggedLeagues(defaultId);

    // The bowler owns the display name from here on.
    localStorage.removeItem('username');

    await this.storageRepository.set(BOWLER_KEYS.migrationV1, true);
  }

  /** Renames a bowler and keeps name-based state (saved game filter) consistent. */
  async renameBowler(bowler: Bowler, newName: string): Promise<void> {
    const oldName = bowler.name;
    await this.bowlersStore.updateBowler({ ...bowler, name: newName.trim() });
    this.gameFilterService.replaceBowlerNameInFilters(oldName, newName.trim());
  }

  /**
   * Deletes a bowler and either reassigns their games/arsenal to another bowler
   * or cascades the delete. The last remaining bowler cannot be deleted.
   */
  async deleteBowler(bowlerId: string, reassignToBowlerId?: string): Promise<void> {
    try {
      if (this.bowlersStore.bowlers().length <= 1) {
        throw new Error('Cannot delete the last bowler');
      }

      const defaultId = this.bowlersStore.defaultBowlerId();
      const ownedGames = this.gamesStore.games().filter((game) => getGameBowlerId(game, defaultId) === bowlerId);
      if (ownedGames.length > 0) {
        if (reassignToBowlerId) {
          await this.gamesStore.saveGamesToLocalStorage(ownedGames.map((game) => ({ ...game, bowlerId: reassignToBowlerId })));
          this.gamesStore.updateGamesInMemory((games) => sortGameHistoryByDate([...games], false));
        } else {
          await this.gamesStore.deleteGames(ownedGames.map((game) => game.gameId));
        }
      }

      const ownedBalls = this.ballsStore.arsenal().filter((ball) => (ball.bowlerIds ?? [defaultId]).includes(bowlerId));
      for (const ball of ownedBalls) {
        const remainingOwners = (ball.bowlerIds ?? [defaultId]).filter((id) => id !== bowlerId);
        if (reassignToBowlerId && !remainingOwners.includes(reassignToBowlerId)) {
          remainingOwners.push(reassignToBowlerId);
        }
        if (remainingOwners.length > 0) {
          await this.ballsStore.updateArsenalBalls([{ ...ball, bowlerIds: remainingOwners }]);
        } else {
          await this.ballsStore.removeFromArsenal(ball, bowlerId);
        }
      }

      await this.leaguesStore.removeBowlerFromLeagues(bowlerId, reassignToBowlerId);
      this.favoritesService.removeBowler(bowlerId, reassignToBowlerId);
      this.alleyFavoritesService.removeBowler(bowlerId, reassignToBowlerId);

      const deletedName = this.bowlersStore.getBowlerName(bowlerId);
      await this.bowlersStore.deleteBowler(bowlerId);
      if (deletedName) {
        this.gameFilterService.replaceBowlerNameInFilters(deletedName);
      }
    } catch (error) {
      console.error('Error deleting bowler:', error);
      throw error;
    }
  }

  async editLeague(newLeague: string, oldLeague: string): Promise<void> {
    try {
      await this.leaguesStore.renameLeague(oldLeague, newLeague);
      const games = this.gamesStore.games();
      const updatedGames = games.map((game) => {
        if (game.league === oldLeague) {
          return { ...game, league: newLeague };
        }
        return game;
      });
      this.analyticsService.trackLeagueEdited();
      await this.gamesStore.saveGamesToLocalStorage(updatedGames);
      this.gamesStore.updateGamesInMemory(() => updatedGames);
    } catch (error) {
      console.error('Error editing league:', error);
      throw error;
    }
  }

  async deleteAllData(): Promise<void> {
    try {
      await this.storageRepository.clear();
      this.gamesStore.clearGames();
      this.ballsStore.clearArsenal();
      this.leaguesStore.clearLeagues();
      this.bowlersStore.clearBowlers();
      // Restore the "at least one bowler" invariant right away.
      await this.runBowlerMigration();
    } catch (error) {
      console.error('Error deleting all data:', error);
      throw error;
    }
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

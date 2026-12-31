import { Injectable, signal } from '@angular/core';
import { Game, ThrowBall } from 'src/app/core/models/game.model';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { STORAGE_PREFIX, StorageKeys } from 'src/app/core/services/storage/storage-keys';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { Ball } from 'src/app/core/models/ball.model';
import { getBallTracking, migrateGameBalls } from '../utils/game-utils/game-ball.utils';
import { League } from '../models/league.model';
import { isScratchWithHandicap, withSavedHandicaps } from '../utils/league-utils/handicap.utils';
import { LeaguesStore } from './leagues.store';
import { sortGameHistoryByDate } from '../utils/sort-utils/sort.utils';

@Injectable({ providedIn: 'root' })
export class GamesStore {
  readonly games = signal<Game[]>([]);
  #firstGameDate: number | null = null;

  constructor(
    private storageRepository: StorageRepository,
    private loadingService: LoadingService,
    private leaguesStore: LeaguesStore,
  ) {}

  async loadGameHistory(): Promise<Game[]> {
    this.loadingService.setLoading(true);
    try {
      const gameHistory = await this.storageRepository.loadByPrefix<Game>(STORAGE_PREFIX.game);
      let needsUpdate = false;

      // Legacy migration: support games stored before ThrowBall was introduced
      // (where throw.ball was a plain string)
      interface LegacyThrow {
        ball?: string | ThrowBall;
      }

      gameHistory.forEach((game) => {
        const legacyGame = game as Game & { pattern?: string };
        if (legacyGame.pattern && !game.patterns) {
          game.patterns = [legacyGame.pattern];
          delete legacyGame.pattern;
          needsUpdate = true;
        } else if (!game.patterns) {
          game.patterns = [];
          needsUpdate = true;
        }

        if (legacyGame.pattern !== undefined) {
          delete legacyGame.pattern;
          needsUpdate = true;
        }

        if (game.patterns && Array.isArray(game.patterns) && !this.isSorted(game.patterns)) {
          game.patterns.sort();
          needsUpdate = true;
        }

        // Migrate legacy string ball data to ThrowBall objects
        (game.frames || []).forEach((frame) => {
          (frame.throws || []).forEach((throwData) => {
            const rawBall = (throwData as LegacyThrow).ball;
            if (typeof rawBall === 'string') {
              const trimmed = rawBall.trim();
              if (trimmed.length === 0) {
                delete throwData.ball;
              } else {
                throwData.ball = { name: trimmed };
              }
              needsUpdate = true;
            }
          });
        });

        // Tag how this game recorded its balls. Games that never had a ball picked per throw
        // stay on game-level tracking. Their throws are deliberately left empty rather than
        // backfilled, so per-throw stats never count balls the user did not actually record.
        // The tag is derivable from the frames, so it is set in memory only and reaches storage
        // with the game's next save, instead of rewriting the whole history on first load.
        if (!game.ballTracking) {
          game.ballTracking = getBallTracking(game);
        }
      });

      if (needsUpdate) {
        await this.saveGamesToLocalStorage(gameHistory);
      }

      sortGameHistoryByDate(gameHistory, false);
      this.games.set(gameHistory);
      this.updateFirstGameDate(this.games());

      return gameHistory;
    } catch (error) {
      console.error('Error loading game history:', error);
      throw error;
    } finally {
      this.loadingService.setLoading(false);
    }
  }

  /**
   * Brings every ball the loaded games store to canonical `{ name, weight }` (see `migrateGameBalls`)
   * and saves the games that changed. Needs the arsenal and known balls, so it runs once they are loaded.
   */
  async migrateBallWeights(
    arsenal: Pick<Ball, 'ball_name' | 'core_weight'>[],
    known: Pick<Ball, 'ball_name' | 'core_weight'>[] = arsenal,
  ): Promise<void> {
    const migrated = this.games()
      .map((game) => [game, migrateGameBalls(game, arsenal, known)] as const)
      .filter(([before, after]) => before !== after)
      .map(([, after]) => after);
    if (migrated.length === 0) return;
    try {
      await Promise.all(migrated.map((game) => this.storageRepository.set(StorageKeys.game(game.gameId), game)));
    } catch (error) {
      console.error('Error saving migrated ball weights:', error);
    }
    const byId = new Map(migrated.map((game) => [game.gameId, game]));
    this.games.update((games) => games.map((game) => byId.get(game.gameId) ?? game));
  }

  /**
   * Saves with every game the handicap it was bowled with, for games that don't have theirs yet. Runs
   * at startup and before a league's rule changes, so the old games keep the handicap of the old rule.
   */
  async recordHandicaps(): Promise<void> {
    const games = this.games();
    const recorded = withSavedHandicaps(games, games, this.leaguesStore.leaguesByName());
    await this.replaceGames(recorded.filter((game, index) => game !== games[index]));
  }

  /** Drops the saved handicaps of a league's games where it is scratch now, so switching handicap on again works them out anew. */
  async clearScratchHandicaps(league: League): Promise<void> {
    await this.replaceGames(
      this.games()
        .filter((game) => isScratchWithHandicap(game, league))
        .map((game) => {
          const copy = { ...game };
          delete copy.handicap;
          return copy;
        }),
    );
  }

  async saveGameToLocalStorage(game: Game): Promise<void> {
    try {
      const [gameData] = this.withHandicaps([game]);
      const key = StorageKeys.game(gameData.gameId);
      await this.storageRepository.set(key, gameData);
      const previousGame = this.games().find((game) => game.gameId === gameData.gameId);
      let updatedGames: Game[] = [];
      this.games.update((games) => {
        const index = games.findIndex((game) => game.gameId === gameData.gameId);
        if (index !== -1) {
          updatedGames = games.map((game, i) => (i === index ? gameData : game));
          return updatedGames;
        } else {
          updatedGames = [gameData, ...games];
          return updatedGames;
        }
      });
      this.updateFirstGameDateAfterSave(previousGame, gameData, updatedGames);
    } catch (error) {
      console.error('Error saving game to local storage:', error);
      throw error;
    }
  }

  async saveGamesToLocalStorage(gamesToSave: Game[]): Promise<void> {
    try {
      const gameData = this.withHandicaps(gamesToSave);
      // Save all games in parallel
      await Promise.all(gameData.map((game) => this.storageRepository.set(StorageKeys.game(game.gameId), game)));

      // Efficient signal update
      let mergedGames: Game[] = [];
      this.games.update((games) => {
        const existingMap = new Map(games.map((g) => [g.gameId, g]));
        for (const game of gameData) {
          existingMap.set(game.gameId, game);
        }

        // Keep new/updated games at top
        const updatedIds = new Set(gameData.map((g) => g.gameId));
        const others = games.filter((g) => !updatedIds.has(g.gameId));
        mergedGames = [...gameData, ...others];
        return mergedGames;
      });

      this.updateFirstGameDate(mergedGames);
    } catch (error) {
      console.error('Error saving games to local storage:', error);
      throw error;
    }
  }

  async deleteGame(gameId: string): Promise<void> {
    try {
      const key = StorageKeys.game(gameId);
      await this.storageRepository.remove(key);
      const deletedGame = this.games().find((game) => game.gameId === gameId);
      let updatedGames: Game[] = [];
      this.games.update((games) => {
        const newGames = games.filter((g) => g.gameId !== gameId);
        updatedGames = [...newGames];
        return updatedGames;
      });
      this.updateFirstGameDateAfterDelete(deletedGame, updatedGames);
    } catch (error) {
      console.error('Error deleting game:', error);
      throw error;
    }
  }

  updateGamesInMemory(updater: (games: Game[]) => Game[]): void {
    this.games.update(updater);
  }

  clearGames(): void {
    this.games.set([]);
    this.updateFirstGameDate([]);
  }

  private updateFirstGameDate(games: Game[]): void {
    this.setFirstGameDate(this.calculateEarliestDate(games));
  }

  private updateFirstGameDateAfterSave(previousGame: Game | undefined, savedGame: Game, games: Game[]): void {
    const currentFirstGameDate = this.#firstGameDate;

    if (currentFirstGameDate === null) {
      this.updateFirstGameDate(games);
      return;
    }

    if (!previousGame) {
      if (savedGame.date < currentFirstGameDate) {
        this.setFirstGameDate(savedGame.date);
      }
      return;
    }

    if (savedGame.date <= currentFirstGameDate) {
      this.setFirstGameDate(savedGame.date);
      return;
    }

    if (previousGame.date === currentFirstGameDate) {
      this.updateFirstGameDate(games);
    }
  }

  private updateFirstGameDateAfterDelete(deletedGame: Game | undefined, games: Game[]): void {
    if (!games.length) {
      this.setFirstGameDate(null);
      return;
    }

    const currentFirstGameDate = this.#firstGameDate;
    if (currentFirstGameDate === null) {
      this.updateFirstGameDate(games);
      return;
    }

    if (deletedGame?.date === currentFirstGameDate) {
      this.updateFirstGameDate(games);
    }
  }

  private calculateEarliestDate(games: Game[]): number | null {
    if (!games.length) {
      return null;
    }

    const earliestDate = games.reduce((minDate, game) => Math.min(minDate, game.date), Number.POSITIVE_INFINITY);
    return Number.isFinite(earliestDate) ? earliestDate : null;
  }

  private setFirstGameDate(date: number | null): void {
    this.#firstGameDate = date;

    if (date === null) {
      localStorage.removeItem('first-game');
      return;
    }

    localStorage.setItem('first-game', date.toString());
  }

  /** Cheap already-sorted check so loadGameHistory can skip sort+save for the common case without JSON.stringify-ing every game's arrays. */
  private isSorted(values: string[]): boolean {
    for (let i = 1; i < values.length; i++) {
      if (values[i - 1] > values[i]) {
        return false;
      }
    }
    return true;
  }

  /** Saves changed games without moving them in the list. */
  private async replaceGames(changed: Game[]): Promise<void> {
    if (changed.length === 0) return;
    await Promise.all(changed.map((game) => this.storageRepository.set(StorageKeys.game(game.gameId), game)));
    const byId = new Map(changed.map((game) => [game.gameId, game]));
    this.games.update((games) => games.map((game) => byId.get(game.gameId) ?? game));
  }

  /** Games about to be saved, with the handicap they already had in the list or the one they are bowled with now. */
  private withHandicaps(games: Game[]): Game[] {
    const current = new Map(this.games().map((game) => [game.gameId, game]));
    const saved = games.map((game) => {
      const handicap = game.handicap ?? current.get(game.gameId)?.handicap;
      return handicap && !game.handicap ? { ...game, handicap } : game;
    });
    for (const game of saved) current.set(game.gameId, game);
    return withSavedHandicaps(saved, [...current.values()], this.leaguesStore.leaguesByName());
  }
}

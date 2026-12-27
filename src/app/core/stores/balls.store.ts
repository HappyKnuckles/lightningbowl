import { computed, inject, Injectable, signal } from '@angular/core';

import { BOWWWL_URL } from 'src/app/core/constants/app.constants';
import { Ball, BallDrilling } from 'src/app/core/models/ball.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { NetworkService } from 'src/app/core/services/network/network.service';
import { STORAGE_PREFIX, StorageKeys } from 'src/app/core/services/storage/storage-keys';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { BowlersStore } from './bowlers.store';
import { ThrowBall } from 'src/app/core/models/game.model';
import { findBall, getThrowBallKey } from 'src/app/core/utils/game-utils/game-ball.utils';
import { ballKey, SavedBall, savedBeforeBallApi, toStoredBall } from 'src/app/core/utils/ball-utils/stored-ball.utils';

/** Unique by ball and weight; earlier entries win. */
function uniqueBalls(balls: Ball[]): Ball[] {
  const byKey = new Map<string, Ball>();
  for (const ball of balls) {
    if (!byKey.has(ballKey(ball))) byKey.set(ballKey(ball), ball);
  }
  return [...byKey.values()];
}

const sameWeight = (a: number | string, b: number | string) => Number(a) === Number(b);

/**
 * Balls the app works with offline. There is no full catalog on the device:
 * the balls page searches the ball API, and everything else uses
 * `knownBalls`: the arsenal, favorites, and balls resolved on demand (balls
 * named in games, balls picked in pickers), which are persisted.
 */
@Injectable({ providedIn: 'root' })
export class BallsStore {
  readonly #storageRepository = inject(StorageRepository);

  readonly #ballService = inject(BallService);

  readonly #favoritesService = inject(FavoritesService);
  readonly #networkService = inject(NetworkService);
  readonly #analyticsService = inject(AnalyticsService);
  readonly #bowlersStore = inject(BowlersStore);
  /** Every bowler's arsenal balls on this device; what a bowler picks from is `activeArsenal` or `arsenalForBowler`. */
  readonly arsenal = signal<Ball[]>([]);
  /** The active bowler's arsenal. */
  readonly activeArsenal = computed(() => this.arsenalForBowler(this.#bowlersStore.activeBowlerId()));
  readonly #cachedBalls = signal<Ball[]>([]);

  /**
   * The active bowler's own balls for pickers: arsenal first, then favorites. Unlike `knownBalls` this leaves out
   * the cache, so a ball removed from the arsenal (which stays cached for old games) disappears here.
   */
  readonly myBalls = computed(() => uniqueBalls([...this.activeArsenal(), ...this.#favoritesService.balls.all()]));

  /** All bowlers' arsenals and favorites, and cached balls, one entry per ball and weight. */
  readonly knownBalls = computed(() => uniqueBalls([...this.arsenal(), ...this.#favoritesService.balls.ofAllBowlers(), ...this.#cachedBalls()]));

  readonly url = BOWWWL_URL;

  /** A bowler's arsenal; balls saved before there were several bowlers are the default bowler's. */
  arsenalForBowler(bowlerId: string): Ball[] {
    const defaultId = this.#bowlersStore.defaultBowlerId();
    const position = (ball: Ball) => ball.position || Number.MAX_SAFE_INTEGER;
    return this.arsenal()
      .filter((ball) => (ball.bowlerIds?.length ? ball.bowlerIds : [defaultId]).includes(bowlerId))
      .sort((a, b) => position(a) - position(b));
  }

  // ----------------------------------------------------------- known balls

  async loadBallCache(): Promise<void> {
    try {
      const cached = await this.#storageRepository.get<SavedBall[]>(StorageKeys.ballCache);
      this.#cachedBalls.set((cached ?? []).map(toStoredBall));
    } catch (error) {
      console.error('Error loading ball cache:', error);
    }
  }

  /** Adds balls to the persisted cache (replacing older copies of the same ball and weight). */
  async rememberBalls(balls: Ball[]): Promise<void> {
    if (balls.length === 0) return;
    const merged = uniqueBalls([...balls, ...this.#cachedBalls()]);
    this.#cachedBalls.set(merged);
    try {
      await this.#storageRepository.set(StorageKeys.ballCache, merged);
    } catch (error) {
      console.error('Error saving ball cache:', error);
    }
  }

  /**
   * The known ball a game's ball is. Only balls with a weight resolve: a name alone doesn't say
   * which weight was thrown.
   */
  findKnownBall(ball: ThrowBall): Ball | undefined {
    return ball.weight ? findBall(ball, this.knownBalls()) : undefined;
  }

  /**
   * Resolves games' balls to catalog balls: known balls first, the rest from the ball API by name
   * when online. Resolved balls are remembered, so `findKnownBall` finds them, also offline
   * afterwards. Balls without a weight are left alone.
   */
  async resolveBallNames(balls: ThrowBall[]): Promise<void> {
    const unique = new Map(balls.filter((ball) => ball?.name && ball.weight).map((ball) => [getThrowBallKey(ball), ball]));
    const missing = [...unique.values()].filter((ball) => !this.findKnownBall(ball));

    if (missing.length > 0 && this.#networkService.isOnline) {
      try {
        const fetched = await this.#ballService.getBallsByNames([...new Set(missing.map((ball) => ball.name))]);
        // The API returns every weight; keep only the one each value names, so the cache never
        // holds a weight nobody threw.
        const meant = missing
          // the API may spell the name differently ("Phaze Ii"); games take its spelling on the next migration
          .map((ball) => this.#named(fetched, ball.name).find((b) => sameWeight(b.core_weight, ball.weight!)))
          .filter((ball): ball is Ball => ball !== undefined);
        await this.rememberBalls(meant);
      } catch (error) {
        console.error('Error resolving ball names:', error);
      }
    }
  }

  /** Re-fetches cached balls so their data stays current (pull-to-refresh). */
  async refreshKnownBalls(): Promise<void> {
    const cached = this.#cachedBalls();
    if (cached.length === 0 || this.#networkService.isOffline) return;
    const cachedKeys = new Set(cached.map(ballKey));
    // The API returns every weight of a ball; refresh only the weights that were cached.
    const fresh = (await this.#ballService.getBallsByIds([...new Set(cached.map((b) => b.ball_id))])).filter((b) => cachedKeys.has(ballKey(b)));
    const freshKeys = new Set(fresh.map(ballKey));
    // Keep cached variants the API no longer returns (e.g. removed upstream).
    await this.rememberBalls([...fresh, ...cached.filter((b) => !freshKeys.has(ballKey(b)))]);
  }

  /**
   * Re-fetches the arsenal and favorite balls from the ball API and saves the fresh copies, keeping the
   * arsenal's order and drilling. With `onlySavedBeforeBallApi`, only balls saved before the ball API are
   * fetched: their images still point at bowwwl.com and their `first_seen_at` is unknown.
   */
  async refreshSavedBalls(onlySavedBeforeBallApi = false): Promise<void> {
    if (this.#networkService.isOffline) return;
    const saved = uniqueBalls([...this.arsenal(), ...this.#favoritesService.balls.ofAllBowlers()]).filter(
      (ball) => !onlySavedBeforeBallApi || savedBeforeBallApi(ball),
    );
    if (saved.length === 0) return;

    const wanted = new Set(saved.map(ballKey));
    // The API returns every weight of a ball; keep only the saved weights.
    const fresh = (await this.#ballService.getBallsByIds([...new Set(saved.map((b) => b.ball_id))])).filter((b) => wanted.has(ballKey(b)));
    if (fresh.length === 0) return;
    const freshByKey = new Map(fresh.map((ball) => [ballKey(ball), ball]));

    // position, drilling and owners come from the arsenal as it is now, so edits made meanwhile stay
    const refreshed: Ball[] = [];
    this.arsenal.update((balls) =>
      balls.map((ball) => {
        const update = freshByKey.get(ballKey(ball));
        if (!update) return ball;
        const merged: Ball = { ...update, position: ball.position, drilling: ball.drilling, bowlerIds: ball.bowlerIds };
        refreshed.push(merged);
        return merged;
      }),
    );
    await Promise.all(refreshed.map((ball) => this.#storageRepository.set(StorageKeys.arsenal(ball.ball_id, ball.core_weight), ball)));

    this.#favoritesService.balls.update(fresh);
  }

  #named(balls: Ball[], name: string): Ball[] {
    const wanted = name.trim().toLowerCase();
    return balls.filter((b) => b.ball_name.toLowerCase() === wanted);
  }

  // --------------------------------------------------------------- arsenal

  async loadArsenal(): Promise<void> {
    try {
      const arsenal = (await this.#storageRepository.loadByPrefix<SavedBall>(STORAGE_PREFIX.arsenal)).map(toStoredBall);
      const sortedArsenal = arsenal.sort((a, b) => (a.position || arsenal.length + 1) - (b.position || arsenal.length + 1));
      this.arsenal.set(sortedArsenal);
    } catch (error) {
      console.error('Error loading arsenal:', error);
      throw error;
    }
  }

  async updateArsenalBall(oldBall: Ball, newBall: Ball): Promise<void> {
    try {
      // a copy, so the ball passed in (e.g. from a list) doesn't change
      const updated: Ball = { ...newBall, position: oldBall.position, drilling: oldBall.drilling, bowlerIds: oldBall.bowlerIds };
      const oldKey = StorageKeys.arsenal(oldBall.ball_id, oldBall.core_weight);
      const newKey = StorageKeys.arsenal(updated.ball_id, updated.core_weight);
      await this.#storageRepository.remove(oldKey);
      await this.#storageRepository.set(newKey, updated);
      this.arsenal.update((balls) => balls.map((b) => (b.key === oldBall.key ? updated : b)));
    } catch (error) {
      console.error('Error updating ball in arsenal:', error);
      throw error;
    }
  }

  async updateBallDrilling(ball: Ball, drilling: BallDrilling | undefined): Promise<void> {
    try {
      const updated: Ball = { ...ball, drilling };
      await this.#storageRepository.set(StorageKeys.arsenal(ball.ball_id, ball.core_weight), updated);
      this.arsenal.update((balls) => balls.map((b) => (b.key === ball.key ? updated : b)));
    } catch (error) {
      console.error('Error saving drilling:', error);
      throw error;
    }
  }

  async saveBallToArsenal(ball: Ball): Promise<Ball[]> {
    return this.saveBallsToArsenal([ball]);
  }

  /** Adds balls to a bowler's arsenal, the active bowler's unless given; returns the ones that failed. */
  async saveBallsToArsenal(balls: Ball[], bowlerId = this.#bowlersStore.activeBowlerId()): Promise<Ball[]> {
    const saved: Ball[] = [];
    const failed: Ball[] = [];

    await Promise.all(
      balls.map(async (ball) => {
        try {
          // If another bowler already owns this ball, keep their membership and add this one.
          const existing = this.arsenal().find((b) => b.key === ball.key);
          const owners = new Set([...(existing?.bowlerIds ?? []), ...(ball.bowlerIds ?? [])]);
          if (bowlerId) {
            owners.add(bowlerId);
          }
          const taggedBall: Ball = {
            ...ball,
            position: existing?.position ?? ball.position,
            drilling: ball.drilling ?? existing?.drilling,
            bowlerIds: owners.size > 0 ? [...owners] : undefined,
          };
          const key = StorageKeys.arsenal(taggedBall.ball_id, taggedBall.core_weight);
          await this.#storageRepository.set(key, taggedBall);
          saved.push(taggedBall);
        } catch (error) {
          console.error(`Error saving ball ${ball.ball_name} to arsenal:`, error);
          failed.push(ball);
        }
      }),
    );

    if (saved.length) {
      this.arsenal.update((existing) => {
        const merged = [...existing];
        for (const ball of saved) {
          const index = merged.findIndex((b) => b.key === ball.key);
          if (index === -1) {
            merged.push(ball);
          } else {
            merged[index] = ball;
          }
        }
        return merged;
      });
      saved.forEach((ball) => this.#analyticsService.trackBallAdded({ brand: ball.brand_name ?? undefined, name: ball.ball_name }));
    }

    return failed;
  }

  // Re-saves existing arsenal records in place (no position/order side effects).
  async updateArsenalBalls(balls: Ball[]): Promise<void> {
    try {
      await Promise.all(balls.map((ball) => this.#storageRepository.set(StorageKeys.arsenal(ball.ball_id, ball.core_weight), ball)));
      this.arsenal.update((existing) => existing.map((b) => balls.find((updated) => updated.key === b.key) ?? b));
    } catch (error) {
      console.error('Error updating arsenal balls:', error);
      throw error;
    }
  }

  async removeFromArsenal(ball: Ball, bowlerId = this.#bowlersStore.activeBowlerId()): Promise<void> {
    try {
      // Only remove the bowler's membership; the record stays while other bowlers own the ball.
      const defaultId = this.#bowlersStore.defaultBowlerId();
      const remainingOwners = (ball.bowlerIds?.length ? ball.bowlerIds : [defaultId]).filter((id) => id !== bowlerId);
      if (remainingOwners.length > 0) {
        await this.updateArsenalBalls([{ ...ball, bowlerIds: remainingOwners }]);
        return;
      }

      const key = StorageKeys.arsenal(ball.ball_id, ball.core_weight);
      await this.#storageRepository.remove(`${STORAGE_PREFIX.arsenal}_${ball.ball_id}`);
      await this.#storageRepository.remove(key);
      // Keep it resolvable (e.g. for games that used it) after leaving the arsenal.
      await this.rememberBalls([ball]);
      this.arsenal.update((balls) => balls.filter((b) => b.key !== ball.key));
    } catch (error) {
      console.error('Error removing ball from arsenal:', error);
      throw error;
    }
  }

  clearArsenal(): void {
    this.arsenal.set([]);
  }
}

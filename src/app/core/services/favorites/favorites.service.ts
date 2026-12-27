import { inject, Injectable } from '@angular/core';
import { Ball } from '../../models/ball.model';
import { Pattern, PatternSummary } from '../../models/pattern.model';
import { BallService } from '../ball/ball.service';
import { PatternService } from '../pattern/pattern.service';
import { patternIdFromUrl, withPatternId } from '../../utils/pattern-utils/pattern-id.utils';
import { toPatternSummary } from '../../utils/pattern-utils/known-pattern.utils';
import { ballKey, SavedBall, toStoredBall } from '../../utils/ball-utils/stored-ball.utils';
import { BowlersStore } from '../../stores/bowlers.store';
import { FavoriteCollection } from './favorite-collection';

/** The active bowler's favorite patterns and balls, saved on the device. */
@Injectable({
  providedIn: 'root',
})
export class FavoritesService {
  readonly #patternService = inject(PatternService);
  readonly #ballService = inject(BallService);
  readonly #bowlersStore = inject(BowlersStore);

  /** Favorite patterns, without their oil rows. */
  readonly patterns = new FavoriteCollection<PatternSummary>({
    storageKey: 'favoritePatterns',
    owner: this.#bowlersStore,
    keyOf: (pattern) => pattern.id,
    // saved before the API sent ids, a favorite has only its url (the id comes from it) and its oil rows
    normalize: (pattern) => toPatternSummary(withPatternId(pattern as Partial<Pattern>)),
    migrateLegacy: (urls) => this.#findPatterns(urls),
  });

  /** Favorite balls, one per ball and weight. */
  readonly balls = new FavoriteCollection<Ball>({
    storageKey: 'favoriteBalls',
    owner: this.#bowlersStore,
    keyOf: ballKey,
    normalize: (ball) => toStoredBall(ball as SavedBall),
    migrateLegacy: (keys) => this.#findBalls(keys),
  });

  /** Drops a deleted bowler's favorites, or moves them to another bowler. */
  removeBowler(bowlerId: string, reassignToBowlerId?: string): void {
    this.patterns.removeOwner(bowlerId, reassignToBowlerId);
    this.balls.removeOwner(bowlerId, reassignToBowlerId);
  }

  /** Favorites saved as bare pattern urls. */
  async #findPatterns(urls: string[]): Promise<Pattern[]> {
    const patterns = await Promise.all(urls.map((url) => this.#patternService.getPatternData(patternIdFromUrl(url))));
    return patterns.filter((pattern) => !!pattern.id);
  }

  /** Favorites saved as `ballId-weight` keys. */
  async #findBalls(keys: string[]): Promise<Ball[]> {
    const weightGroups = new Map<number, string[]>();
    for (const key of keys) {
      const lastDash = key.lastIndexOf('-');
      if (lastDash === -1) continue;
      const weight = parseInt(key.slice(lastDash + 1), 10);
      if (isNaN(weight)) continue;
      const ballId = key.slice(0, lastDash);
      weightGroups.set(weight, [...(weightGroups.get(weight) ?? []), ballId]);
    }

    const balls = await this.#ballService.getBallsByIds([...weightGroups.values()].flat());
    return [...weightGroups].flatMap(([weight, ballIds]) => {
      const ids = new Set(ballIds);
      return balls.filter((ball) => ids.has(ball.ball_id) && Number(ball.core_weight) === weight);
    });
  }
}

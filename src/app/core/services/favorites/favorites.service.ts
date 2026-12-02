import { inject, Injectable, signal, Signal } from '@angular/core';
import { Ball } from '../../models/ball.model';
import { PatternSummary } from '../../models/pattern.model';
import { BallService } from '../ball/ball.service';
import { PatternService } from '../pattern/pattern.service';
import { patternIdFromUrl, withPatternId } from '../../utils/pattern-utils/pattern-id.utils';
import { ballKey as keyOf, SavedBall, toStoredBall } from '../../utils/ball-utils/stored-ball.utils';

@Injectable({
  providedIn: 'root',
})
export class FavoritesService {
  private patternService = inject(PatternService);
  private ballService = inject(BallService);
  private _favoritePatterns = signal<Map<string, PatternSummary>>(new Map());
  private _favoriteBalls = signal<Map<string, Ball>>(new Map());
  readonly favoritePatterns: Signal<Map<string, PatternSummary>> = this._favoritePatterns;
  readonly favoriteBalls: Signal<Map<string, Ball>> = this._favoriteBalls;

  constructor() {
    const patternUrlsToMigrate = this.loadPatternsFromStorage();
    const ballKeysToMigrate = this.loadBallsFromStorage();
    if (patternUrlsToMigrate.length > 0) {
      void this.migrateOldPatternFavorites(patternUrlsToMigrate);
    }
    if (ballKeysToMigrate.length > 0) {
      void this.migrateOldBallFavorites(ballKeysToMigrate);
    }
  }

  // Pattern methods
  isFavorite(patternId: string): boolean {
    return this._favoritePatterns().has(patternId);
  }

  toggleFavorite(pattern: PatternSummary): boolean {
    const currentFavorites = new Map(this._favoritePatterns());
    let isFavorited: boolean;

    if (currentFavorites.has(pattern.id)) {
      currentFavorites.delete(pattern.id);
      isFavorited = false;
    } else {
      currentFavorites.set(pattern.id, pattern);
      isFavorited = true;
    }

    this._favoritePatterns.set(currentFavorites);
    this.saveFavoritesToStorage();

    return isFavorited;
  }

  addFavorite(pattern: PatternSummary): void {
    const currentFavorites = new Map(this._favoritePatterns());
    currentFavorites.set(pattern.id, pattern);
    this._favoritePatterns.set(currentFavorites);
    this.saveFavoritesToStorage();
  }

  removeFavorite(patternId: string): void {
    const currentFavorites = new Map(this._favoritePatterns());
    currentFavorites.delete(patternId);
    this._favoritePatterns.set(currentFavorites);
    this.saveFavoritesToStorage();
  }

  getFavoritePatternIds(): string[] {
    return Array.from(this._favoritePatterns().keys());
  }

  getFavoritePatterns(): PatternSummary[] {
    return Array.from(this._favoritePatterns().values());
  }

  // Ball methods
  isBallFavorite(ballId: string, coreWeight: string): boolean {
    const ballKey = `${ballId}-${coreWeight}`;
    return this._favoriteBalls().has(ballKey);
  }

  toggleBallFavorite(ball: Ball): boolean {
    const ballKey = keyOf(ball);
    const currentFavorites = new Map(this._favoriteBalls());
    let isFavorited: boolean;

    if (currentFavorites.has(ballKey)) {
      currentFavorites.delete(ballKey);
      isFavorited = false;
    } else {
      currentFavorites.set(ballKey, ball);
      isFavorited = true;
    }

    this._favoriteBalls.set(currentFavorites);
    this.saveFavoritesToStorage();

    return isFavorited;
  }

  addBallFavorite(ball: Ball): void {
    const ballKey = keyOf(ball);
    const currentFavorites = new Map(this._favoriteBalls());
    currentFavorites.set(ballKey, ball);
    this._favoriteBalls.set(currentFavorites);
    this.saveFavoritesToStorage();
  }

  removeBallFavorite(ballId: string, coreWeight: string): void {
    const ballKey = `${ballId}-${coreWeight}`;
    const currentFavorites = new Map(this._favoriteBalls());
    currentFavorites.delete(ballKey);
    this._favoriteBalls.set(currentFavorites);
    this.saveFavoritesToStorage();
  }

  updateFavoriteBalls(balls: Ball[]): void {
    const current = this._favoriteBalls();
    const updates = balls.filter((ball) => current.has(keyOf(ball)));
    if (updates.length === 0) return;
    const next = new Map(current);
    for (const ball of updates) next.set(keyOf(ball), ball);
    this._favoriteBalls.set(next);
    this.saveFavoritesToStorage();
  }

  getFavoriteBallKeys(): string[] {
    return Array.from(this._favoriteBalls().keys());
  }

  getFavoriteBalls(): Ball[] {
    return Array.from(this._favoriteBalls().values());
  }

  private loadPatternsFromStorage(): string[] {
    if (typeof localStorage === 'undefined') return [];

    const savedPatterns = localStorage.getItem('favoritePatterns');
    if (!savedPatterns) return [];

    try {
      const parsed: unknown[] = JSON.parse(savedPatterns);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (typeof parsed[0] === 'string') {
          // Old format — return URLs for async migration
          return parsed as string[];
        } else if (typeof parsed[0] === 'object' && parsed[0] !== null) {
          // Saved before the API sent ids, they have only their url; the id comes from it.
          const map = new Map<string, PatternSummary>((parsed as PatternSummary[]).map(withPatternId).map((p) => [p.id, p]));
          this._favoritePatterns.set(map);
        }
      }
    } catch (error) {
      console.warn('Failed to parse saved favorite patterns:', error);
    }
    return [];
  }

  private loadBallsFromStorage(): string[] {
    if (typeof localStorage === 'undefined') return [];

    const savedBalls = localStorage.getItem('favoriteBalls');
    if (!savedBalls) return [];

    try {
      const parsed: unknown[] = JSON.parse(savedBalls);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (typeof parsed[0] === 'string') {
          // Old format — return keys for async migration
          return parsed as string[];
        } else if (typeof parsed[0] === 'object' && parsed[0] !== null) {
          const map = new Map<string, Ball>((parsed as SavedBall[]).map(toStoredBall).map((b) => [keyOf(b), b]));
          this._favoriteBalls.set(map);
        }
      }
    } catch (error) {
      console.warn('Failed to parse saved favorite balls:', error);
    }
    return [];
  }

  private async migrateOldPatternFavorites(urls: string[]): Promise<void> {
    const results = await Promise.all(urls.map((url) => this.patternService.getPatternData(patternIdFromUrl(url))));
    const valid = results.filter((p) => !!p.id);
    this._favoritePatterns.set(new Map(valid.map((p) => [p.id, p])));
    this.saveFavoritesToStorage();
  }

  private async migrateOldBallFavorites(keys: string[]): Promise<void> {
    const weightGroups = new Map<number, string[]>();
    for (const key of keys) {
      const lastDash = key.lastIndexOf('-');
      if (lastDash === -1) continue;
      const weight = parseInt(key.slice(lastDash + 1), 10);
      if (isNaN(weight)) continue;
      const ballId = key.slice(0, lastDash);
      if (!weightGroups.has(weight)) weightGroups.set(weight, []);
      weightGroups.get(weight)!.push(ballId);
    }

    const matched: Ball[] = [];
    try {
      const allIds = [...weightGroups.values()].flat();
      const balls = await this.ballService.getBallsByIds(allIds);
      for (const [weight, ballIds] of weightGroups) {
        const idSet = new Set(ballIds);
        matched.push(...balls.filter((b) => idSet.has(b.ball_id) && Number(b.core_weight) === weight));
      }
    } catch {
      // keep the old favorites keys if the lookup fails; it's retried on the next start
    }

    if (matched.length > 0) {
      this._favoriteBalls.set(new Map(matched.map((b) => [keyOf(b), b])));
      this.saveFavoritesToStorage();
    }
  }

  private saveFavoritesToStorage(): void {
    if (typeof localStorage !== 'undefined') {
      const patternsArray = Array.from(this._favoritePatterns().values());
      localStorage.setItem('favoritePatterns', JSON.stringify(patternsArray));

      const ballsArray = Array.from(this._favoriteBalls().values());
      localStorage.setItem('favoriteBalls', JSON.stringify(ballsArray));
    }
  }
}

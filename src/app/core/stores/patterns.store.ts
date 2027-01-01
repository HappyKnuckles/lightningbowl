import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Pattern, PatternSummary } from 'src/app/core/models/pattern.model';
import { CacheService } from 'src/app/core/services/cache/cache.service';
import { NetworkService } from 'src/app/core/services/network/network.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { PatternService } from 'src/app/core/services/pattern/pattern.service';
import { StorageKeys } from 'src/app/core/services/storage/storage-keys';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { countPatternUsage, rankByUsage } from 'src/app/core/utils/game-utils/usage.utils';
import { mapWithConcurrency } from 'src/app/core/utils/async-utils/concurrency.utils';
import { isResolvedPattern, patternTitleKey, toPatternSummary } from 'src/app/core/utils/pattern-utils/known-pattern.utils';
import { GamesStore } from './games.store';

/** Parallel API searches while resolving the patterns named in games. */
const RESOLVE_CONCURRENCY = 4;

/** Caches of the full pattern list and chart map, which the app no longer loads. */
const LEGACY_CACHE_KEYS = ['all_patterns', 'pattern_image_map'];
/** Cached list pages and searches (with oil rows), which the app no longer keeps: offline it searches the known patterns. */
const LEGACY_CACHE_PREFIXES = ['patterns_page_', 'patterns_search_', 'pattern_search_'];

/**
 * Patterns the app works with offline. Online, the pattern page and the pickers page through the pattern API; offline, and
 * everywhere else, the app uses the known patterns: favorites, patterns picked in pickers and patterns named in games
 * (resolved on demand), which are persisted.
 */
@Injectable({ providedIn: 'root' })
export class PatternsStore {
  readonly #storageRepository = inject(StorageRepository);
  readonly #patternService = inject(PatternService);
  readonly #networkService = inject(NetworkService);
  readonly #cacheService = inject(CacheService);
  readonly #gamesStore = inject(GamesStore);
  readonly #favoritesService = inject(FavoritesService);

  /** Patterns picked or resolved, persisted under `StorageKeys.patternCache`. */
  readonly #cached = signal<PatternSummary[]>([]);

  /** Favorites, then the cached patterns, one per title. */
  readonly knownPatterns = computed<PatternSummary[]>(() => {
    const favorites = this.#favoritesService.patterns.all();
    const favoriteKeys = new Set(favorites.map((pattern) => patternTitleKey(pattern.title)));
    return [...favorites, ...this.#cached().filter((pattern) => !favoriteKeys.has(patternTitleKey(pattern.title)))];
  });
  readonly #knownByTitle = computed(() => new Map(this.knownPatterns().map((pattern) => [patternTitleKey(pattern.title), pattern])));

  /** Categories from the API, once loaded. */
  readonly #apiCategories = signal<string[]>([]);

  /** Categories to choose from: the API's once loaded, else those of the known patterns. */
  readonly categories = computed(() => {
    const loaded = this.#apiCategories();
    if (loaded.length > 0) return loaded;
    const known = this.knownPatterns().map((pattern) => pattern.category ?? '');
    return [...new Set(known.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  });

  /** The categories as items of the generic typeahead. */
  readonly categoryItems = computed(() => this.categories().map((name) => ({ name })));

  /** Titles of the patterns played in games, most played first (ties: most recently played). */
  readonly #playedTitles = computed(() => {
    const usage = countPatternUsage(this.#gamesStore.games());
    return rankByUsage([...usage.keys()], usage, (title) => title);
  });

  /**
   * The bowler's patterns for pickers and suggestions: the ones played in games, most played first, then
   * the other known ones (favorites first, then e.g. one just picked for a game not saved yet). A played
   * pattern that isn't resolved yet comes as its title alone.
   */
  readonly myPatterns = computed<Partial<Pattern>[]>(() => {
    const known = this.#knownByTitle();
    const played = this.#playedTitles().map((title): Partial<Pattern> => known.get(patternTitleKey(title)) ?? { title });
    const playedKeys = new Set(played.map((pattern) => patternTitleKey(pattern.title!)));
    return [...played, ...this.knownPatterns().filter((pattern) => !playedKeys.has(patternTitleKey(pattern.title)))];
  });

  /** Chart image per title, for the known patterns. */
  readonly patternImageMap = computed<Record<string, string>>(() =>
    Object.fromEntries(
      this.knownPatterns()
        .filter((pattern) => pattern.chart_standard)
        .map((pattern) => [pattern.title, pattern.chart_standard]),
    ),
  );

  readonly #loaded = signal(false);

  /** Titles searched on the API since the app was last online, found or not, so they aren't searched again. */
  readonly #searched = new Set<string>();

  constructor() {
    // Resolve the patterns named in games once loaded, again when games name new ones, and after reconnecting.
    effect(() => {
      if (!this.#loaded()) return;
      const titles = this.#playedTitles();
      if (this.#networkService.isOffline) {
        this.#searched.clear();
        return;
      }
      untracked(() => void this.resolvePatternTitles(titles));
    });
  }

  /** Loads the categories from the API, once it has answered with some. */
  async loadCategories(): Promise<void> {
    if (this.#apiCategories().length > 0 || this.#networkService.isOffline) return;
    const categories = await this.#patternService.getPatternCategories();
    if (!Array.isArray(categories)) return;
    this.#apiCategories.set(categories.filter((category) => typeof category === 'string' && category).sort((a, b) => a.localeCompare(b)));
  }

  async loadPatternCache(): Promise<void> {
    try {
      this.#cached.set((await this.#storageRepository.get<PatternSummary[]>(StorageKeys.patternCache)) ?? []);
      await this.#deleteLegacyCaches();
    } catch (error) {
      console.error('Error loading pattern cache:', error);
    } finally {
      this.#loaded.set(true);
    }
  }

  /**
   * Adds patterns to the persisted known patterns (replacing older copies of the same title), without
   * their oil rows. Patterns that are only a title (not resolved yet) are skipped.
   */
  async rememberPatterns(patterns: readonly Partial<Pattern>[]): Promise<void> {
    const fresh = patterns.filter(isResolvedPattern).map(toPatternSummary);
    if (fresh.length === 0) return;
    const freshKeys = new Set(fresh.map((pattern) => patternTitleKey(pattern.title)));
    const merged = [...fresh, ...this.#cached().filter((pattern) => !freshKeys.has(patternTitleKey(pattern.title)))];
    this.#cached.set(merged);
    try {
      await this.#storageRepository.set(StorageKeys.patternCache, merged);
    } catch (error) {
      console.error('Error saving pattern cache:', error);
    }
  }

  /**
   * Looks up titles that aren't known yet on the pattern API and remembers what it finds,
   * so pickers and charts have them, also offline afterwards. Each title is searched once while online.
   */
  async resolvePatternTitles(titles: readonly string[]): Promise<void> {
    if (this.#networkService.isOffline) return;
    const known = this.#knownByTitle();
    const missing = [...new Set(titles.filter((title) => title?.trim()))].filter(
      (title) => !known.has(patternTitleKey(title)) && !this.#searched.has(patternTitleKey(title)),
    );
    if (missing.length === 0) return;
    missing.forEach((title) => this.#searched.add(patternTitleKey(title)));

    // findPatternByTitle never throws: a failed search finds nothing
    const found = await mapWithConcurrency(missing, RESOLVE_CONCURRENCY, (title) => this.#patternService.findPatternByTitle(title));
    await this.rememberPatterns(found.filter((pattern): pattern is PatternSummary => !!pattern));
  }

  async #deleteLegacyCaches(): Promise<void> {
    const { keys } = await this.#cacheService.getCacheInfo();
    const legacy = keys.filter((key) => LEGACY_CACHE_KEYS.includes(key) || LEGACY_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix)));
    await Promise.all(legacy.map((key) => this.#cacheService.delete(key)));
  }
}

import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Game } from 'src/app/core/models/game.model';
import { Pattern, PatternSummary } from 'src/app/core/models/pattern.model';
import { CacheService } from 'src/app/core/services/cache/cache.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { NetworkService } from 'src/app/core/services/network/network.service';
import { PatternService } from 'src/app/core/services/pattern/pattern.service';
import { StorageKeys } from 'src/app/core/services/storage/storage-keys';
import { StorageRepository } from 'src/app/core/services/storage/storage.repository';
import { makeGame, makePattern } from 'src/testing/fixtures';
import { createSpyObj, SpyObj } from 'src/testing/spy-obj';
import { GamesStore } from './games.store';
import { PatternsStore } from './patterns.store';

const summary = (overrides: Partial<Pattern>): PatternSummary => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { forwards_data, reverse_data, ...rest } = makePattern(overrides);
  return rest;
};

describe('PatternsStore', () => {
  let store: PatternsStore;
  let patternService: SpyObj<PatternService>;
  let storage: SpyObj<StorageRepository>;
  let cacheService: SpyObj<CacheService>;
  let games: ReturnType<typeof signal<Game[]>>;
  let online: ReturnType<typeof signal<boolean>>;
  let favorites: ReturnType<typeof signal<Map<string, PatternSummary>>>;
  /** What the API finds per title; anything else isn't found. */
  let catalog: PatternSummary[];

  const played = (...titles: string[][]) => games.set(titles.map((patterns, i) => makeGame({ gameId: `g${i}`, date: i, patterns })));

  beforeEach(() => {
    catalog = [];
    games = signal<Game[]>([]);
    online = signal(true);
    favorites = signal(new Map<string, PatternSummary>());

    patternService = createSpyObj<PatternService>(['findPatternByTitle', 'getPatternCategories']);
    patternService.findPatternByTitle.mockImplementation(async (title) => catalog.find((p) => p.title.toLowerCase() === title.toLowerCase()));

    storage = createSpyObj<StorageRepository>(['get', 'set']);
    storage.get.mockResolvedValue(null);
    storage.set.mockResolvedValue(undefined);

    cacheService = createSpyObj<CacheService>(['delete', 'getCacheInfo']);
    cacheService.delete.mockResolvedValue(undefined);
    cacheService.getCacheInfo.mockResolvedValue({ count: 0, keys: [] });

    TestBed.configureTestingModule({
      providers: [
        { provide: PatternService, useValue: patternService },
        { provide: StorageRepository, useValue: storage },
        { provide: CacheService, useValue: cacheService },
        { provide: GamesStore, useValue: { games } },
        { provide: FavoritesService, useValue: { patterns: { all: computed(() => [...favorites().values()]) } } },
        {
          provide: NetworkService,
          useValue: {
            get isOnline() {
              return online();
            },
            get isOffline() {
              return !online();
            },
          },
        },
      ],
    });
    store = TestBed.inject(PatternsStore);
  });

  /** Runs the store's effect and waits for the lookups it starts. */
  async function settle(): Promise<void> {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  }

  describe('loadPatternCache', () => {
    it('loads the persisted patterns and drops the old list caches, but not opened patterns', async () => {
      const shark = summary({ id: 'shark', url: 'shark', title: 'Shark', chart_standard: 'shark.png' });
      storage.get.mockResolvedValue([shark]);
      cacheService.getCacheInfo.mockResolvedValue({
        count: 6,
        keys: ['all_patterns', 'pattern_image_map', 'patterns_page_1_title_asc', 'pattern_search_shark_title_asc', 'pattern_abc', 'balls_x'],
      });

      await store.loadPatternCache();

      expect(storage.get).toHaveBeenCalledWith(StorageKeys.patternCache);
      expect(store.myPatterns()).toEqual([shark]);
      expect(store.patternImageMap()).toEqual({ Shark: 'shark.png' });
      expect(cacheService.delete.mock.calls.map(([key]) => key)).toEqual([
        'all_patterns',
        'pattern_image_map',
        'patterns_page_1_title_asc',
        'pattern_search_shark_title_asc',
      ]);
    });

    it('starts empty when storage fails', async () => {
      storage.get.mockRejectedValue(new Error('broken'));

      await store.loadPatternCache();

      expect(store.myPatterns()).toEqual([]);
    });
  });

  describe('knownPatterns', () => {
    it('are the favorites, then the cached patterns, one per title', async () => {
      favorites.set(new Map([['fav', summary({ id: 'fav', title: 'Shark' })]]));
      storage.get.mockResolvedValue([summary({ id: 'cached-shark', title: 'shark' }), summary({ id: 'picked', title: 'Picked' })]);
      await store.loadPatternCache();

      expect(store.knownPatterns().map((p) => p.id)).toEqual(['fav', 'picked']);
    });
  });

  describe('categories', () => {
    it("are the API's once loaded, else those of the known patterns", async () => {
      storage.get.mockResolvedValue([
        summary({ id: 'a', title: 'Shark', category: 'Sport' }),
        summary({ id: 'b', title: 'Typical', category: 'House' }),
      ]);
      await store.loadPatternCache();
      expect(store.categories()).toEqual(['House', 'Sport']);

      patternService.getPatternCategories.mockResolvedValue(['Sport', 'Challenge', 'House']);
      await store.loadCategories();
      expect(store.categoryItems()).toEqual([{ name: 'Challenge' }, { name: 'House' }, { name: 'Sport' }]);
    });
  });

  describe('myPatterns', () => {
    it('lists played patterns by usage, then the other known ones, with unresolved titles as the title alone', async () => {
      online.set(false);
      favorites.set(new Map([['fav', summary({ id: 'fav', title: 'Favorite' })]]));
      storage.get.mockResolvedValue([
        summary({ id: 'picked', url: 'picked', title: 'Picked' }),
        summary({ id: 'shark', url: 'shark', title: 'Shark' }),
      ]);
      await store.loadPatternCache();
      played(['Cheetah'], ['Shark'], ['Shark']);

      expect(store.myPatterns().map((p) => p.title)).toEqual(['Shark', 'Cheetah', 'Favorite', 'Picked']);
      expect(store.myPatterns()[1]).toEqual({ title: 'Cheetah' });
    });
  });

  describe('rememberPatterns', () => {
    it('persists picked patterns without oil rows and replaces older copies', async () => {
      await store.rememberPatterns([makePattern({ id: 'shark', url: 'shark', title: 'Shark', chart_standard: 'old.png' })]);
      await store.rememberPatterns([makePattern({ id: 'shark', url: 'shark', title: 'Shark', chart_standard: 'new.png' })]);

      const saved = storage.set.mock.lastCall![1] as PatternSummary[];
      expect(saved).toHaveLength(1);
      expect(saved[0].chart_standard).toBe('new.png');
      expect('forwards_data' in saved[0]).toBe(false);
    });

    it('skips patterns that are only a title', async () => {
      await store.rememberPatterns([{ title: 'Cheetah' }]);

      expect(storage.set).not.toHaveBeenCalled();
    });
  });

  describe('resolving the patterns named in games', () => {
    it('looks up unknown titles once loaded and remembers what it finds', async () => {
      catalog = [summary({ id: 'shark', url: 'shark', title: 'Shark', chart_standard: 'shark.png' })];
      played(['Shark', 'Gone']);
      await settle();
      expect(patternService.findPatternByTitle).not.toHaveBeenCalled();

      await store.loadPatternCache();
      await settle();

      expect(patternService.findPatternByTitle).toHaveBeenCalledTimes(2);
      expect(store.myPatterns()[0].url).toBe('shark');
      expect(store.patternImageMap()).toEqual({ Shark: 'shark.png' });
    });

    it('searches each title once while online, and again after reconnecting', async () => {
      await store.loadPatternCache();
      played(['Gone']);
      await settle();
      played(['Gone'], ['Gone']);
      await settle();
      expect(patternService.findPatternByTitle).toHaveBeenCalledTimes(1);

      online.set(false);
      await settle();
      online.set(true);
      await settle();

      expect(patternService.findPatternByTitle).toHaveBeenCalledTimes(2);
    });

    it("doesn't search offline", async () => {
      online.set(false);
      await store.loadPatternCache();
      played(['Shark']);
      await settle();

      expect(patternService.findPatternByTitle).not.toHaveBeenCalled();
    });
  });
});

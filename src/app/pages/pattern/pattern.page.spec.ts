import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular';
import { vi } from 'vitest';
import { Pattern, PatternSummary } from 'src/app/core/models/pattern.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { NetworkService } from 'src/app/core/services/network/network.service';
import { PatternService } from 'src/app/core/services/pattern/pattern.service';
import { PatternFilterService } from 'src/app/core/services/pattern-filter/pattern-filter.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { makePattern } from 'src/testing/fixtures';
import { PatternPage } from './pattern.page';
import { createSpyObj } from '../../../testing/spy-obj';

const summary = (n: number, overrides: Partial<Pattern> = {}): PatternSummary => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { forwards_data, reverse_data, ...rest } = makePattern({ id: `u${n}`, url: `u${n}`, title: `Pattern ${n}`, ...overrides });
  return rest;
};
/** A v2 list page: `count` patterns from `from` on, page `number` (from 0) of `total` patterns in pages of `size`. */
const page = (total: number, from: number, count: number, number = 0, size = 50) => ({
  content: Array.from({ length: count }, (_, i) => summary(from + i)),
  page: { number, size, totalElements: total, totalPages: Math.ceil(total / size) },
});
const search = (value: string) => new CustomEvent('ionInput', { detail: { value } });

describe('PatternPage', () => {
  let component: PatternPage;
  let fixture: ComponentFixture<PatternPage>;
  let myPatterns: ReturnType<typeof signal<Partial<Pattern>[]>>;
  let knownPatterns: ReturnType<typeof signal<PatternSummary[]>>;
  let online: ReturnType<typeof signal<boolean>>;
  let patternService: ReturnType<typeof createSpyObj<PatternService>>;

  afterEach(() => localStorage.removeItem('pattern-filter'));

  beforeEach(async () => {
    localStorage.removeItem('pattern-filter');
    myPatterns = signal<Partial<Pattern>[]>([]);
    knownPatterns = signal<PatternSummary[]>([]);
    online = signal(true);
    patternService = createSpyObj<PatternService>(['searchPatterns', 'getPatternData']);
    patternService.searchPatterns.mockResolvedValue(page(0, 1, 0));
    const favoriteIds = new Set(['fav-1']);

    await TestBed.configureTestingModule({
      imports: [PatternPage],
      providers: [
        { provide: PatternService, useValue: patternService },
        { provide: PatternsStore, useValue: { myPatterns, knownPatterns } },
        { provide: ToastService, useValue: createSpyObj(['showToast']) },
        { provide: LoadingService, useValue: { isLoading: signal(false) } },
        { provide: HapticService, useValue: createSpyObj(['vibrate']) },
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
        {
          provide: FavoritesService,
          useValue: {
            patterns: { keys: () => [...favoriteIds], has: (pattern: PatternSummary) => favoriteIds.has(pattern.id), toggle: vi.fn() },
          },
        },
        { provide: AnalyticsService, useValue: createSpyObj(['trackEvent', 'trackPatternLookup']) },
        ModalController,
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PatternPage);
    component = fixture.componentInstance;
    component.content = { scrollToTop: vi.fn() } as never;
  });

  it("builds search suggestions from the bowler's pattern titles", () => {
    myPatterns.set([{ title: 'PBA Shark' }, { title: 'Kegel Main Street' }, { title: 'PBA Cheetah 35' }]);

    component.searchTerm.set('pba');

    expect(component.searchSuggestions()).toEqual(['PBA Shark', 'PBA Cheetah 35']);
  });

  describe('online: the API searches, sorts and pages', () => {
    it('reloads the list when the search changes', async () => {
      fixture.detectChanges();
      component.searchPatterns(search('shark'));
      fixture.detectChanges();

      await vi.waitFor(() =>
        expect(patternService.searchPatterns).toHaveBeenLastCalledWith({
          page: 0,
          search: 'shark',
          sortField: 'relevance',
          sortDirection: 'desc',
          favorites: [],
          filters: {},
        }),
      );
    });

    it('loads more pages for the same query, and knows when all matches are there', async () => {
      patternService.searchPatterns.mockResolvedValueOnce(page(3, 1, 2, 0, 2)).mockResolvedValueOnce(page(3, 3, 1, 1, 2));
      component.searchTerm.set('shark');

      await component.loadFirstPage();
      expect(component.hasMoreData()).toBe(true);

      const complete = vi.fn();
      await component.loadMore({ target: { complete } } as never);
      expect(patternService.searchPatterns).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, search: 'shark' }));
      expect(component.displayedPatterns().map((p) => p.id)).toEqual(['u1', 'u2', 'u3']);
      expect(component.hasMoreData()).toBe(false);
      expect(complete).toHaveBeenCalled();
    });

    it('drops an answer that comes in after a newer query', async () => {
      let answerOld!: (value: ReturnType<typeof page>) => void;
      patternService.searchPatterns.mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve))).mockResolvedValueOnce(page(1, 9, 1));

      const old = component.loadFirstPage();
      await component.loadFirstPage();
      answerOld(page(50, 1, 50));
      await old;

      expect(component.patterns().map((p) => p.id)).toEqual(['u9']);
    });

    it('sorts a search by best match, and goes back to the previous sort when it is cleared', () => {
      component.currentSortOption.set({ field: 'distance', direction: 'desc', label: 'Distance (High to Low)' } as never);

      component.searchPatterns(search('shark'));
      expect(component.currentSortOption().label).toBe('Best Match');
      expect(component.sortOptions()[0].label).toBe('Best Match');

      component.searchPatterns(search(''));
      expect(component.currentSortOption().label).toBe('Distance (High to Low)');
      expect(component.sortOptions().some((o) => o.label === 'Best Match')).toBe(false);
    });

    it('sends the filters to the API and reloads when they change', async () => {
      const filterService = TestBed.inject(PatternFilterService);
      filterService.filters.update((f) => ({ ...f, categories: ['House'], minDistance: 38 }));
      fixture.detectChanges();

      await vi.waitFor(() =>
        expect(patternService.searchPatterns).toHaveBeenLastCalledWith(
          expect.objectContaining({ page: 0, filters: { category: ['House'], minDistance: 38 } }),
        ),
      );
      expect(component.isFilterActive()).toBe(true);
    });

    it('asks the API to put the favorites first, also while searching', async () => {
      await component.loadFirstPage();
      expect(patternService.searchPatterns).toHaveBeenLastCalledWith(expect.objectContaining({ favorites: [] }));

      component.onFavoritesFirstChange(true);
      component.searchTerm.set('shark');
      await component.loadFirstPage();
      expect(patternService.searchPatterns).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'shark', favorites: ['fav-1'] }));
    });
  });

  describe('offline: search and sort run over the known patterns', () => {
    beforeEach(() => {
      online.set(false);
      knownPatterns.set([
        summary(1, { title: 'Shark', distance: '48' }),
        summary(2, { id: 'fav-1', title: 'Cheetah', distance: '35' }),
        summary(3, { title: 'Scorpion', distance: '42' }),
      ]);
    });

    it('lists the known patterns sorted, favorites first when asked', () => {
      expect(component.displayedPatterns().map((p) => p.title)).toEqual(['Cheetah', 'Scorpion', 'Shark']);

      component.favoritesFirst.set(true);
      component.currentSortOption.set({ field: 'distance', direction: 'desc', label: 'Distance (High to Low)' } as never);
      expect(component.displayedPatterns().map((p) => p.title)).toEqual(['Cheetah', 'Shark', 'Scorpion']);
      expect(component.hasMoreData()).toBe(false);
    });

    it('filters them without the API', () => {
      TestBed.inject(PatternFilterService).filters.update((f) => ({ ...f, minDistance: 40 }));

      expect(component.displayedPatterns().map((p) => p.title)).toEqual(['Scorpion', 'Shark']);
      expect(patternService.searchPatterns).not.toHaveBeenCalled();
    });

    it('searches them without the API, matching favorites first when asked', () => {
      knownPatterns.set([
        summary(1, { title: 'PBA Shark' }),
        summary(2, { id: 'fav-1', title: 'USBC Shark Modified' }),
        summary(3, { title: 'Cheetah' }),
      ]);

      component.searchPatterns(search('shark'));
      expect(component.displayedPatterns().map((p) => p.title)).toEqual(['PBA Shark', 'USBC Shark Modified']);

      component.favoritesFirst.set(true);
      expect(component.displayedPatterns().map((p) => p.title)).toEqual(['USBC Shark Modified', 'PBA Shark']);
      expect(patternService.searchPatterns).not.toHaveBeenCalled();
    });

    it('disables the search when nothing is known', () => {
      expect(component.searchDisabled()).toBe(false);
      knownPatterns.set([]);
      expect(component.searchDisabled()).toBe(true);
    });
  });

  it('loads the oil rows when a pattern is opened', async () => {
    const full = { ...summary(1), forwards_data: [], reverse_data: [] } as Pattern;
    patternService.getPatternData.mockResolvedValue(full);

    await component.openPattern(summary(1));

    expect(patternService.getPatternData).toHaveBeenCalledWith('u1');
    expect(component.selectedPatternDetail()).toBe(full);
  });
});

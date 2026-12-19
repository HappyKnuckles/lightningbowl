import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { AlertController, ModalController } from '@ionic/angular/lazy';
import { of } from 'rxjs';
import { Ball, BallPage } from 'src/app/core/models/ball.model';
import { BallSortField, BallSortOption, SortDirection } from 'src/app/core/models/sort.model';
import { ArsenalPickerService } from 'src/app/core/services/arsenal-picker/arsenal-picker.service';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { BallFilterService } from 'src/app/core/services/ball-filter/ball-filter.service';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { NetworkService } from 'src/app/core/services/network/network.service';
import { BallSortService } from 'src/app/core/services/sort/ball-sort.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { makeBall } from 'src/testing/fixtures';
import { BallsPage } from './balls.page';
import { vi } from 'vitest';
import { createSpyObj, SpyObj } from '../../../testing/spy-obj';

describe('BallsPage', () => {
  let component: BallsPage;
  let fixture: ComponentFixture<BallsPage>;
  let favoritesService: { balls: { toggle: ReturnType<typeof vi.fn>; has: ReturnType<typeof vi.fn>; keys: () => string[] } };
  let knownBalls: ReturnType<typeof signal<Ball[]>>;
  let online: ReturnType<typeof signal<boolean>>;
  let ballService: SpyObj<BallService>;
  let arsenal: ReturnType<typeof signal<Ball[]>>;
  let addBallsToArsenal: ReturnType<typeof vi.fn>;
  let toastService: SpyObj<ToastService>;
  let alertRole: string;
  let alertCreate: ReturnType<typeof vi.fn>;
  let chooseForNewBalls: ReturnType<typeof vi.fn>;

  const ball = (name: string): Ball => ({ ball_id: name, ball_name: name, core_weight: '15' }) as Ball;
  const page = (content: Ball[], number = 0, totalPages = 1): BallPage => ({
    content,
    page: { number, size: 50, totalElements: totalPages * 50, totalPages },
  });
  const infiniteEvent = () => ({ target: { complete: vi.fn() } }) as never;
  const newestFirst: BallSortOption = { field: BallSortField.RELEASE_DATE, direction: SortDirection.DESC, label: 'Newest First' };
  const bestMatch: BallSortOption = { field: BallSortField.RELEVANCE, direction: SortDirection.DESC, label: 'Best Match' };
  const rgHighFirst: BallSortOption = { field: BallSortField.CORE_RG, direction: SortDirection.DESC, label: 'RG (High to Low)' };

  beforeEach(async () => {
    knownBalls = signal<Ball[]>([]);
    arsenal = signal<Ball[]>([]);
    addBallsToArsenal = vi.fn().mockImplementation((balls: Ball[]) => Promise.resolve({ added: balls, failed: [] }));
    alertRole = 'cancel';
    chooseForNewBalls = vi.fn().mockResolvedValue(['a1']);
    alertCreate = vi
      .fn()
      .mockImplementation(() => Promise.resolve({ present: () => Promise.resolve(), onDidDismiss: () => Promise.resolve({ role: alertRole }) }));
    online = signal(true);
    const mockBallsStore = {
      url: '',
      knownBalls,
      arsenal,
      addBallsToArsenal,
      refreshKnownBalls: vi.fn().mockResolvedValue(undefined),
      refreshSavedBalls: vi.fn().mockResolvedValue(undefined),
      loadArsenal: vi.fn().mockResolvedValue(undefined),
    };
    const mockBallFilterService = {
      filters: signal({}),
      defaultFilters: {},
      filteredBalls: vi.fn().mockReturnValue([]),
      activeFilterCount: vi.fn().mockReturnValue(0),
    };
    const favoritesServiceSpy = { balls: { toggle: vi.fn(), has: vi.fn(() => false), keys: () => [] as string[] } };
    const toastServiceSpy = createSpyObj(['showToast']);
    const ballServiceSpy = createSpyObj<BallService>(['searchBalls', 'getBallsByCore', 'getBallsByCoverstock', 'getBallsByMovementPattern']);
    ballServiceSpy.searchBalls.mockResolvedValue(page([]));
    const loadingServiceSpy = createSpyObj(['setLoading']);
    const hapticServiceSpy = createSpyObj(['vibrate']);
    const sortServiceSpy = createSpyObj<BallSortService>(['sortBalls'], { BALL_SORT_OPTIONS: [newestFirst], BEST_MATCH_OPTION: bestMatch });
    sortServiceSpy.sortBalls.mockImplementation((balls: Ball[]) => balls);
    const networkServiceSpy = {
      get isOnline() {
        return online();
      },
      get isOffline() {
        return !online();
      },
    };
    const analyticsServiceSpy = createSpyObj(['trackEvent', 'trackBallSearch']);

    await TestBed.configureTestingModule({
      imports: [BallsPage],
      providers: [
        { provide: FavoritesService, useValue: favoritesServiceSpy },
        { provide: ToastService, useValue: toastServiceSpy },
        { provide: BallService, useValue: ballServiceSpy },
        { provide: BallFilterService, useValue: mockBallFilterService },
        { provide: BallsStore, useValue: mockBallsStore },
        { provide: LoadingService, useValue: loadingServiceSpy },
        { provide: HapticService, useValue: hapticServiceSpy },
        { provide: BallSortService, useValue: sortServiceSpy },
        { provide: NetworkService, useValue: networkServiceSpy },
        { provide: AnalyticsService, useValue: analyticsServiceSpy },
        { provide: ActivatedRoute, useValue: { queryParams: of({}) } },
        ModalController,
        { provide: AlertController, useValue: { create: alertCreate } },
        { provide: ArsenalPickerService, useValue: { chooseForNewBalls } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BallsPage);
    component = fixture.componentInstance;
    favoritesService = TestBed.inject(FavoritesService) as unknown as typeof favoritesService;
    ballService = TestBed.inject(BallService) as SpyObj<BallService>;
    toastService = TestBed.inject(ToastService) as SpyObj<ToastService>;
  });

  describe('arsenal', () => {
    const phaze = makeBall({ ball_id: 'p', key: 'p-15', ball_name: 'Phaze II', core_weight: '15' });
    const owned = (arsenalId: string) => ({ ...phaze, arsenalId });

    it('counts how many of each ball the arsenal has', () => {
      arsenal.set([owned('one'), owned('two'), makeBall({ ball_id: 'z', key: 'z-15', arsenalId: 'zen' })]);

      expect(component.ownedCounts()).toEqual({ 'p-15': 2, 'z-15': 1 });
    });

    it('adds a ball the bowler does not have without asking', async () => {
      await component.saveBallToArsenal(phaze);

      expect(alertCreate).not.toHaveBeenCalled();
      expect(addBallsToArsenal).toHaveBeenCalledWith([phaze], { allowTwin: false, arsenalIds: ['a1'] });
      expect(toastService.showToast).toHaveBeenCalledWith('Phaze II added to Arsenal.', 'add');
    });

    it('adds another one of an owned ball only after asking', async () => {
      arsenal.set([owned('one')]);

      await component.saveBallToArsenal(phaze);
      expect(addBallsToArsenal).not.toHaveBeenCalled();

      alertRole = 'confirm';
      await component.saveBallToArsenal(phaze);
      expect(addBallsToArsenal).toHaveBeenCalledWith([phaze], { allowTwin: true, arsenalIds: ['a1'] });
    });

    it('adds nothing when the bowler picks no arsenal', async () => {
      chooseForNewBalls.mockResolvedValue(null);

      await component.saveBallToArsenal(phaze);

      expect(addBallsToArsenal).not.toHaveBeenCalled();
    });

    it('tells the user when the ball could not be saved', async () => {
      addBallsToArsenal.mockResolvedValue({ added: [], failed: [phaze] });

      await component.saveBallToArsenal(phaze);

      expect(toastService.showToast).toHaveBeenCalledWith(TOAST_MESSAGES.ballSaveError, 'bug', true);
    });
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should toggle favorite and show appropriate toast', () => {
    const mockBall = ball('Test Ball');
    const mockEvent = { stopPropagation: vi.fn() } as unknown as Event;
    favoritesService.balls.toggle.mockReturnValue(true);

    component.toggleFavorite(mockEvent, mockBall);

    expect(mockEvent.stopPropagation).toHaveBeenCalled();
    expect(favoritesService.balls.toggle).toHaveBeenCalledWith(mockBall);
  });

  it('keeps the search enabled online, where the API searches', () => {
    expect(component.searchDisabled()).toBe(false);
  });

  it('disables the search offline when there are no known balls', () => {
    online.set(false);
    expect(component.searchDisabled()).toBe(true);

    knownBalls.set([ball('Zen')]);

    expect(component.searchDisabled()).toBe(false);
  });

  it('builds search suggestions from known balls', () => {
    knownBalls.set([ball('Phaze II'), ball('Zen'), ball('Hammer Phaze')]);

    component.searchTerm.set('phaze');

    expect(component.searchSuggestions()).toEqual(['Phaze II', 'Hammer Phaze']);
  });

  it('loads the first page from the API and knows whether more pages exist', async () => {
    ballService.searchBalls.mockResolvedValue(page([ball('A'), ball('B')], 0, 3));

    await component.loadFirstPage();

    expect(ballService.searchBalls).toHaveBeenCalledWith(expect.objectContaining({ page: 0, size: 50 }));
    expect(component.displayedBalls().map((b) => b.ball_id)).toEqual(['A', 'B']);
    expect(component.hasMoreData()).toBe(true);
  });

  it('appends the next page on infinite scroll', async () => {
    ballService.searchBalls.mockResolvedValueOnce(page([ball('A')], 0, 2)).mockResolvedValueOnce(page([ball('B')], 1, 2));
    await component.loadFirstPage();
    const event = infiniteEvent();

    await component.loadMore(event);

    expect(ballService.searchBalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(component.displayedBalls().map((b) => b.ball_id)).toEqual(['A', 'B']);
    expect(component.hasMoreData()).toBe(false);
    expect((event as { target: { complete: () => void } }).target.complete).toHaveBeenCalled();
  });

  it('drops a response that arrives after a newer query', async () => {
    let resolveStale!: (value: BallPage) => void;
    ballService.searchBalls
      .mockReturnValueOnce(new Promise<BallPage>((resolve) => (resolveStale = resolve)))
      .mockResolvedValueOnce(page([ball('New')]));

    const stale = component.loadFirstPage();
    await component.loadFirstPage();
    resolveStale(page([ball('Old')]));
    await stale;

    expect(component.displayedBalls().map((b) => b.ball_id)).toEqual(['New']);
  });

  it('loads more of the list on screen, not of a search typed since', async () => {
    ballService.searchBalls.mockResolvedValueOnce(page([ball('A')], 0, 2)).mockResolvedValueOnce(page([ball('B')], 1, 2));
    await component.loadFirstPage();
    // typed, but the debounced first page for it hasn't been requested yet
    component.searchTerm.set('phaze');

    await component.loadMore(infiniteEvent());

    expect(ballService.searchBalls).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(ballService.searchBalls.mock.lastCall![0]['search']).toBeUndefined();
    expect(component.displayedBalls().map((b) => b.ball_id)).toEqual(['A', 'B']);
  });

  it('does not load more while the first page of a new query is loading', async () => {
    ballService.searchBalls.mockResolvedValueOnce(page([ball('A')], 0, 3));
    await component.loadFirstPage();
    let resolveNew!: (value: BallPage) => void;
    ballService.searchBalls.mockReturnValueOnce(new Promise<BallPage>((resolve) => (resolveNew = resolve)));
    const newQuery = component.loadFirstPage();
    const event = infiniteEvent();

    await component.loadMore(event);

    expect(ballService.searchBalls).toHaveBeenCalledTimes(2);
    expect((event as { target: { complete: () => void } }).target.complete).toHaveBeenCalled();
    resolveNew(page([ball('X')], 0, 3));
    await newQuery;
    ballService.searchBalls.mockResolvedValueOnce(page([ball('Y')], 1, 3));
    await component.loadMore(infiniteEvent());
    expect(component.displayedBalls().map((b) => b.ball_id)).toEqual(['X', 'Y']);
  });

  it('waits for the filter modal to close before reloading the list, then reloads once', async () => {
    let close!: () => void;
    const modal = {
      present: vi.fn().mockResolvedValue(undefined),
      onWillDismiss: () => new Promise<void>((resolve) => (close = resolve)),
      onDidDismiss: () => new Promise<void>(() => undefined),
    };
    // the page provides its own ModalController
    vi.spyOn(component['modalCtrl'], 'create').mockResolvedValue(modal as never);

    await component.openFilterModal();
    // every slider step in the modal is a new query
    component.onQueryChange(true);
    component.onQueryChange(true);
    component.onQueryChange(true);
    expect(ballService.searchBalls).not.toHaveBeenCalled();

    close();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ballService.searchBalls).toHaveBeenCalledTimes(1);
  });

  it('does not reload after the filter modal when the filters did not change', async () => {
    let close!: () => void;
    const modal = {
      present: vi.fn().mockResolvedValue(undefined),
      onWillDismiss: () => new Promise<void>((resolve) => (close = resolve)),
      onDidDismiss: () => new Promise<void>(() => undefined),
    };
    // the page provides its own ModalController
    vi.spyOn(component['modalCtrl'], 'create').mockResolvedValue(modal as never);

    await component.openFilterModal();
    close();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(ballService.searchBalls).not.toHaveBeenCalled();
  });

  it('still reloads the list on pull-to-refresh when refreshing the cached balls fails', async () => {
    const store = TestBed.inject(BallsStore) as unknown as { refreshKnownBalls: ReturnType<typeof vi.fn> };
    store.refreshKnownBalls.mockRejectedValue(new Error('offline'));
    ballService.searchBalls.mockResolvedValue(page([ball('A')]));
    const event = { target: { complete: vi.fn() } };

    await component.handleRefresh(event as never);

    expect(ballService.searchBalls).toHaveBeenCalled();
    expect(component.displayedBalls().map((b) => b.ball_id)).toEqual(['A']);
    expect(TestBed.inject(ToastService).showToast).not.toHaveBeenCalled();
    expect(event.target.complete).toHaveBeenCalled();
  });

  it('sends the search term to the API', async () => {
    component.searchTerm.set('phaze');

    await component.loadFirstPage();

    expect(ballService.searchBalls).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'phaze' }));
  });

  it('searches known balls when offline', () => {
    online.set(false);
    knownBalls.set([ball('Phaze II'), ball('Zen')]);

    component.searchTerm.set('phaze');

    expect(component.displayedBalls().map((b) => b.ball_name)).toEqual(['Phaze II']);
    expect(ballService.searchBalls).not.toHaveBeenCalled();
  });

  it('sorts all known balls offline before showing the first hundred', () => {
    online.set(false);
    knownBalls.set(Array.from({ length: 150 }, (_, i) => ball(`Ball ${i}`)));
    TestBed.inject(BallSortService).sortBalls = vi.fn((balls: Ball[]) => [...balls].reverse()) as never;

    expect(component.displayedBalls()[0].ball_id).toBe('Ball 149');
  });

  it('pages through known balls offline', () => {
    online.set(false);
    knownBalls.set(Array.from({ length: 150 }, (_, i) => ball(`Ball ${i}`)));

    expect(component.displayedBalls().length).toBe(100);
    expect(component.hasMoreData()).toBe(true);

    void component.loadMore(infiniteEvent());

    expect(component.displayedBalls().length).toBe(150);
    expect(component.hasMoreData()).toBe(false);
  });

  describe('Best Match', () => {
    it('is selected when a search starts and offered only while searching', () => {
      expect(component.sortOptions()).toEqual([newestFirst]);

      component.searchSubject.next('phaze');

      expect(component.currentSortOption()).toEqual(bestMatch);
      expect(component.sortOptions()).toEqual([bestMatch, newestFirst]);
    });

    it('restores the previous sort when the search is cleared', () => {
      component.onSortChanged(rgHighFirst);
      component.searchSubject.next('phaze');

      component.searchSubject.next('');

      expect(component.currentSortOption()).toEqual(rgHighFirst);
    });

    it('keeps a sort picked during the search and sends it with the search', async () => {
      component.searchSubject.next('phaze');
      component.onSortChanged(rgHighFirst);

      await component.loadFirstPage();
      expect(ballService.searchBalls).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'phaze', sort: ['core_rg,desc'] }));

      component.searchSubject.next('');
      expect(component.currentSortOption()).toEqual(rgHighFirst);
    });
  });
});

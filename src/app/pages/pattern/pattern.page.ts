import { CommonModule } from '@angular/common';
import { Component, computed, OnInit, signal, untracked, ViewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import Fuse from 'fuse.js';
import { debounceTime } from 'rxjs';
import { ImpactStyle } from '@capacitor/haptics';
import { InfiniteScrollCustomEvent, RefresherCustomEvent } from '@ionic/angular/lazy';
import {
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonCardHeader,
  IonCardSubtitle,
  IonCardTitle,
  IonContent,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonItem,
  IonLabel,
  IonModal,
  IonPopover,
  IonRefresher,
  IonSearchbar,
  IonSkeletonText,
  IonSpinner,
  IonText,
  IonTitle,
  IonMenuButton,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  addOutline,
  arrowDownOutline,
  arrowUpOutline,
  chevronBack,
  documentOutline,
  ellipsisVerticalOutline,
  filterOutline,
  heart,
  heartOutline,
  linkOutline,
} from 'ionicons/icons';
import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { SearchBlurDirective } from 'src/app/core/directives/search-blur/search-blur.directive';
import { SearchHistoryDirective } from 'src/app/core/directives/search-history/search-history.directive';
import { Pattern, PatternSummary } from 'src/app/core/models/pattern.model';
import { PatternSortField, PatternSortOption, SortDirection } from 'src/app/core/models/sort.model';
import { PATTERN_FILTER_CONFIGS } from 'src/app/core/configs/filter/pattern-filter.config';
import { PatternFilterService } from 'src/app/core/services/pattern-filter/pattern-filter.service';
import { GenericFilterActiveComponent } from 'src/app/shared/components/generic-filter-active/generic-filter-active.component';
import { PatternFilterComponent } from 'src/app/shared/components/pattern-filter/pattern-filter.component';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { HapticService } from 'src/app/core/services/haptic/haptic.service';
import { LoadingService } from 'src/app/core/services/loader/loading.service';
import { NetworkService } from 'src/app/core/services/network/network.service';
import { PatternQuery, PatternService } from 'src/app/core/services/pattern/pattern.service';
import { PatternSortService } from 'src/app/core/services/sort/pattern-sort.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { buildSearchSuggestions } from 'src/app/core/utils/search-utils/suggestion.utils';
import { PatternInfoComponent } from 'src/app/shared/components/pattern-info/pattern-info.component';
import { SearchSuggestionsComponent } from 'src/app/shared/components/search-suggestions/search-suggestions.component';
import { SortHeaderComponent } from 'src/app/shared/components/sort-header/sort-header.component';
import { environment } from 'src/environments/environment';
import { PatternFormComponent } from '../../shared/components/pattern-form/pattern-form.component';
import { BowlingRefresherComponent } from '../../shared/components/bowling-refresher/bowling-refresher.component';

@Component({
  selector: 'app-pattern',
  templateUrl: './pattern.page.html',
  styleUrls: ['./pattern.page.scss'],
  imports: [
    IonLabel,
    IonItem,
    IonPopover,
    IonIcon,
    IonButton,
    IonButtons,
    IonModal,
    IonText,
    IonSearchbar,
    IonSkeletonText,
    IonSpinner,
    IonRefresher,
    IonInfiniteScrollContent,
    IonInfiniteScroll,
    IonCardContent,
    IonCardHeader,
    IonCardSubtitle,
    IonCardTitle,
    IonCard,
    IonContent,
    IonHeader,
    IonTitle,
    IonMenuButton,
    IonToolbar,
    CommonModule,
    FormsModule,
    PatternInfoComponent,
    SearchBlurDirective,
    SearchHistoryDirective,
    SearchSuggestionsComponent,
    SortHeaderComponent,
    BowlingRefresherComponent,
    GenericFilterActiveComponent,
  ],
})
export class PatternPage implements OnInit {
  @ViewChild(IonContent, { static: false }) content!: IonContent;
  /** The list loaded from the API (online). */
  patterns = signal<PatternSummary[]>([]);
  isPageLoading = signal(false);
  searchTerm = signal('');
  searchSuggestions = computed(() =>
    buildSearchSuggestions(
      [...new Set([...this.patternsStore.myPatterns(), ...this.patterns()].map((pattern) => pattern.title ?? ''))],
      this.searchTerm(),
    ),
  );
  readonly isOnline = computed(() => this.networkService.isOnline);
  /** Online, the API searches; offline, search runs over the known patterns. */
  readonly searchDisabled = computed(() => !this.isOnline() && this.patternsStore.knownPatterns().length === 0);
  readonly isSearching = computed(() => this.searchTerm().trim() !== '');
  favoritesFirst = signal(false);
  selectedPattern = signal<PatternSummary | null>(null);
  selectedPatternDetail = signal<Pattern | null>(null);
  currentSortOption = signal<PatternSortOption>({
    field: PatternSortField.TITLE,
    direction: SortDirection.ASC,
    label: 'Title (A-Z)',
  });
  imagesUrl = environment.imagesUrl;
  readonly patternFilterConfigs = PATTERN_FILTER_CONFIGS;
  readonly isFilterActive = computed(() => this.patternFilterService.activeFilterCount() > 0);
  /** "Best Match" is offered only while searching. */
  readonly sortOptions = computed(() =>
    this.isSearching() ? [this.sortService.BEST_MATCH_OPTION, ...this.sortService.PATTERN_SORT_OPTIONS] : this.sortService.PATTERN_SORT_OPTIONS,
  );

  // Online: search, sort and paging run on the pattern API.
  private readonly serverHasMore = signal(false);
  private nextPage = 0;
  /** Bumped on every new query so responses to outdated queries are dropped. */
  private queryVersion = 0;
  /** The query of the list on screen (without the page): more pages are loaded for it, not for a newer query. */
  private listQuery: Omit<PatternQuery, 'page'> | null = null;
  /** While the first page of a new query loads, infinite scroll waits for it. */
  private firstPageLoading = false;
  /** The sort that was active when the search started, restored when it's cleared. */
  private sortBeforeSearch: PatternSortOption | null = null;
  /** The filter modal edits the filters step by step; the list follows once it closes. */
  private filterModalOpen = false;
  private reloadAfterFilterModal = false;

  /** Everything that changes which patterns the API should return. */
  private readonly query = computed(() => ({
    filters: this.patternFilterService.filterParams(),
    search: this.searchTerm(),
    sort: this.currentSortOption(),
    favoritesFirst: this.favoritesFirst(),
    online: this.isOnline(),
  }));

  /** Offline: the known patterns matching the filters and the search. */
  private readonly offlineResult = computed(() => {
    const search = this.searchTerm().trim();
    const known = this.patternFilterService.filterPatterns(this.patternsStore.knownPatterns(), this.patternFilterService.filters());
    if (search === '') return known;
    const fuse = new Fuse(known, {
      keys: [
        { name: 'title', weight: 1 },
        { name: 'category', weight: 0.5 },
      ],
      threshold: 0.3,
      ignoreLocation: true,
    });
    return fuse.search(search).map((result) => result.item);
  });

  readonly hasMoreData = computed(() => this.isOnline() && this.serverHasMore());

  // Online, the API already searched, sorted (Best Match = relevance order) and put favorites first.
  // Offline, the known patterns are sorted here.
  readonly displayedPatterns = computed(() => {
    if (this.isOnline()) return this.patterns();
    return this.sortService.sortPatterns(this.offlineResult(), this.currentSortOption(), this.favoritesFirst());
  });

  constructor(
    private patternService: PatternService,
    private patternsStore: PatternsStore,
    private hapticService: HapticService,
    public loadingService: LoadingService,
    private toastService: ToastService,
    private modalCtrl: ModalController,
    public sortService: PatternSortService,
    private networkService: NetworkService,
    public favoritesService: FavoritesService,
    private analyticsService: AnalyticsService,
    public patternFilterService: PatternFilterService,
  ) {
    addIcons({
      addOutline,
      documentOutline,
      linkOutline,
      arrowUpOutline,
      arrowDownOutline,
      chevronBack,
      add,
      heart,
      heartOutline,
      ellipsisVerticalOutline,
      filterOutline,
    });
    toObservable(this.query)
      .pipe(debounceTime(150), takeUntilDestroyed())
      .subscribe(({ online }) => this.onQueryChange(online));
  }

  ngOnInit(): void {
    this.isPageLoading.set(this.isOnline());
    this.loadFavoritesFirstSetting();
  }

  async handleRefresh(event: RefresherCustomEvent): Promise<void> {
    try {
      this.hapticService.vibrate(ImpactStyle.Medium);
      if (this.isOnline()) {
        this.isPageLoading.set(true);
        await this.loadFirstPage();
      }
    } finally {
      event.target.complete();
      this.isPageLoading.set(false);
    }
  }

  searchPatterns(event: CustomEvent): void {
    const term: string = event.detail.value || '';
    this.setSearchTerm(term);
    if (term.trim() !== '') {
      void this.analyticsService.trackPatternLookup(term);
    }
    this.scrollToTop();
  }

  onSearchSuggestionSelected(term: string): void {
    this.setSearchTerm(term);
    this.scrollToTop();
  }

  /** A new search, sort or favorites setting (debounced): reload the list online; offline it's computed. */
  onQueryChange(online: boolean): void {
    if (online && this.filterModalOpen) {
      // the modal counts its own matches; only the final filters matter for this list
      this.reloadAfterFilterModal = true;
    } else if (online) {
      void this.loadFirstPage();
    } else {
      this.isPageLoading.set(false);
    }
  }

  /** Loads the first page for the current query, replacing the list. */
  async loadFirstPage(): Promise<void> {
    const version = ++this.queryVersion;
    const query = this.listQueryNow();
    this.firstPageLoading = true;
    try {
      const response = await this.patternService.searchPatterns({ ...query, page: 0 });
      if (version !== this.queryVersion) return;
      this.patterns.set(response.content);
      this.listQuery = query;
      this.nextPage = 1;
      this.serverHasMore.set(response.page.number + 1 < response.page.totalPages);
    } catch (error) {
      if (version !== this.queryVersion) return;
      console.error('Error fetching patterns:', error);
      this.listQuery = null;
      this.serverHasMore.set(false);
      this.toastService.showToast(TOAST_MESSAGES.patternLoadError, 'bug', true);
    } finally {
      if (version === this.queryVersion) {
        this.firstPageLoading = false;
        this.isPageLoading.set(false);
      }
    }
  }

  /** Infinite scroll: the next API page. */
  async loadMore(event: InfiniteScrollCustomEvent): Promise<void> {
    if (!this.isOnline() || this.firstPageLoading || !this.listQuery) {
      event.target.complete();
      return;
    }
    const version = this.queryVersion;
    const page = this.nextPage;
    try {
      const response = await this.patternService.searchPatterns({ ...this.listQuery, page });
      if (version !== this.queryVersion) return;
      this.patterns.update((patterns) => [...patterns, ...response.content]);
      this.nextPage = page + 1;
      this.serverHasMore.set(response.page.number + 1 < response.page.totalPages);
    } catch (error) {
      console.error('Error fetching patterns:', error);
      this.toastService.showToast(TOAST_MESSAGES.patternLoadError, 'bug', true);
    } finally {
      event.target.complete();
    }
  }

  /** Opens a pattern and loads its oil rows for the detail. */
  async openPattern(pattern: PatternSummary): Promise<void> {
    this.selectedPatternDetail.set(null);
    this.selectedPattern.set(pattern);
    const detail = await this.patternService.getPatternData(pattern.id);
    if (this.selectedPattern()?.id !== pattern.id) return;
    if (detail?.id) {
      this.selectedPatternDetail.set(detail);
    } else {
      this.selectedPattern.set(null);
      this.toastService.showToast(TOAST_MESSAGES.patternLoadError, 'bug', true);
    }
  }

  closePattern(): void {
    this.selectedPattern.set(null);
    this.selectedPatternDetail.set(null);
  }

  /**
   * Starting a search switches to "Best Match"; clearing it restores the previous sort unless another
   * sort was picked meanwhile.
   */
  private setSearchTerm(term: string): void {
    const wasSearching = this.isSearching();
    const isSearching = term.trim() !== '';
    if (!wasSearching && isSearching) {
      this.sortBeforeSearch = this.currentSortOption();
      this.currentSortOption.set(this.sortService.BEST_MATCH_OPTION);
    } else if (wasSearching && !isSearching) {
      if (this.currentSortOption().field === PatternSortField.RELEVANCE && this.sortBeforeSearch) {
        this.currentSortOption.set(this.sortBeforeSearch);
      }
      this.sortBeforeSearch = null;
    }
    this.searchTerm.set(term);
  }

  async openFilterModal(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: PatternFilterComponent,
    });
    this.filterModalOpen = true;
    this.reloadAfterFilterModal = false;
    void modal.onWillDismiss().then(() => {
      this.filterModalOpen = false;
      if (this.reloadAfterFilterModal && this.isOnline()) {
        this.reloadAfterFilterModal = false;
        this.isPageLoading.set(true);
        void this.loadFirstPage();
      }
    });
    void modal.onDidDismiss().then(() => this.scrollToTop());
    return await modal.present();
  }

  /** The API query for the current filters, search and sort; favorites among the matches go first when asked. */
  private listQueryNow(): Omit<PatternQuery, 'page'> {
    const { field, direction } = this.currentSortOption();
    return {
      filters: this.patternFilterService.filterParams(),
      search: this.searchTerm(),
      sortField: field,
      sortDirection: direction,
      favorites: this.favoritesFirst() ? untracked(() => this.favoritesService.patterns.keys()) : [],
    };
  }

  private scrollToTop(): void {
    if (this.content) {
      setTimeout(() => {
        this.content.scrollToTop(300);
      }, 300);
    }
  }

  async openAddPatternModal(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: PatternFormComponent,
    });
    return await modal.present();
  }

  getRatioValue(ratio: string): number {
    const numericPart = ratio.split(':')[0];
    return parseFloat(numericPart);
  }

  openPatternFile(url: string): void {
    if (Capacitor.isNativePlatform()) {
      void Browser.open({ url });
    } else {
      window.open(url, '_blank', 'noopener');
    }
  }

  onSortChanged(sortOption: PatternSortOption): void {
    this.currentSortOption.set(sortOption);
    if (this.content) {
      setTimeout(() => {
        this.content.scrollToTop(300);
      }, 100);
    }

    void this.analyticsService.trackEvent('patterns_sorted', {
      sort_field: sortOption.field,
      sort_direction: sortOption.direction,
      sort_label: sortOption.label,
    });
  }

  toggleFavorite(event: Event, pattern: PatternSummary): void {
    event.stopPropagation();
    const isFavorited = this.favoritesService.patterns.toggle(pattern);

    if (isFavorited) {
      this.toastService.showToast(`Added ${pattern.title} to favorites`, 'heart');

      void this.analyticsService.trackEvent('pattern_favorited', {
        pattern_title: pattern.title,
        pattern_category: pattern.category,
        pattern_url: pattern.url,
      });
    } else {
      this.toastService.showToast(`Removed ${pattern.title} from favorites`, 'heart-outline');

      void this.analyticsService.trackEvent('pattern_unfavorited', {
        pattern_title: pattern.title,
        pattern_category: pattern.category,
        pattern_url: pattern.url,
      });
    }
  }

  onFavoritesFirstChange(checked: boolean): void {
    this.favoritesFirst.set(checked);
    this.saveFavoritesFirstSetting(checked);
    if (this.content) {
      setTimeout(() => {
        this.content.scrollToTop(300);
      }, 100);
    }
  }

  private loadFavoritesFirstSetting(): void {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('patterns-favorites-first');
      if (saved !== null) {
        this.favoritesFirst.set(saved === 'true');
      }
    }
  }

  private saveFavoritesFirstSetting(value: boolean): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('patterns-favorites-first', value.toString());
    }
  }
}

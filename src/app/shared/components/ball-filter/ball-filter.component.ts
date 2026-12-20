import { Component, computed, CUSTOM_ELEMENTS_SCHEMA, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronExpandOutline } from 'ionicons/icons';
import { debounceTime, switchMap } from 'rxjs';
import { Brand, Core, Coverstock } from 'src/app/core/models/ball.model';
import { BallFilter, CoreType, CoverstockType, Market } from 'src/app/core/models/filter.model';
import { TypeaheadConfig } from 'src/app/core/models/typeahead-config.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { BallFilterService } from 'src/app/core/services/ball-filter/ball-filter.service';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';

@Component({
  selector: 'app-ball-filter',
  templateUrl: './ball-filter.component.html',
  styleUrls: ['./ball-filter.component.scss'],
  providers: [ModalController],
  imports: [
    FormsModule,
    IonList,
    IonFooter,
    IonToggle,
    IonModal,
    IonLabel,
    IonInput,
    IonButton,
    IonItem,
    IonContent,
    IonHeader,
    IonTitle,
    IonToolbar,
    IonButtons,
    IonSelect,
    FormsModule,
    ReactiveFormsModule,
    IonSelectOption,
    GenericTypeaheadComponent,
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class BallFilterComponent implements OnInit {
  markets: Market[] = [Market.ALL, Market.US, Market.INT];
  coreTypes: CoreType[] = [CoreType.ALL, CoreType.ASYMMETRIC, CoreType.SYMMETRIC];
  coverstockTypes: CoverstockType[] = Object.values(CoverstockType);
  weights: string[] = ['12', '13', '14', '15', '16'];
  presentingElement!: HTMLElement | null;
  brandTypeaheadConfig: TypeaheadConfig<Brand> = this.typeaheadConfigService.brand;
  coreTypeaheadConfig: TypeaheadConfig<Core> = this.typeaheadConfigService.core;
  coverstockTypeaheadConfig: TypeaheadConfig<Coverstock> = this.typeaheadConfigService.coverstock;
  /** Balls matching the current filters, shown on the confirm button; null until the first count. */
  readonly matchCount = signal<number | null>(null);

  /** The RG/Diff inputs: empty while a field holds its default, which shows as the placeholder with three decimals. */
  readonly rangeInputs = computed(() => {
    const filters = this.ballFilterService.filters();
    const defaults = this.ballFilterService.defaultFilters;
    const input = (key: 'minRg' | 'maxRg' | 'minDiff' | 'maxDiff') => ({
      value: filters[key] === defaults[key] ? '' : filters[key],
      placeholder: defaults[key].toFixed(3),
    });
    return { minRg: input('minRg'), maxRg: input('maxRg'), minDiff: input('minDiff'), maxDiff: input('maxDiff') };
  });

  constructor(
    public ballFilterService: BallFilterService,
    private modalCtrl: ModalController,
    public ballService: BallService,
    private analyticsService: AnalyticsService,
    private typeaheadConfigService: TypeaheadConfigService,
  ) {
    addIcons({ chevronExpandOutline });
    toObservable(this.ballFilterService.filters)
      .pipe(
        debounceTime(250),
        switchMap((filters) => this.ballFilterService.countMatches(filters)),
        takeUntilDestroyed(),
      )
      .subscribe((count) => this.matchCount.set(count));
  }

  ngOnInit() {
    this.presentingElement = getPresentingElement();
  }

  cancel(): Promise<boolean> {
    this.ballFilterService.filters.update(() =>
      localStorage.getItem('ball-filter') ? JSON.parse(localStorage.getItem('ball-filter')!) : this.ballFilterService.filters,
    );
    return this.modalCtrl.dismiss(null, 'cancel');
  }

  reset(): void {
    this.ballFilterService.resetFilters();
  }

  async updateFilter<T extends keyof BallFilter>(key: T, value: BallFilter[T]): Promise<void> {
    this.ballFilterService.filters.update((filters) => ({
      ...filters,
      [key]: value,
    }));
  }

  updateNumericFilter<T extends keyof BallFilter>(key: T, raw: string | null | undefined): void {
    const normalized = raw?.replace(',', '.').trim();
    if (!normalized) {
      this.updateFilter(key, this.ballFilterService.defaultFilters[key]);
      return;
    }
    const parsed = Number(normalized);
    if (Number.isNaN(parsed)) return;
    this.updateFilter(key, parsed as BallFilter[T]);
  }

  confirm(): Promise<boolean> {
    const activeFilters = this.ballFilterService.activeFilterCount();
    const filters = this.ballFilterService.filters();

    this.ballFilterService.filters.update((filters) => ({
      ...filters,
    }));
    this.ballFilterService.saveFilters();

    if (activeFilters > 0) {
      void this.analyticsService.trackBallFilterApplied({
        active_filter_count: activeFilters,
        has_brands: filters.brands.length > 0,
        has_cores: filters.cores.length > 0,
        has_coverstocks: filters.coverstocks.length > 0,
        has_core_type: filters.coreType !== CoreType.ALL,
        has_coverstock_types: filters.coverstockTypes.length > 0,
        has_market: filters.market !== Market.ALL,
        has_rg_range: filters.minRg > 0 || filters.maxRg < 999,
        has_diff_range: filters.minDiff > 0 || filters.maxDiff < 999,
        in_arsenal_only: filters.inArsenal,
      });
    }

    // this.ballFilterService.filterGames(this.games);
    return this.modalCtrl.dismiss('confirm');
  }
}

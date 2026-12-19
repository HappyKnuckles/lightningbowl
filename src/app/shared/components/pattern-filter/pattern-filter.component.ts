import { Component, CUSTOM_ELEMENTS_SCHEMA, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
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
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { ModalController } from '@ionic/angular/lazy';
import { addIcons } from 'ionicons';
import { chevronExpandOutline } from 'ionicons/icons';
import { debounceTime, switchMap } from 'rxjs';
import { PatternCategoryItem } from 'src/app/core/configs/typeahead/pattern.config';
import { TypeaheadConfig } from 'src/app/core/models/typeahead-config.model';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';
import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';

import { PatternFilter } from 'src/app/core/models/filter.model';
import { AnalyticsService } from 'src/app/core/services/analytics/analytics.service';
import { PatternFilterService } from 'src/app/core/services/pattern-filter/pattern-filter.service';
import { PATTERN_RANGE_FIELDS, PatternRangeField } from 'src/app/core/utils/pattern-utils/pattern-filter.utils';

interface RangeRow {
  field: PatternRangeField;
  label: string;
  max: keyof PatternFilter;
  min: keyof PatternFilter;
  unit: string;
}

const RANGE_LABELS: Record<PatternRangeField, { label: string; unit: string }> = {
  Distance: { label: 'Distance', unit: 'ft' },
  Volume: { label: 'Volume', unit: 'mL' },
  Forward: { label: 'Forward oil', unit: 'mL' },
  Reverse: { label: 'Reverse oil', unit: 'mL' },
  Ratio: { label: 'Ratio', unit: ':1' },
  Pump: { label: 'Pump', unit: 'µL' },
};

@Component({
  selector: 'app-pattern-filter',
  templateUrl: './pattern-filter.component.html',
  styleUrls: ['./pattern-filter.component.scss'],
  // the category typeahead dismisses its modal through this (controllers come from @ionic/angular/lazy)
  providers: [ModalController],
  imports: [
    FormsModule,
    IonList,
    IonFooter,
    IonLabel,
    IonInput,
    IonButton,
    IonItem,
    IonContent,
    IonHeader,
    IonTitle,
    IonToolbar,
    IonButtons,
    IonModal,
    GenericTypeaheadComponent,
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PatternFilterComponent implements OnInit {
  /** Patterns matching the current filters, shown on the confirm button; null until the first count. */
  readonly matchCount = signal<number | null>(null);
  categoryTypeaheadConfig: TypeaheadConfig<PatternCategoryItem> = this.typeaheadConfigService.patternCategory;
  presentingElement: HTMLElement | null = null;
  readonly ranges: RangeRow[] = PATTERN_RANGE_FIELDS.map((field) => ({
    field,
    ...RANGE_LABELS[field],
    min: `min${field}` as keyof PatternFilter,
    max: `max${field}` as keyof PatternFilter,
  }));

  constructor(
    public patternFilterService: PatternFilterService,
    private modalCtrl: ModalController,
    private analyticsService: AnalyticsService,
    private typeaheadConfigService: TypeaheadConfigService,
  ) {
    addIcons({ chevronExpandOutline });
    void this.patternFilterService.loadCategories();
    toObservable(this.patternFilterService.filters)
      .pipe(
        debounceTime(250),
        switchMap((filters) => this.patternFilterService.countMatches(filters)),
        takeUntilDestroyed(),
      )
      .subscribe((count) => this.matchCount.set(count));
  }

  ngOnInit(): void {
    this.presentingElement = getPresentingElement();
  }

  cancel(): Promise<boolean> {
    this.patternFilterService.restoreSavedFilters();
    return this.modalCtrl.dismiss(null, 'cancel');
  }

  reset(): void {
    this.patternFilterService.resetFilters();
  }

  updateFilter<T extends keyof PatternFilter>(key: T, value: PatternFilter[T]): void {
    this.patternFilterService.filters.update((filters) => ({ ...filters, [key]: value }));
  }

  /** An emptied field goes back to its default; text that isn't a number is ignored. */
  updateNumericFilter(key: keyof PatternFilter, raw: string | number | null | undefined): void {
    const normalized = String(raw ?? '')
      .replace(',', '.')
      .trim();
    if (!normalized) {
      this.updateFilter(key, this.patternFilterService.defaultFilters[key]);
      return;
    }
    const parsed = Number(normalized);
    if (Number.isNaN(parsed) || parsed < 0) return;
    this.updateFilter(key, parsed as PatternFilter[typeof key]);
  }

  confirm(): Promise<boolean> {
    const activeFilters = this.patternFilterService.activeFilterCount();
    const params = this.patternFilterService.filterParams();
    this.patternFilterService.saveFilters();

    if (activeFilters > 0) {
      void this.analyticsService.trackEvent('pattern_filter_applied', {
        active_filter_count: activeFilters,
        has_categories: 'category' in params,
        has_distance_range: 'minDistance' in params || 'maxDistance' in params,
        has_volume_range: 'minVolume' in params || 'maxVolume' in params,
        has_ratio_range: 'minRatio' in params || 'maxRatio' in params,
      });
    }

    return this.modalCtrl.dismiss('confirm');
  }
}

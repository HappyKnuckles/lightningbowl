import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EnvironmentInjector,
  inject,
  input,
  OnInit,
  runInInjectionContext,
  signal,
  Signal,
  Type,
} from '@angular/core';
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
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import { ModalController } from '@ionic/angular/lazy';
import { addIcons } from 'ionicons';
import { chevronExpandOutline } from 'ionicons/icons';
import { debounceTime, from, Observable, of, switchMap } from 'rxjs';
import { FilterConfig, FilterKey, FilterOption, FilterSource, FilterValue } from 'src/app/core/models/filter.model';
import { TypeaheadConfig } from 'src/app/core/models/typeahead-config.model';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';
import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';

interface RangeEnd {
  ariaLabel: string;
  key: string;
  placeholder: string;
  value: FilterValue;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- typeahead items are of any type */
/** One row of the modal, with everything the template shows already worked out. */
type FilterField =
  | { id: string; kind: 'toggle'; key: string; label: string; value: boolean }
  | {
      id: string;
      kind: 'select';
      key: string;
      label: string;
      multiple: boolean;
      options: readonly FilterOption[];
      placeholder: string;
      value: FilterValue;
    }
  | { id: string; kind: 'typeahead'; key: string; label: string; items: unknown[]; config: TypeaheadConfig<any>; selected: string[]; summary: string }
  | { id: string; kind: 'range'; label: string; inputmode: string; maxlength: number | null; ends: [RangeEnd, RangeEnd] }
  | { id: string; kind: 'component'; component: Type<unknown> };

/**
 * The filter modal, built from the filter's configs: each config with an `input` becomes a row, in
 * config order. Edits go straight to the source's `filters`; Cancel restores the saved ones, Confirm
 * saves them. Wrap it per filter (see BallFilterComponent) so pages open one component.
 */
@Component({
  selector: 'app-generic-filter',
  templateUrl: './generic-filter.component.html',
  styleUrl: './generic-filter.component.scss',
  providers: [ModalController],
  imports: [
    FormsModule,
    NgComponentOutlet,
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
    GenericTypeaheadComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GenericFilterComponent<F extends object> implements OnInit {
  readonly #injector = inject(EnvironmentInjector);
  readonly #modalCtrl = inject(ModalController);

  readonly configs = input.required<readonly FilterConfig<F>[]>();
  readonly source = input.required<FilterSource<F>>();

  /** Items matching the current filters, counted by request; null until the first count. */
  readonly #countedMatches = signal<number | null>(null);
  readonly confirmLabel = computed(() => {
    const count = this.source().liveMatchCount?.() ?? this.#countedMatches();
    return count === null ? 'Confirm' : `Confirm (${count} ${this.source().itemLabel})`;
  });

  /** Option lists and typeahead setups, resolved once per config list (they may inject). */
  readonly #resolved = computed(() =>
    this.configs().map((config) =>
      runInInjectionContext(this.#injector, () => {
        const input = config.input;
        if (input?.kind === 'select') return { options: typeof input.options === 'function' ? input.options() : signal(input.options) };
        if (input?.kind === 'typeahead') return { items: input.items(), config: input.config() };
        return {};
      }),
    ),
  );

  readonly fields: Signal<FilterField[]> = computed(() => {
    const source = this.source();
    const filters = source.filters() as Record<string, FilterValue>;
    const defaults = source.defaultFilters as Record<string, FilterValue>;
    const resolved = this.#resolved();
    return this.configs().flatMap((config, index): FilterField[] => {
      const input = config.input;
      const label = config.inputLabel ?? config.label;
      if (!input) return [];
      if (input.kind === 'component') return [{ id: `component-${index}`, kind: 'component', component: input.component }];
      if (config.type === 'range') {
        if (input.kind !== 'range') return [];
        // An end at its default stays empty, so the default shows as the placeholder (with the config's decimals).
        const end = (key: string, side: string): RangeEnd => {
          const fallback = defaults[key];
          return {
            key,
            value: filters[key] === fallback ? '' : filters[key],
            placeholder: typeof fallback === 'number' && config.decimals !== undefined ? fallback.toFixed(config.decimals) : String(fallback ?? ''),
            ariaLabel: `${side} ${config.label}`,
          };
        };
        return [
          {
            id: `${config.rangeKeys.min}-${config.rangeKeys.max}`,
            kind: 'range',
            label,
            inputmode: input.inputmode ?? 'decimal',
            maxlength: input.maxlength ?? null,
            ends: [end(config.rangeKeys.min, 'Minimum'), end(config.rangeKeys.max, 'Maximum')],
          },
        ];
      }
      const key = config.key;
      const value = filters[key];
      switch (input.kind) {
        case 'toggle':
          return [{ id: key, kind: 'toggle', key, label, value: value === true }];
        case 'select':
          return [
            {
              id: key,
              kind: 'select',
              key,
              label,
              multiple: input.multiple ?? false,
              options: resolved[index].options?.() ?? [],
              placeholder: input.placeholder ?? 'All',
              value,
            },
          ];
        case 'typeahead': {
          const selected = Array.isArray(value) ? value : [];
          return [
            {
              id: key,
              kind: 'typeahead',
              key,
              label,
              items: resolved[index].items?.() ?? [],
              config: resolved[index].config!,
              selected,
              summary: selected.length ? selected.join(', ') : 'All',
            },
          ];
        }
        default:
          return [];
      }
    });
  });

  presentingElement: HTMLElement | null = null;

  constructor() {
    addIcons({ chevronExpandOutline });
    toObservable(computed(() => this.source().filters()))
      .pipe(
        debounceTime(250),
        switchMap((filters): Observable<number | null> => {
          const source = this.source();
          return source.countMatches && !source.liveMatchCount ? from(source.countMatches(filters)) : of(null);
        }),
        takeUntilDestroyed(),
      )
      .subscribe((count) => this.#countedMatches.set(count));
  }

  ngOnInit(): void {
    this.presentingElement = getPresentingElement();
  }

  cancel(): Promise<boolean> {
    this.source().restoreSavedFilters();
    return this.#modalCtrl.dismiss(null, 'cancel');
  }

  confirm(): Promise<boolean> {
    const source = this.source();
    source.saveFilters();
    const active = source.activeFilterCount();
    if (active > 0) source.trackApplied?.(source.filters(), active);
    return this.#modalCtrl.dismiss('confirm');
  }

  reset(): void {
    this.source().resetFilters();
  }

  updateFilter(key: string, value: FilterValue): void {
    const config = this.configs().find((entry) => entry.type !== 'range' && entry.key === key);
    const emptyValue = config?.input?.kind === 'select' ? config.input.emptyValue : undefined;
    const normalized = emptyValue !== undefined && Array.isArray(value) && value.length === 0 ? emptyValue : value;
    this.source().filters.update((filters) => ({ ...filters, [key as FilterKey<F>]: normalized }));
  }

  /** A cleared or unreadable number goes back to its default; a comma counts as the decimal point. */
  updateNumericFilter(key: string, raw: string | null | undefined): void {
    const normalized = raw?.replace(',', '.').trim();
    if (!normalized) {
      this.updateFilter(key, (this.source().defaultFilters as Record<string, FilterValue>)[key]);
      return;
    }
    const parsed = Number(normalized);
    if (!Number.isNaN(parsed)) this.updateFilter(key, parsed);
  }
}

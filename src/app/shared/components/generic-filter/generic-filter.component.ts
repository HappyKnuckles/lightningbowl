import { NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  EnvironmentInjector,
  inject,
  input,
  linkedSignal,
  OnInit,
  runInInjectionContext,
  signal,
  Signal,
  Type,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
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
import { debounceTime, from, switchMap } from 'rxjs';
import { FILTER_ALL, FILTER_NONE } from 'src/app/core/constants/app.constants';
import { FilterConfig, FilterDraft, FilterKey, FilterOption, FilterSource, FilterValue } from 'src/app/core/models/filter.model';
import { TypeaheadConfig } from 'src/app/core/models/typeahead-config.model';
import { getPresentingElement } from 'src/app/core/utils/modal-utils/presenting-element.utils';
import { GenericTypeaheadComponent } from '../generic-typeahead/generic-typeahead.component';

interface RangeEnd {
  ariaLabel: string;
  key: string;
  placeholder: string;
  value: FilterValue;
}

/** A typeahead row's selection as text; "all" and an empty list are no restriction, the "none" value reads "None". */
function typeaheadSummary(selected: string[]): string {
  if (selected.length === 0 || selected.includes(FILTER_ALL)) return 'All';
  return selected.map((value) => (value === FILTER_NONE ? 'None' : value)).join(', ');
}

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
 * config order. Edits go to a draft (also provided as `FilterDraft`, for custom rows): Confirm applies it
 * to the source's `filters` and saves them, Cancel drops it, so pages only ever see applied filters.
 * Pages show it in an inline `ion-modal` with their configs and filter service (see BallsPage).
 */
@Component({
  selector: 'app-generic-filter',
  templateUrl: './generic-filter.component.html',
  styleUrl: './generic-filter.component.scss',
  providers: [ModalController, { provide: FilterDraft, useExisting: GenericFilterComponent }],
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
export class GenericFilterComponent<F extends object> implements FilterDraft<F>, OnInit {
  readonly #injector = inject(EnvironmentInjector);
  readonly #modalCtrl = inject(ModalController);

  readonly configs = input.required<readonly FilterConfig<F>[]>();
  readonly source = input.required<FilterSource<F>>();

  /** The filters being edited: a copy of the applied ones, applied on Confirm. */
  readonly draft = linkedSignal(() => ({ ...this.source().filters() }));

  /** Items matching the draft, counted once edits settle; null until the first count. */
  readonly #countedMatches = toSignal(
    toObservable(this.draft).pipe(
      debounceTime(250),
      // A newer draft cancels a count still on its way, so a slow request can't show an old number.
      switchMap((filters) => from(Promise.resolve(this.source().countMatches(filters)))),
    ),
    { initialValue: null },
  );
  readonly confirmLabel = computed(() => {
    const count = this.#countedMatches();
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
    const filters = this.draft() as Record<string, FilterValue>;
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
              summary: typeaheadSummary(selected),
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
  }

  ngOnInit(): void {
    this.presentingElement = getPresentingElement();
  }

  /** Drops the draft: the applied filters never changed. */
  cancel(): Promise<boolean> {
    return this.#modalCtrl.dismiss(null, 'cancel');
  }

  confirm(): Promise<boolean> {
    const source = this.source();
    // Unchanged filters stay the same object, so pages don't reload for nothing.
    if (JSON.stringify(this.draft()) !== JSON.stringify(source.filters())) source.filters.set(this.draft());
    source.saveFilters();
    const active = source.activeFilterCount();
    if (active > 0) source.trackApplied?.(source.filters(), active);
    return this.#modalCtrl.dismiss('confirm');
  }

  reset(): void {
    this.draft.set({ ...this.source().defaultFilters });
  }

  updateFilter(key: string, value: FilterValue): void {
    const config = this.configs().find((entry) => entry.type !== 'range' && entry.key === key);
    const input = config?.input;
    const emptyValue = input?.kind === 'select' || input?.kind === 'typeahead' ? input.emptyValue : undefined;
    const normalized = emptyValue !== undefined && Array.isArray(value) && value.length === 0 ? emptyValue : value;
    this.draft.update((filters) => ({ ...filters, [key as FilterKey<F>]: normalized }));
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

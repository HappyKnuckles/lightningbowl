import { ChangeDetectionStrategy, Component, computed, input, LOCALE_ID, inject } from '@angular/core';
import { IonChip } from '@ionic/angular';
import { FILTER_NONE } from 'src/app/core/constants/app.constants';
import { FilterConfig } from 'src/app/core/models/filter.model';
import { activeFilters, formatFilterValue, readFilterValue } from 'src/app/core/utils/filter-utils/filter.utils';

/** One active filter, ready to show as a chip. `label` is left out where the value says it all. */
interface FilterChip {
  id: string;
  label?: string;
  value?: string;
}

/** The active filters as chips, one per config that differs from its default. */
@Component({
  selector: 'app-generic-filter-active',
  imports: [IonChip],
  templateUrl: './generic-filter-active.component.html',
  styleUrl: './generic-filter-active.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GenericFilterActiveComponent<F extends object> {
  readonly #locale = inject(LOCALE_ID);

  readonly filters = input.required<F>();
  readonly defaultFilters = input.required<F>();
  readonly filterConfigs = input<readonly FilterConfig<F>[]>([]);
  readonly title = input<string>();

  readonly chips = computed<FilterChip[]>(() => {
    const filters = this.filters();
    return activeFilters(this.filterConfigs(), filters, this.defaultFilters()).map((config) => {
      const id = config.type === 'range' ? `${config.rangeKeys.min}-${config.rangeKeys.max}` : config.key;
      if (config.type === 'boolean') return { id, label: config.label };
      if (config.type === 'array') {
        const value = readFilterValue(filters, config.key);
        // Only "none" picked: "No Leagues" reads better than "Leagues: None".
        if (Array.isArray(value) && value.length === 1 && value[0] === FILTER_NONE) return { id, value: `No ${config.label}` };
      }
      return { id, label: config.label, value: formatFilterValue(config, filters, this.#locale) };
    });
  });
}

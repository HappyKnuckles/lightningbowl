import { ChangeDetectionStrategy, Component, computed, input, LOCALE_ID, inject } from '@angular/core';
import { IonChip } from '@ionic/angular';
import { FilterConfig } from 'src/app/core/models/filter.model';
import { buildFilterChips } from 'src/app/core/utils/filter-utils/filter.utils';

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

  readonly chips = computed(() => buildFilterChips(this.filterConfigs(), this.filters(), this.defaultFilters(), this.#locale));
}

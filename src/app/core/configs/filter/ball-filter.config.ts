import { computed, inject, Signal } from '@angular/core';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { BallFilter, CoreType, FilterConfig, FilterOption, Market } from '../../models/filter.model';
import { createBrandTypeaheadConfig, createCoreTypeaheadConfig, createCoverstockTypeaheadConfig } from '../typeahead/ball.config';

const options = (values: readonly string[]): FilterOption[] => values.map((value) => ({ label: value, value }));

const coverstockTypeOptions = (): Signal<FilterOption[]> => {
  const ballService = inject(BallService);
  return computed(() => options(ballService.coverstockTypes()));
};

/** The ball filter: modal rows and active-filter chips, in this order. */
export const BALL_FILTER_CONFIGS: FilterConfig<BallFilter>[] = [
  {
    key: 'brands',
    label: 'Brands',
    type: 'array',
    input: { kind: 'typeahead', items: () => inject(BallService).brands, config: createBrandTypeaheadConfig },
  },
  {
    key: 'coverstocks',
    label: 'Coverstocks',
    type: 'array',
    input: { kind: 'typeahead', items: () => inject(BallService).coverstocks, config: createCoverstockTypeaheadConfig },
  },
  {
    key: 'coverstockTypes',
    label: 'Coverstock Types',
    inputLabel: 'Coverstock types',
    type: 'array',
    input: { kind: 'select', multiple: true, options: coverstockTypeOptions },
  },
  {
    key: 'cores',
    label: 'Cores',
    type: 'array',
    input: { kind: 'typeahead', items: () => inject(BallService).cores, config: createCoreTypeaheadConfig },
  },
  {
    key: 'coreType',
    label: 'Core Type',
    inputLabel: 'Core type',
    type: 'string',
    input: { kind: 'select', options: options(Object.values(CoreType)) },
  },
  {
    key: 'market',
    label: 'Market',
    type: 'string',
    input: { kind: 'select', options: options(Object.values(Market)) },
  },
  {
    key: 'weight',
    label: 'Weight',
    type: 'string',
    suffix: 'lbs',
    input: { kind: 'select', placeholder: '15', options: options(['12', '13', '14', '15', '16']) },
  },
  {
    label: 'RG',
    inputLabel: 'RG range',
    type: 'range',
    rangeKeys: { min: 'minRg', max: 'maxRg' },
    decimals: 3,
    input: { kind: 'range' },
  },
  {
    label: 'Diff',
    inputLabel: 'Diff range',
    type: 'range',
    rangeKeys: { min: 'minDiff', max: 'maxDiff' },
    decimals: 3,
    input: { kind: 'range' },
  },
  {
    key: 'inArsenal',
    label: 'Only Arsenal Balls',
    inputLabel: 'Only arsenal',
    type: 'boolean',
    input: { kind: 'toggle' },
  },
  {
    key: 'availability',
    label: 'Only Available Balls',
    inputLabel: 'Exclude discontinued',
    type: 'boolean',
    input: { kind: 'toggle' },
  },
];

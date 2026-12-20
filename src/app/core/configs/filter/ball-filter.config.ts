import { BallFilter, FilterConfig } from '../../models/filter.model';

export const BALL_FILTER_CONFIGS: FilterConfig<BallFilter>[] = [
  {
    key: 'weight',
    label: 'Weight',
    type: 'string',
    suffix: 'lbs',
  },
  {
    key: 'coreType',
    label: 'Core Type',
    type: 'string',
  },
  {
    key: 'availability',
    label: 'Only Available Balls',
    type: 'boolean',
  },
  {
    key: 'market',
    label: 'Market',
    type: 'string',
  },
  {
    key: 'inArsenal',
    label: 'Only Arsenal Balls',
    type: 'boolean',
  },
  {
    key: 'brands',
    label: 'Brands',
    type: 'array',
  },
  {
    key: 'coverstocks',
    label: 'Coverstocks',
    type: 'array',
  },
  {
    key: 'coverstockTypes',
    label: 'Coverstock Types',
    type: 'array',
  },
  {
    key: 'cores',
    label: 'Cores',
    type: 'array',
  },
  {
    label: 'RG',
    type: 'range',
    rangeKeys: {
      min: 'minRg',
      max: 'maxRg',
    },
    decimals: 3,
  },
  {
    label: 'Diff',
    type: 'range',
    rangeKeys: {
      min: 'minDiff',
      max: 'maxDiff',
    },
    decimals: 3,
  },
];

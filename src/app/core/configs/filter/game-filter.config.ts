import { formatThrowBall, parseStoredBall } from 'src/app/core/utils/game-utils/game-ball.utils';
import { FilterConfig, GameFilter } from '../../models/filter.model';

export const GAME_FILTER_CONFIGS: FilterConfig<GameFilter>[] = [
  {
    key: 'excludePractice',
    label: 'Exclude Practice Games',
    type: 'boolean',
  },
  {
    label: 'Score',
    type: 'range',
    rangeKeys: {
      min: 'minScore',
      max: 'maxScore',
    },
  },
  {
    key: 'isClean',
    label: 'Only Clean Games',
    type: 'boolean',
  },
  {
    key: 'isPerfect',
    label: 'Only Perfect Games',
    type: 'boolean',
  },
  {
    key: 'leagues',
    label: 'Leagues',
    type: 'array',
  },
  {
    key: 'balls',
    label: 'Balls',
    type: 'array',
    // The filter holds "Name{weight}" keys; show them as "Name 15lbs".
    displayValue: (value) => (Array.isArray(value) ? value.map((key) => formatThrowBall(parseStoredBall(key))).join(', ') : ''),
  },
  {
    key: 'patterns',
    label: 'Patterns',
    type: 'array',
  },
  {
    label: 'Time Range',
    type: 'range',
    valueType: 'date',
    rangeKeys: {
      min: 'startDate',
      max: 'endDate',
    },
  },
];

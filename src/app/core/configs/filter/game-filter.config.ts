import { computed, inject } from '@angular/core';
import { GamesStore } from 'src/app/core/stores/games.store';
import { FILTER_ALL, FILTER_NONE } from 'src/app/core/constants/app.constants';
import { formatThrowBall, parseStoredBall } from 'src/app/core/utils/game-utils/game-ball.utils';
import { sortGamesByLeagues } from 'src/app/core/utils/sort-utils/sort.utils';
import { GameFilterBallsComponent } from 'src/app/shared/components/game-filter/game-filter-balls.component';
import { GameFilterTimeRangeComponent } from 'src/app/shared/components/game-filter/game-filter-time-range.component';
import { FilterConfig, FilterOption, GameFilter } from '../../models/filter.model';

/** "All", "None", then the given values. */
const withAllAndNone = (values: string[]): FilterOption[] => [
  { label: 'All', value: FILTER_ALL },
  { label: 'None', value: FILTER_NONE },
  ...values.map((value) => ({ label: value, value })),
];

const leagueOptions = () => {
  const games = inject(GamesStore).games;
  return computed(() => withAllAndNone(Object.keys(sortGamesByLeagues(games(), false))));
};

const patternOptions = () => {
  const games = inject(GamesStore).games;
  return computed(() => withAllAndNone([...new Set(games().flatMap((game) => game.patterns ?? []))].filter(Boolean)));
};

const alleyOptions = () => {
  const games = inject(GamesStore).games;
  return computed(() => {
    const names = games().flatMap((game) => (game.alley ? [game.alley] : []));
    return withAllAndNone([...new Set(names)].sort((a, b) => a.localeCompare(b)));
  });
};

/** The game filter (stats and history): modal rows and active-filter chips, in this order. */
export const GAME_FILTER_CONFIGS: FilterConfig<GameFilter>[] = [
  {
    label: 'Score',
    inputLabel: 'Score range',
    type: 'range',
    rangeKeys: { min: 'minScore', max: 'maxScore' },
    input: { kind: 'range', inputmode: 'numeric', maxlength: 3 },
  },
  {
    label: 'Time Range',
    type: 'range',
    valueType: 'date',
    rangeKeys: { min: 'startDate', max: 'endDate' },
    input: { kind: 'component', component: GameFilterTimeRangeComponent },
  },
  {
    key: 'excludePractice',
    label: 'Exclude Practice Games',
    inputLabel: 'Exclude practice games',
    type: 'boolean',
    input: { kind: 'toggle' },
  },
  {
    key: 'isPerfect',
    label: 'Only Perfect Games',
    inputLabel: 'Only perfect games',
    type: 'boolean',
    input: { kind: 'toggle' },
  },
  {
    key: 'isClean',
    label: 'Only Clean Games',
    inputLabel: 'Only clean games',
    type: 'boolean',
    input: { kind: 'toggle' },
  },
  {
    key: 'leagues',
    label: 'Leagues',
    inputLabel: 'League',
    type: 'array',
    input: { kind: 'select', multiple: true, options: leagueOptions, emptyValue: [FILTER_ALL] },
  },
  {
    key: 'balls',
    label: 'Balls',
    type: 'array',
    // The filter holds "Name{weight}" keys; show them as "Name 15lbs".
    displayValue: (value) => (Array.isArray(value) ? value.map((key) => formatThrowBall(parseStoredBall(key))).join(', ') : ''),
    input: { kind: 'component', component: GameFilterBallsComponent },
  },
  {
    key: 'patterns',
    label: 'Patterns',
    type: 'array',
    input: { kind: 'select', multiple: true, options: patternOptions, emptyValue: [FILTER_ALL] },
  },
  {
    key: 'alleys',
    label: 'Alleys',
    type: 'array',
    input: { kind: 'select', multiple: true, options: alleyOptions, emptyValue: [FILTER_ALL] },
  },
];

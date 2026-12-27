import { computed, inject } from '@angular/core';
import { TypeaheadConfigService } from 'src/app/core/services/typeahead-config/typeahead-config.service';
import { GamesStore } from 'src/app/core/stores/games.store';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { FILTER_ALL, FILTER_NONE } from 'src/app/core/constants/app.constants';
import { formatThrowBall, parseStoredBall } from 'src/app/core/utils/game-utils/game-ball.utils';
import { sortGamesByLeagues } from 'src/app/core/utils/sort-utils/sort.utils';
import { GameFilterBallsComponent } from 'src/app/shared/components/game-filter/game-filter-balls.component';
import { GameFilterTimeRangeComponent } from 'src/app/shared/components/game-filter/game-filter-time-range.component';
import { FilterConfig, GameFilter } from '../../models/filter.model';
import { TypeaheadOption } from '../../models/typeahead-config.model';
import { PatternFilterOption } from '../typeahead/game-filter.config';

/** "All", "None", then the given values. */
const withAllAndNone = (values: string[]): TypeaheadOption[] => [
  { name: 'All', value: FILTER_ALL },
  { name: 'None', value: FILTER_NONE },
  ...values.map((value) => ({ name: value, value })),
];

const leagueOptions = () => {
  const games = inject(GamesStore).games;
  return computed(() => withAllAndNone(Object.keys(sortGamesByLeagues(games(), false))));
};

const patternOptions = () => {
  const games = inject(GamesStore).games;
  const knownPatterns = inject(PatternsStore).knownPatterns;
  return computed<PatternFilterOption[]>(() => {
    const byTitle = new Map(knownPatterns().map((pattern) => [pattern.title, pattern]));
    return withAllAndNone([...new Set(games().flatMap((game) => game.patterns ?? []))].filter(Boolean)).map((option) => {
      const pattern = byTitle.get(option.value);
      return { ...option, category: pattern?.category, ratio: pattern?.ratio };
    });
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
    input: { kind: 'typeahead', items: leagueOptions, config: () => inject(TypeaheadConfigService).leagueFilter, emptyValue: [FILTER_ALL] },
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
    input: { kind: 'typeahead', items: patternOptions, config: () => inject(TypeaheadConfigService).patternFilter, emptyValue: [FILTER_ALL] },
  },
];

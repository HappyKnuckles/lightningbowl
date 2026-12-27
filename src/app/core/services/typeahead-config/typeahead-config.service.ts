import { inject, Injectable } from '@angular/core';
import {
  createArsenalBallTypeaheadConfig,
  createBallTypeaheadConfig,
  createBrandTypeaheadConfig,
  createCoreTypeaheadConfig,
  createCoverstockTypeaheadConfig,
} from '../../configs/typeahead/ball.config';
import { LEAGUE_FILTER_TYPEAHEAD_CONFIG, PATTERN_FILTER_TYPEAHEAD_CONFIG } from '../../configs/typeahead/game-filter.config';
import { createPartialPatternTypeaheadConfig } from '../../configs/typeahead/pattern.config';
import { BallFilterService } from '../ball-filter/ball-filter.service';
import { BallService } from '../ball/ball.service';
import { PatternService } from '../pattern/pattern.service';

@Injectable({
  providedIn: 'root',
})
export class TypeaheadConfigService {
  private patternService = inject(PatternService);
  private ballService = inject(BallService);
  private ballFilterService = inject(BallFilterService);

  readonly brand = createBrandTypeaheadConfig();
  readonly core = createCoreTypeaheadConfig();
  readonly coverstock = createCoverstockTypeaheadConfig();
  readonly ball = createBallTypeaheadConfig((term, page) => this.ballService.findBallsPage(term, page, this.ballFilterService.filters().weight));
  readonly arsenalBall = createArsenalBallTypeaheadConfig();
  readonly leagueFilter = LEAGUE_FILTER_TYPEAHEAD_CONFIG;
  readonly patternFilter = PATTERN_FILTER_TYPEAHEAD_CONFIG;

  readonly partialPattern = createPartialPatternTypeaheadConfig((term, page) => this.patternService.findPatternsPage(term, page));
}

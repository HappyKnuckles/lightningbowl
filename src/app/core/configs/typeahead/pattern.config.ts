import { Pattern } from '../../models/pattern.model';
import { TypeaheadConfig } from '../../models/typeahead-config.model';

/** Pattern picker that pages through the pattern API: the passed-in items (the bowler's patterns) first, then all of them. */
export function createPartialPatternTypeaheadConfig(
  pageFn: (term: string, page: number) => Promise<{ items: Partial<Pattern>[]; hasMore: boolean }>,
): TypeaheadConfig<Partial<Pattern>> {
  return {
    title: 'Select Patterns (max 2)',
    searchPlaceholder: 'Search for a pattern',
    loadingText: 'Loading more patterns...',
    noDataText: 'No patterns found!',
    displayFields: [
      { key: 'category', isSecondary: true },
      { key: 'title', isPrimary: true },
    ],
    searchKeys: [], // Not used for API search
    identifierKey: 'title',
    valueKey: 'title',
    maxSelections: 2,
    searchMode: 'api',
    apiPageFn: pageFn,
    customDisplayLogic: (pattern: Partial<Pattern>) => {
      const ratio = pattern.ratio ?? '0';
      const ratioValue = parseFloat(ratio.split(':')[0]);

      let cssClass = '';
      if (ratioValue >= 1 && ratioValue < 4) {
        cssClass = 'red-card';
      } else if (ratioValue >= 4 && ratioValue < 8) {
        cssClass = 'yellow-card';
      } else if (ratioValue >= 8) {
        cssClass = 'green-card';
      }

      return { cssClass };
    },
  };
}

/** A pattern category as an item of the generic typeahead. */
export interface PatternCategoryItem {
  name: string;
}

/** Category picker of the pattern filter: searches the categories locally, any number can be chosen. */
export function createPatternCategoryTypeaheadConfig(): TypeaheadConfig<PatternCategoryItem> {
  return {
    title: 'Select Categories',
    searchPlaceholder: 'Search for categories',
    loadingText: 'Loading more categories...',
    noDataText: 'No categories found!',
    displayFields: [{ key: 'name', isPrimary: true }],
    searchKeys: [{ name: 'name', weight: 1 }],
    identifierKey: 'name',
    valueKey: 'name',
    searchMode: 'local',
  };
}

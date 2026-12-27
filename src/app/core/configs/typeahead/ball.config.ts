import { Ball, Brand, Core, Coverstock } from 'src/app/core/models/ball.model';
import { TypeaheadConfig } from '../../models/typeahead-config.model';
import { ballImageUrl } from '../../utils/ball-utils/ball-image.utils';
import { formatThrowBall } from '../../utils/game-utils/game-ball.utils';

export function createBrandTypeaheadConfig(): TypeaheadConfig<Brand> {
  return {
    title: 'Select Brands',
    searchPlaceholder: 'Search for brands',
    loadingText: 'Loading more brands...',
    noDataText: 'No brands found!',
    displayFields: [{ key: 'brand_name', isPrimary: true }],
    searchKeys: [{ name: 'brand_name', weight: 1 }],
    identifierKey: 'id',
    valueKey: 'brand_name',
    searchMode: 'local',
    showImages: true,
    imageShape: 'rect',
    imageUrlGenerator: (brand: Brand) => brand.logo ?? '',
  };
}

export function createCoreTypeaheadConfig(): TypeaheadConfig<Core> {
  return {
    title: 'Select Cores',
    searchPlaceholder: 'Search for cores',
    loadingText: 'Loading more cores...',
    noDataText: 'No cores found!',
    displayFields: [
      { key: 'brand', isSecondary: true },
      { key: 'core_name', isPrimary: true },
    ],
    searchKeys: [
      { name: 'core_name', weight: 1 },
      { name: 'brand', weight: 0.7 },
    ],
    identifierKey: 'id',
    valueKey: 'core_name',
    searchMode: 'local',
  };
}

export function createCoverstockTypeaheadConfig(): TypeaheadConfig<Coverstock> {
  return {
    title: 'Select Coverstocks',
    searchPlaceholder: 'Search for coverstocks',
    loadingText: 'Loading more coverstocks...',
    noDataText: 'No coverstocks found!',
    displayFields: [
      { key: 'brand', isSecondary: true },
      { key: 'coverstock_name', isPrimary: true },
    ],
    searchKeys: [
      { name: 'coverstock_name', weight: 1 },
      { name: 'brand', weight: 0.7 },
    ],
    identifierKey: 'id',
    valueKey: 'coverstock_name',
    searchMode: 'local',
  };
}

/** Picks from the arsenal, each ball as "Phaze 15lbs", so two weights of one ball can be told apart. */
export function createArsenalBallTypeaheadConfig(): TypeaheadConfig<Ball> {
  return {
    title: 'Balls',
    searchPlaceholder: 'Search for a ball',
    loadingText: 'Loading more balls...',
    noDataText: 'No balls found!',
    displayFields: [
      { key: 'brand_name', isSecondary: true },
      { key: 'ball_name', isPrimary: true },
    ],
    searchKeys: [
      { name: 'ball_name', weight: 1 },
      { name: 'brand_name', weight: 0.7 },
    ],
    identifierKey: 'key',
    valueKey: 'key',
    searchMode: 'local',
    showImages: true,
    imageUrlGenerator: (ball: Ball) => ballImageUrl(ball),
    customDisplayFormatter: (ball: Ball, fieldKey: string) =>
      fieldKey === 'ball_name' ? formatThrowBall({ name: ball.ball_name, weight: ball.core_weight }) : (ball.brand_name ?? ''),
  };
}

export function createBallTypeaheadConfig(
  pageFn: (term: string, page: number) => Promise<{ items: Ball[]; hasMore: boolean }>,
): TypeaheadConfig<Ball> {
  return {
    title: 'New Ball',
    searchPlaceholder: 'Search for balls',
    loadingText: 'Loading more balls...',
    noDataText: 'No balls found!',
    displayFields: [
      { key: 'brand_name_with_date', isSecondary: true },
      { key: 'ball_name', isPrimary: true },
    ],
    searchKeys: [
      { name: 'ball_name', weight: 1 },
      { name: 'brand_name', weight: 0.9 },
      { name: 'core_name', weight: 0.7 },
      { name: 'coverstock_name', weight: 0.7 },
      { name: 'factory_finish', weight: 0.5 },
    ],
    identifierKey: 'key',
    valueKey: 'key',
    searchMode: 'api',
    apiPageFn: pageFn,
    showImages: true,
    imageUrlGenerator: (ball: Ball) => ballImageUrl(ball),
    customDisplayFormatter: (item: Ball, fieldKey: string) => {
      if (fieldKey === 'brand_name_with_date') {
        return `${item.brand_name} (${item.release_date})`;
      }
      const value = item[fieldKey as keyof Ball];
      return value != null ? String(value) : '';
    },
  };
}

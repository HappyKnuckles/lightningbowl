import { TestBed } from '@angular/core/testing';
import { Pattern } from 'src/app/core/models/pattern.model';
import { PatternSortField, PatternSortOption, SortDirection } from 'src/app/core/models/sort.model';
import { FavoritesService } from 'src/app/core/services/favorites/favorites.service';
import { makePattern } from 'src/testing/fixtures';
import { createSpyObj, SpyObj } from 'src/testing/spy-obj';
import { PatternSortService } from './pattern-sort.service';

function option(field: PatternSortField, direction = SortDirection.ASC): PatternSortOption {
  return { field, direction, label: `${field} ${direction}` };
}

describe('PatternSortService', () => {
  let service: PatternSortService;
  let favoritesService: SpyObj<FavoritesService>;

  const patterns: Pattern[] = [
    makePattern({ id: 'p1', url: 'p1', title: 'Shark', distance: '48', ratio: '3:1', volume: '30' }),
    makePattern({ id: 'p2', url: 'p2', title: 'cheetah', distance: '35', ratio: '10:1', volume: '20' }),
    makePattern({ id: 'p3', url: 'p3', title: 'Scorpion', distance: '42', ratio: '5:1', volume: '25' }),
  ];

  let favoriteIds: string[];

  beforeEach(() => {
    favoriteIds = [];
    favoritesService = createSpyObj<FavoritesService>(['isFavorite']);
    favoritesService.isFavorite.mockImplementation((id) => favoriteIds.includes(id));

    TestBed.configureTestingModule({
      providers: [{ provide: FavoritesService, useValue: favoritesService }],
    });
    service = TestBed.inject(PatternSortService);
  });

  it('offers a labelled option per sortable field', () => {
    expect(service.PATTERN_SORT_OPTIONS.length).toBeGreaterThan(0);
    expect(service.PATTERN_SORT_OPTIONS.every((o) => o.label.length > 0)).toBe(true);
  });

  describe('sortPatterns', () => {
    it('sorts by title, ignoring case', () => {
      const sorted = service.sortPatterns(patterns, option(PatternSortField.TITLE));

      expect(sorted.map((p) => p.title)).toEqual(['cheetah', 'Scorpion', 'Shark']);
    });

    it('keeps the order for Best Match', () => {
      const sorted = service.sortPatterns(patterns, option(PatternSortField.RELEVANCE, SortDirection.DESC));

      expect(sorted.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    });

    it('puts the favorites among them first, each block sorted', () => {
      favoriteIds = ['p1', 'p3', 'not-in-the-list'];

      const sorted = service.sortPatterns(patterns, option(PatternSortField.TITLE), true);

      expect(sorted.map((p) => p.title)).toEqual(['Scorpion', 'Shark', 'cheetah']);
    });

    it('sorts numerically on distance and volume', () => {
      const byDistance = service.sortPatterns(patterns, option(PatternSortField.DISTANCE));
      const byVolume = service.sortPatterns(patterns, option(PatternSortField.VOLUME, SortDirection.DESC));

      expect(byDistance.map((p) => p.distance)).toEqual(['35', '42', '48']);
      expect(byVolume.map((p) => p.volume)).toEqual(['30', '25', '20']);
    });

    it('sorts by the numeric value of the oil ratio', () => {
      const sorted = service.sortPatterns(patterns, option(PatternSortField.RATIO));

      expect(sorted.map((p) => p.ratio)).toEqual(['3:1', '5:1', '10:1']);
    });

    it('treats a missing value as an empty one', () => {
      const nameless = makePattern({ id: 'p4', url: 'p4', title: undefined as unknown as string });

      const sorted = service.sortPatterns([...patterns, nameless], option(PatternSortField.TITLE));

      expect(sorted[0].id).toBe('p4');
    });

    it('does not mutate the input array', () => {
      service.sortPatterns(patterns, option(PatternSortField.TITLE), true);

      expect(patterns.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    });
  });
});

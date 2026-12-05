import { TestBed } from '@angular/core/testing';
import { Ball } from '../../models/ball.model';
import { vi } from 'vitest';
import { Pattern } from '../../models/pattern.model';
import { PatternService } from '../pattern/pattern.service';
import { FavoritesService } from './favorites.service';

function makeBall(ballId: string, coreWeight: string): Ball {
  return {
    key: `${ballId}-${coreWeight}`,
    ball_id: ballId,
    core_weight: coreWeight,
    ball_name: ballId,
    brand_id: '',
    brand_name: '',
    ball_image: '',
    thumbnail_image: '',
    core_id: '',
    core_name: '',
    core_image: '',
    core_rg: null,
    core_diff: null,
    core_int_diff: null,
    core_type: '',
    coverstock_id: '',
    coverstock_name: '',
    coverstock_type: '',
    factory_finish: '',
    first_seen_at: '',
    availability: '',
    release_date: '',
    last_update: '',
    us_int: '',
  };
}

function makePattern(id: string): Pattern {
  return {
    id,
    url: `https://patternlibrary.kegel.net/pattern/${id}`,
    title: id,
    category: '',
    distance: '',
    volume: '',
    forward: '',
    reverse: '',
    pump: '',
    pdf_url: '',
    kosi_url: '',
    forwards_data: [],
    reverse_data: [],
    chart_standard: '',
    chart_horizontal: '',
  };
}

describe('FavoritesService', () => {
  let service: FavoritesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(FavoritesService);
    // Clear localStorage before each test
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('Pattern Favorites', () => {
    it('should toggle favorite status', () => {
      const pattern = makePattern('test-pattern-url');

      // Initially should not be favorite
      expect(service.isFavorite(pattern.id)).toBe(false);

      // Toggle to favorite
      const firstToggle = service.toggleFavorite(pattern);
      expect(firstToggle).toBe(true);
      expect(service.isFavorite(pattern.id)).toBe(true);

      // Toggle back to not favorite
      const secondToggle = service.toggleFavorite(pattern);
      expect(secondToggle).toBe(false);
      expect(service.isFavorite(pattern.id)).toBe(false);
    });

    it('should persist favorites in localStorage', () => {
      const pattern1 = makePattern('pattern-1');
      const pattern2 = makePattern('pattern-2');

      service.toggleFavorite(pattern1);
      service.toggleFavorite(pattern2);

      // Create new instance to test persistence
      const newService = TestBed.runInInjectionContext(() => new FavoritesService());

      expect(newService.isFavorite(pattern1.id)).toBe(true);
      expect(newService.isFavorite(pattern2.id)).toBe(true);
    });

    it('should handle invalid localStorage data gracefully', () => {
      localStorage.setItem('favoritePatterns', 'invalid-json');

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());
      expect(newService.getFavoritePatterns()).toEqual([]);
    });

    it('keys favorites saved before patterns had ids by the id in their url', () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, ...savedWithoutId } = makePattern('0404b357-cf52-ec11-8c62-000d3a5afd36');
      localStorage.setItem('favoritePatterns', JSON.stringify([savedWithoutId]));

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());

      expect(newService.isFavorite('0404b357-cf52-ec11-8c62-000d3a5afd36')).toBe(true);
      expect(newService.getFavoritePatterns()[0].id).toBe('0404b357-cf52-ec11-8c62-000d3a5afd36');
    });

    it('keeps favorites without their oil rows, and rewrites old ones that have them', () => {
      localStorage.setItem('favoritePatterns', JSON.stringify([makePattern('old')]));

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());
      newService.toggleFavorite(makePattern('new'));

      expect(newService.getFavoritePatterns().map((p) => 'forwards_data' in p)).toEqual([false, false]);
      const stored = JSON.parse(localStorage.getItem('favoritePatterns')!) as Partial<Pattern>[];
      expect(stored.map((p) => [p.id, 'forwards_data' in p])).toEqual([
        ['old', false],
        ['new', false],
      ]);
    });

    it('rewriting old pattern favorites leaves the ball favorites alone', () => {
      localStorage.setItem('favoriteBalls', JSON.stringify([makeBall('ball-1', '15')]));
      localStorage.setItem('favoritePatterns', JSON.stringify([makePattern('old')]));

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());

      expect(newService.isBallFavorite('ball-1', '15')).toBe(true);
      expect(JSON.parse(localStorage.getItem('favoriteBalls')!)).toHaveLength(1);
    });

    it('loads favorites saved as bare urls by their id', async () => {
      const patternService = TestBed.inject(PatternService);
      const getPatternData = vi.spyOn(patternService, 'getPatternData').mockImplementation(async (id) => makePattern(id));
      localStorage.setItem('favoritePatterns', JSON.stringify(['https://patternlibrary.kegel.net/pattern/abc-1']));

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());

      await vi.waitFor(() => expect(newService.isFavorite('abc-1')).toBe(true));
      expect(getPatternData).toHaveBeenCalledWith('abc-1');
    });
  });

  describe('Ball Favorites', () => {
    it('should toggle ball favorite status', () => {
      const ball = makeBall('test-ball-id', '15lb');

      expect(service.isBallFavorite(ball.ball_id, ball.core_weight)).toBe(false);

      const firstToggle = service.toggleBallFavorite(ball);
      expect(firstToggle).toBe(true);
      expect(service.isBallFavorite(ball.ball_id, ball.core_weight)).toBe(true);

      const secondToggle = service.toggleBallFavorite(ball);
      expect(secondToggle).toBe(false);
      expect(service.isBallFavorite(ball.ball_id, ball.core_weight)).toBe(false);
    });

    it('should persist ball favorites in localStorage', () => {
      const ball1 = makeBall('ball-1', '15lb');
      const ball2 = makeBall('ball-2', '16lb');

      service.addBallFavorite(ball1);
      service.addBallFavorite(ball2);

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());

      expect(newService.isBallFavorite(ball1.ball_id, ball1.core_weight)).toBe(true);
      expect(newService.isBallFavorite(ball2.ball_id, ball2.core_weight)).toBe(true);
    });

    it('should handle invalid ball favorites localStorage data gracefully', () => {
      localStorage.setItem('favoriteBalls', 'invalid-json');

      const newService = TestBed.runInInjectionContext(() => new FavoritesService());
      expect(newService.getFavoriteBallKeys()).toEqual([]);
    });

    it('swaps favorites for fresher copies and ignores balls that are not favorites', () => {
      service.addBallFavorite(makeBall('ball-1', '15'));
      const fresh = { ...makeBall('ball-1', '15'), ball_image: 'https://images.lightningbowl.de/balls/x.png' };

      service.updateFavoriteBalls([fresh, makeBall('ball-2', '15')]);

      expect(service.getFavoriteBalls()).toEqual([fresh]);
      const reloaded = TestBed.runInInjectionContext(() => new FavoritesService());
      expect(reloaded.getFavoriteBalls()).toEqual([fresh]);
    });

    it('should use correct ball key format', () => {
      service.addBallFavorite(makeBall('test-ball-123', '15lb'));

      expect(service.getFavoriteBallKeys()).toContain('test-ball-123-15lb');
    });
  });

  it('should handle both pattern and ball favorites independently', () => {
    const pattern = makePattern('test-pattern');
    const ball = makeBall('test-ball', '15lb');

    service.toggleFavorite(pattern);
    service.addBallFavorite(ball);

    expect(service.isFavorite(pattern.id)).toBe(true);
    expect(service.isBallFavorite(ball.ball_id, ball.core_weight)).toBe(true);

    service.toggleFavorite(pattern);
    expect(service.isFavorite(pattern.id)).toBe(false);
    expect(service.isBallFavorite(ball.ball_id, ball.core_weight)).toBe(true);
  });
});

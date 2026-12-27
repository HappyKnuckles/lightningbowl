import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Pattern } from '../../models/pattern.model';
import { BallService } from '../ball/ball.service';
import { PatternService } from '../pattern/pattern.service';
import { makeBall, makePattern } from 'src/testing/fixtures';
import { FavoritesService } from './favorites.service';

const pattern = (id: string): Pattern => makePattern({ id, url: `https://patternlibrary.kegel.net/pattern/${id}`, title: id });
const stored = (key: string) => JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>[];

describe('FavoritesService', () => {
  /** A fresh service, which reads what's saved now. */
  const create = () => TestBed.runInInjectionContext(() => new FavoritesService());

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => localStorage.clear());

  describe('patterns', () => {
    it('are kept by id, without their oil rows, and saved', () => {
      const service = create();

      service.patterns.toggle(pattern('p1'));

      expect(create().patterns.has(pattern('p1'))).toBe(true);
      expect(stored('favoritePatterns').map((p) => [p['id'], 'forwards_data' in p])).toEqual([['p1', false]]);
    });

    it('saved before patterns had ids get the id from their url, and are saved again without oil rows', () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, ...savedWithoutId } = pattern('0404b357-cf52-ec11-8c62-000d3a5afd36');
      localStorage.setItem('favoritePatterns', JSON.stringify([savedWithoutId]));

      const service = create();

      expect(service.patterns.keys()).toEqual(['0404b357-cf52-ec11-8c62-000d3a5afd36']);
      expect(stored('favoritePatterns').map((p) => [p['id'], 'forwards_data' in p])).toEqual([['0404b357-cf52-ec11-8c62-000d3a5afd36', false]]);
    });

    it('saved as bare urls are looked up by the id in the url', async () => {
      const getPatternData = vi.spyOn(TestBed.inject(PatternService), 'getPatternData').mockImplementation(async (id) => pattern(id));
      localStorage.setItem('favoritePatterns', JSON.stringify(['https://patternlibrary.kegel.net/pattern/abc-1']));

      const service = create();

      await vi.waitFor(() => expect(service.patterns.keys()).toEqual(['abc-1']));
      expect(getPatternData).toHaveBeenCalledWith('abc-1');
    });
  });

  describe('balls', () => {
    it("are matched by the API's key, not one built from the id and weight", () => {
      const service = create();
      const ball = makeBall({ ball_id: 'ball-9', core_weight: '15', key: 'ball-9/15lb' });

      service.balls.toggle(ball);

      expect(service.balls.has(ball)).toBe(true);
      expect(service.balls.has(makeBall({ ball_id: 'ball-9', core_weight: '15' }))).toBe(false);
      expect(service.balls.keys()).toEqual(['ball-9/15lb']);
    });

    it('are one per weight', () => {
      const service = create();

      service.balls.toggle(makeBall({ ball_id: 'b1', core_weight: '15' }));

      expect(service.balls.has(makeBall({ ball_id: 'b1', core_weight: '15' }))).toBe(true);
      expect(service.balls.has(makeBall({ ball_id: 'b1', core_weight: '14' }))).toBe(false);
    });

    it('saved in the old string format get their numbers and key', () => {
      localStorage.setItem('favoriteBalls', JSON.stringify([{ ...makeBall({ ball_id: 'b1' }), key: undefined, core_rg: '2.50' }]));

      const ball = create().balls.all()[0];

      expect(ball.key).toBe('b1-15');
      expect(ball.core_rg).toBe(2.5);
    });

    it('saved as ballId-weight keys are looked up, matching ball and weight', async () => {
      const getBallsByIds = vi
        .spyOn(TestBed.inject(BallService), 'getBallsByIds')
        .mockResolvedValue([makeBall({ ball_id: 'b1', core_weight: '15' }), makeBall({ ball_id: 'b1', core_weight: '14' })]);
      localStorage.setItem('favoriteBalls', JSON.stringify(['b1-15']));

      const service = create();

      await vi.waitFor(() => expect(service.balls.keys()).toEqual(['b1-15']));
      expect(getBallsByIds).toHaveBeenCalledWith(['b1']);
    });
  });

  it('keeps patterns and balls apart, each under its own key', () => {
    localStorage.setItem('favoriteBalls', JSON.stringify([makeBall({ ball_id: 'b1' })]));
    // an old pattern favorite is rewritten on load: the ball favorites must survive it
    localStorage.setItem('favoritePatterns', JSON.stringify([pattern('p1')]));

    const service = create();
    service.patterns.toggle(pattern('p1'));

    expect(service.patterns.all()).toEqual([]);
    expect(service.balls.keys()).toEqual(['b1-15']);
    expect(stored('favoriteBalls')).toHaveLength(1);
  });
});

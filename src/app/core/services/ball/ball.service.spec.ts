import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { BallPage } from 'src/app/core/models/ball.model';
import { environment } from 'src/environments/environment';
import { makeBall } from 'src/testing/fixtures';
import { vi } from 'vitest';
import { CacheService } from '../cache/cache.service';
import { BallService } from './ball.service';

describe('BallService', () => {
  let service: BallService;
  let http: HttpTestingController;
  const api = environment.ballApiEndpoint;

  const pageOf = (content = [makeBall()]): BallPage => ({ content, page: { number: 0, size: 100, totalElements: content.length, totalPages: 1 } });

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(BallService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts a photo to the image search and returns the balls, most alike first', async () => {
    const result = service.findBallsByImage('data:image/jpeg;base64,AAAA', 5);

    const req = http.expectOne((r) => r.url === `${environment.ballImageSearchEndpoint}balls/image-search`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ image: 'data:image/jpeg;base64,AAAA' });
    expect(req.request.params.get('limit')).toBe('5');
    req.flush([
      { score: 0.93, ball: makeBall({ ball_id: '1', ball_name: 'Phaze II' }) },
      { score: 0.81, ball: makeBall({ ball_id: '2', ball_name: 'Phaze 4' }) },
    ]);
    expect((await result).map((b) => b.ball_name)).toEqual(['Phaze II', 'Phaze 4']);
  });

  it('searches balls with the given query parameters', async () => {
    const result = service.searchBalls({ page: 1, brand: ['Storm', 'Hammer'] });

    const req = http.expectOne((r) => r.url === `${api}balls`);
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.getAll('brand')).toEqual(['Storm', 'Hammer']);
    req.flush(pageOf());

    expect((await result).content.length).toBe(1);
  });

  it('finds balls with the same core at the same weight, excluding the ball itself', async () => {
    const ball = makeBall({ ball_id: '7', core_name: 'Velocity', core_weight: '15' });
    const result = service.getBallsByCore(ball);

    const req = http.expectOne((r) => r.url === `${api}balls`);
    expect(req.request.params.get('core')).toBe('Velocity');
    expect(req.request.params.get('excludeId')).toBe('7');
    expect(req.request.params.get('weight')).toBe('15');
    req.flush(pageOf([makeBall({ ball_id: '8' })]));

    expect((await result).map((b) => b.ball_id)).toEqual(['8']);
  });

  it('finds balls with the same coverstock', async () => {
    const result = service.getBallsByCoverstock(makeBall({ ball_id: '7', coverstock_name: 'TX-16' }));

    const req = http.expectOne((r) => r.url === `${api}balls`);
    expect(req.request.params.get('coverstock')).toBe('TX-16');
    req.flush(pageOf([]));

    expect(await result).toEqual([]);
  });

  it('asks the API for similar balls and puts the original first', async () => {
    const ball = makeBall({ ball_id: '7', core_weight: '15' });
    const result = service.getBallsByMovementPattern(ball);

    const req = http.expectOne((r) => r.url.startsWith(api) && r.url.includes('similar'));
    expect(req.request.params.get('weight')).toBe('15');
    req.flush([makeBall({ ball_id: '9' })]);

    expect((await result).map((b) => b.ball_id)).toEqual(['7', '9']);
  });

  it('returns nothing when there are no similar balls', async () => {
    const result = service.getBallsByMovementPattern(makeBall({ ball_id: '7' }));
    http.expectOne((r) => r.url.includes('similar')).flush([]);

    expect(await result).toEqual([]);
  });

  it('loads the coverstock types for the filter', async () => {
    const cache = TestBed.inject(CacheService);
    vi.spyOn(cache, 'get').mockResolvedValue(null);
    vi.spyOn(cache, 'isValid').mockResolvedValue(false);
    const save = vi.spyOn(cache, 'set').mockResolvedValue(undefined);
    const result = service.getCoverstockTypes();

    const req = await vi.waitFor(() => http.expectOne(`${api}coverstock-types`));
    req.flush(['Hybrid Reactive', 'Solid Reactive']);

    expect(await result).toEqual(['Hybrid Reactive', 'Solid Reactive']);
    expect(service.coverstockTypes()).toEqual(['Hybrid Reactive', 'Solid Reactive']);
    expect(save).toHaveBeenCalled();
  });
});

import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { environment } from 'src/environments/environment';

import { CacheService } from '../cache/cache.service';
import { NetworkService } from '../network/network.service';
import { PATTERN_PAGE_SIZE, PatternService } from './pattern.service';

describe('PatternService', () => {
  let service: PatternService;
  let http: HttpTestingController;
  let network: { isOffline: boolean; isOnline: boolean };
  const store = new Map<string, unknown>();

  /** The next request matching `path`, once the service has looked in its cache and sent it. */
  const request = async (path: string): Promise<TestRequest> => {
    const url = `${environment.patternEndpoint}${path}`;
    let sent: TestRequest[] = [];
    // `match` takes the requests off the list, so keep what it found
    await vi.waitFor(() => {
      sent = [...sent, ...http.match((r) => r.url === url)];
      expect(sent).toHaveLength(1);
    });
    return sent[0];
  };

  beforeEach(() => {
    store.clear();
    network = { isOffline: false, isOnline: true };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CacheService,
          useValue: {
            get: vi.fn(async (key: string) => store.get(key) ?? null),
            set: vi.fn(async (key: string, data: unknown) => void store.set(key, data)),
            isValid: vi.fn(async (key: string) => store.has(key)),
          },
        },
        { provide: NetworkService, useValue: network },
      ],
    });
    service = TestBed.inject(PatternService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads a page of the list without the oil rows', async () => {
    const result = service.searchPatterns({ page: 2, sortField: 'distance', sortDirection: 'desc' });

    const req = await request('patterns');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('per_page')).toBe(String(PATTERN_PAGE_SIZE));
    expect(req.request.params.get('sort_field')).toBe('distance');
    expect(req.request.params.get('sort_direction')).toBe('desc');
    expect(req.request.params.get('include_oil')).toBe('false');
    expect(req.request.params.has('q')).toBe(false);
    expect(req.request.params.has('favorite')).toBe(false);
    req.flush({ total: 120, page: 2, per_page: 50, patterns: [{ url: 'u1', title: 'Badger' }] });

    expect(await result).toMatchObject({ total: 120, patterns: [{ title: 'Badger' }] });
  });

  it('sends the trimmed search and the favorites to be listed first', async () => {
    const result = service.searchPatterns({ page: 1, sortField: 'title', sortDirection: 'asc', search: ' Shark ', favorites: ['u2', 'u1'] });

    const req = await request('patterns');
    expect(req.request.params.get('q')).toBe('Shark');
    expect(req.request.params.getAll('favorite')).toEqual(['u2', 'u1']);
    req.flush({ total: 1, patterns: [{ url: 'u2', title: 'Shark' }] });
    await result;
  });

  it('gives a picker nothing offline or when the API fails, instead of an error', async () => {
    const failing = service.findPatternsPage('shark', 0);
    (await request('patterns')).flush('down', { status: 500, statusText: 'Server Error' });
    expect(await failing).toEqual({ items: [], hasMore: false });

    network.isOffline = true;
    expect(await service.findPatternsPage('shark', 0)).toEqual({ items: [], hasMore: false });
  });

  it('pages a picker through the list by title, or through the best matches of a search', async () => {
    const browse = service.findPatternsPage('', 1);
    const browseReq = await request('patterns');
    expect(browseReq.request.params.get('page')).toBe('2');
    expect(browseReq.request.params.get('sort_field')).toBe('title');
    browseReq.flush({ total: 120, patterns: [{ url: 'u1', title: 'Badger' }] });
    expect(await browse).toEqual({ items: [{ url: 'u1', title: 'Badger' }], hasMore: true });

    const search = service.findPatternsPage('shark', 0);
    const searchReq = await request('patterns');
    expect(searchReq.request.params.get('q')).toBe('shark');
    expect(searchReq.request.params.get('sort_field')).toBe('relevance');
    expect(searchReq.request.params.get('sort_direction')).toBe('desc');
    searchReq.flush({ total: 1, patterns: [{ url: 'u2', title: 'Shark' }] });
    expect((await search).hasMore).toBe(false);
  });

  it('finds a pattern by its exact title, ignoring case', async () => {
    const found = service.findPatternByTitle('shark');
    (await request('patterns')).flush({
      total: 2,
      patterns: [
        { url: 'u3', title: 'Shark 2' },
        { url: 'u2', title: 'Shark' },
      ],
    });
    expect((await found)?.url).toBe('u2');

    const missing = service.findPatternByTitle('Cheetah');
    (await request('patterns')).flush({ total: 1, patterns: [{ url: 'u4', title: 'Cheetah 35' }] });
    expect(await missing).toBeUndefined();
  });

  it('keeps an opened pattern for offline use', async () => {
    const pattern = { id: 'abc', url: 'https://patternlibrary.kegel.net/pattern/abc', title: 'Badger', forwards_data: [], reverse_data: [] };
    const first = service.getPatternData(pattern.id);
    const req = await request(`patterns/${pattern.id}`);
    req.flush(pattern);
    expect(await first).toEqual(pattern);

    network.isOffline = true;
    store.set('unrelated', true);
    expect(await service.getPatternData(pattern.id)).toEqual(pattern);
  });

  it('calculates a pattern through the API', async () => {
    const input = { forwards_data: [{ start: '2L', stop: '2R', load: 2, mics: 45, speed: 14 }] };
    const result = service.calculatePattern(input);

    const req = await request('patterns/calculate');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(input);
    req.flush({ distance: "1.96'", volume: '3.33', forward: '3.33', reverse: '0.00', forwards_data: [], reverse_data: [] });

    expect((await result).distance).toBe("1.96'");
  });

  it("passes on the API's message for input it can't calculate", async () => {
    const result = service.calculatePattern({ forwards_data: [] });

    (await request('patterns/calculate')).flush({ error: 'Add at least one forward row' }, { status: 400, statusText: 'Bad Request' });

    await expect(result).rejects.toThrow('Add at least one forward row');
  });

  it('adds a pattern and returns its id', async () => {
    const result = service.addPattern({ title: 'House', forwards_data: [{ start: '2L', stop: '2R', load: 2, mics: 45, speed: 14 }] });

    (await request('add-pattern')).flush({ success: true, pattern_id: 'abc-123' }, { status: 201, statusText: 'Created' });

    expect(await result).toBe('abc-123');
  });

  it('reports a generic error when saving fails for other reasons', async () => {
    const result = service.addPattern({ title: 'House', forwards_data: [] });

    (await request('add-pattern')).flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });

    await expect(result).rejects.toThrow('Error saving pattern.');
  });
});

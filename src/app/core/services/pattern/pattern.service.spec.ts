import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { environment } from 'src/environments/environment';
import { makePattern } from 'src/testing/fixtures';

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

  /** A v2 list page in the ball API's format. */
  const v2Page = (content: object[], number: number, totalElements: number, size = PATTERN_PAGE_SIZE) => ({
    content,
    page: { number, size, totalElements, totalPages: Math.ceil(totalElements / size) },
  });

  it('loads a page of the list from /api/v2/patterns', async () => {
    const result = service.searchPatterns({ page: 2, sortField: 'distance', sortDirection: 'desc' });

    const req = await request('v2/patterns');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('size')).toBe(String(PATTERN_PAGE_SIZE));
    expect(req.request.params.getAll('sort')).toEqual(['distance,desc']);
    expect(req.request.params.has('include_oil')).toBe(false);
    expect(req.request.params.has('q')).toBe(false);
    expect(req.request.params.has('favorite')).toBe(false);
    for (const v1 of ['per_page', 'sort_field', 'sort_direction', 'search']) expect(req.request.params.has(v1)).toBe(false);
    req.flush(v2Page([{ url: 'u1', title: 'Badger' }], 2, 120));

    expect(await result).toMatchObject({ content: [{ title: 'Badger' }], page: { number: 2, totalElements: 120, totalPages: 3 } });
  });

  it('sends the trimmed search and the favorites to be listed first', async () => {
    const result = service.searchPatterns({ page: 0, sortField: 'title', sortDirection: 'asc', search: ' Shark ', favorites: ['u2', 'u1'] });

    const req = await request('v2/patterns');
    expect(req.request.params.get('q')).toBe('Shark');
    expect(req.request.params.getAll('favorite')).toEqual(['u2', 'u1']);
    req.flush(v2Page([{ url: 'u2', title: 'Shark' }], 0, 1));
    await result;
  });

  it('sends the filters and a page size when given', async () => {
    const result = service.searchPatterns({
      page: 0,
      size: 1,
      sortField: 'title',
      sortDirection: 'asc',
      filters: { category: ['House', 'Sport'], minDistance: 38, maxRatio: 4 },
    });

    const req = await request('v2/patterns');
    expect(req.request.params.get('size')).toBe('1');
    expect(req.request.params.getAll('category')).toEqual(['House', 'Sport']);
    expect(req.request.params.get('minDistance')).toBe('38');
    expect(req.request.params.get('maxRatio')).toBe('4');
    req.flush(v2Page([], 0, 0, 1));
    await result;
  });

  it('leaves best match to the API by sending no sort', async () => {
    const result = service.searchPatterns({ page: 0, sortField: 'relevance', sortDirection: 'desc', search: 'shark' });

    const req = await request('v2/patterns');
    expect(req.request.params.has('sort')).toBe(false);
    req.flush(v2Page([], 0, 0));
    await result;
  });

  it('gives a picker nothing offline or when the API fails, instead of an error', async () => {
    const failing = service.findPatternsPage('shark', 0);
    (await request('v2/patterns')).flush('down', { status: 500, statusText: 'Server Error' });
    expect(await failing).toEqual({ items: [], hasMore: false });

    network.isOffline = true;
    expect(await service.findPatternsPage('shark', 0)).toEqual({ items: [], hasMore: false });
  });

  it('pages a picker through the list by title, or through the best matches of a search, counting from 0', async () => {
    const browse = service.findPatternsPage('', 1);
    const browseReq = await request('v2/patterns');
    expect(browseReq.request.params.get('page')).toBe('1');
    expect(browseReq.request.params.getAll('sort')).toEqual(['title,asc']);
    browseReq.flush(v2Page([{ url: 'u1', title: 'Badger' }], 1, 120));
    expect(await browse).toEqual({ items: [{ url: 'u1', title: 'Badger' }], hasMore: true });

    const lastPage = service.findPatternsPage('', 2);
    (await request('v2/patterns')).flush(v2Page([{ url: 'u3', title: 'Zebra' }], 2, 120));
    expect((await lastPage).hasMore).toBe(false);

    const search = service.findPatternsPage('shark', 0);
    const searchReq = await request('v2/patterns');
    expect(searchReq.request.params.get('page')).toBe('0');
    expect(searchReq.request.params.get('q')).toBe('shark');
    expect(searchReq.request.params.has('sort')).toBe(false);
    searchReq.flush(v2Page([{ url: 'u2', title: 'Shark' }], 0, 1));
    expect((await search).hasMore).toBe(false);
  });

  it('finds a pattern by its exact title, ignoring case', async () => {
    const found = service.findPatternByTitle('shark');
    (await request('v2/patterns')).flush(
      v2Page(
        [
          { url: 'u3', title: 'Shark 2' },
          { url: 'u2', title: 'Shark' },
        ],
        0,
        2,
      ),
    );
    expect((await found)?.url).toBe('u2');

    const missing = service.findPatternByTitle('Cheetah');
    (await request('v2/patterns')).flush(v2Page([{ url: 'u4', title: 'Cheetah 35' }], 0, 1));
    expect(await missing).toBeUndefined();
  });

  it('keeps an opened pattern for offline use', async () => {
    const pattern = { id: 'abc', url: 'https://patternlibrary.kegel.net/pattern/abc', title: 'Badger', forwards_data: [], reverse_data: [] };
    const first = service.getPatternData(pattern.id);
    const req = await request(`v2/patterns/${pattern.id}`);
    req.flush(pattern);
    expect(await first).toEqual(pattern);

    network.isOffline = true;
    store.set('unrelated', true);
    expect(await service.getPatternData(pattern.id)).toEqual(pattern);
  });

  it('calculates a pattern through the API', async () => {
    const input = { forwards_data: [{ start: '2L', stop: '2R', load: 2, mics: 45, speed: 14 }] };
    const result = service.calculatePattern(input);

    const req = await request('v2/pattern-calculations');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(input);
    req.flush({ distance: "1.96'", volume: '3.33', forward: '3.33', reverse: '0.00', forwards_data: [], reverse_data: [] });

    expect((await result).distance).toBe("1.96'");
  });

  it("passes on the API's message for input it can't calculate", async () => {
    const result = service.calculatePattern({ forwards_data: [] });

    (await request('v2/pattern-calculations')).flush({ error: 'Add at least one forward row' }, { status: 400, statusText: 'Bad Request' });

    await expect(result).rejects.toThrow('Add at least one forward row');
  });

  it('adds a pattern and returns it', async () => {
    const result = service.addPattern({ title: 'House', forwards_data: [{ start: '2L', stop: '2R', load: 2, mics: 45, speed: 14 }] });

    const req = await request('v2/patterns');
    expect(req.request.method).toBe('POST');
    req.flush(makePattern({ id: 'abc-123', title: 'House' }), { status: 201, statusText: 'Created' });

    expect(await result).toMatchObject({ id: 'abc-123', title: 'House' });
  });

  it("passes on the API's message when too many patterns wait for review", async () => {
    const result = service.addPattern({ title: 'House', forwards_data: [] });

    (await request('v2/patterns')).flush({ error: 'Too many patterns' }, { status: 429, statusText: 'Too Many Requests' });

    await expect(result).rejects.toThrow('Too many patterns');
  });

  it('reports a generic error when saving fails for other reasons', async () => {
    const result = service.addPattern({ title: 'House', forwards_data: [] });

    (await request('v2/patterns')).flush({ error: 'boom' }, { status: 500, statusText: 'Server Error' });

    await expect(result).rejects.toThrow('Error saving pattern.');
  });

  it('reads categories and stats through the v2 routes', async () => {
    const categories = service.getPatternCategories();
    (await request('v2/categories')).flush(['House', 'Sport']);
    expect(await categories).toEqual(['House', 'Sport']);

    const stats = service.getPatternStats();
    (await request('v2/stats')).flush({ total_patterns: 2 });
    expect(await stats).toEqual({ total_patterns: 2 });
  });
});

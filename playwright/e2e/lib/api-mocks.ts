import type { Page, Route } from '@playwright/test';
import type { Alley } from '../../../src/app/core/models/alley.model';
import type { Ball } from '../../../src/app/core/models/ball.model';
import type { Pattern } from '../../../src/app/core/models/pattern.model';

/**
 * Opt-in data mocks for the network-backed libraries (Ball / Pattern / Alley). The
 * screenshot system deliberately hits the LIVE APIs; e2e instead serves small,
 * fixed fixtures so the Ball/Pattern Library tests are deterministic and offline.
 *
 * Playwright applies the most recently registered matching route first, so the
 * broad catch-all is registered before the specific endpoints.
 */

const json = (route: Route, data: unknown) =>
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(data) });

// 1×1 transparent PNG so ball thumbnails resolve instantly instead of hanging
// the image waiters on unreachable hosts.
const PNG_1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');

/** Hosts the app may use as `ballApiEndpoint`: own ball API, bowwwl proxy, proxy previews. */
const BALL_API_HOST = /(?:balls|proxy)\.lightningbowl\.de\/api\/|lightningbowl-bowwwl-proxy-[^/]*\.vercel\.app\/api\//;

const lower = (value: unknown): string => String(value ?? '').toLowerCase();

/**
 * Minimal stand-in for `GET balls`: search (substring on name, brand, core,
 * coverstock; comma-separated terms), weight, exact `id`/`name` lists and
 * Spring-style paging. Enough for the app's list, pickers and name lookups.
 */
function queryBalls(url: string, balls: Ball[]) {
  const params = new URL(url).searchParams;
  const terms = lower(params.get('search') ?? params.get('q') ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const weight = params.get('weight');
  const ids = params.getAll('id');
  const names = params.getAll('name').map(lower);

  const matches = balls.filter((ball) => {
    if (weight && Number(ball.core_weight) !== Number(weight)) return false;
    if (ids.length > 0 && !ids.includes(ball.ball_id)) return false;
    if (names.length > 0 && !names.includes(lower(ball.ball_name))) return false;
    if (terms.length === 0) return true;
    const text = [ball.ball_name, ball.brand_name, ball.core_name, ball.coverstock_name].map(lower).join(' ');
    return terms.some((term) => text.includes(term));
  });

  const page = Number(params.get('page') ?? 0);
  const size = Number(params.get('size') ?? 20);
  return {
    content: matches.slice(page * size, page * size + size),
    page: { number: page, size, totalElements: matches.length, totalPages: Math.ceil(matches.length / size) },
  };
}

/** Mock the ball API (own backend or bowwwl proxy) and the bowwwl thumbnails. */
export async function installBowwwlMocks(page: Page, balls: Ball[]): Promise<void> {
  // Catch-all (lowest priority): brands/cores/coverstocks and anything else → empty list.
  await page.route(BALL_API_HOST, (route) => json(route, []));
  // List, search, filters and paging.
  await page.route(/\/api\/balls(\?|$)/, (route) => json(route, queryBalls(route.request().url(), balls)));
  // One ball in all its weights: own API `balls/{id}`, proxy `ball?id=`.
  await page.route(/\/api\/balls\/[^/?]+(\?|$)|\/api\/ball\?/, (route) => {
    const url = new URL(route.request().url());
    const id = url.searchParams.get('id') ?? decodeURIComponent(url.pathname.split('/').pop() ?? '');
    const weight = url.searchParams.get('weight');
    const variants = balls.filter((b) => b.ball_id === id && (!weight || Number(b.core_weight) === Number(weight)));
    return variants.length > 0
      ? json(route, variants)
      : route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"Ball not found"}' });
  });
  // Similar reaction: own API `balls/{id}/similar`, proxy `similar-balls`.
  await page.route(/\/api\/balls\/[^/?]+\/similar|\/api\/similar-balls/, (route) => json(route, []));
  // Ball thumbnails (bowwwl.com) → instant 1×1 PNG so image waiters don't hang.
  await page.route(/bowwwl\.com\//, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1x1 }));
}

/** Mock the pattern API: paged library list and search, and a pattern's detail. */
export async function installPatternMocks(page: Page, patterns: Pattern[]): Promise<void> {
  // Catch-all (lowest priority): an empty list.
  const emptyPage = { content: [], page: { number: 0, size: 50, totalElements: 0, totalPages: 0 } };
  await page.route(/pattern\.lightningbowl\.de\/api\//, (route) => json(route, emptyPage));
  // Library list and search (`/api/v2/patterns`), all matches on page 0, without the oil rows (as the app asks for them).
  await page.route(/\/api\/v2\/patterns\?/, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const number = Number(params.get('page') ?? 0);
    const q = (params.get('q') ?? '').toLowerCase();
    const matched = patterns.filter((p) => p.title.toLowerCase().includes(q));
    const summaries = matched.map(({ forwards_data: _f, reverse_data: _r, ...summary }) => summary);
    const size = Math.max(matched.length, 1);
    return json(route, {
      content: number === 0 ? summaries : [],
      page: { number, size, totalElements: matched.length, totalPages: matched.length ? 1 : 0 },
    });
  });
  // A pattern's detail, with its oil rows.
  await page.route(/\/api\/v2\/patterns\/[^?]+$/, (route) => {
    const key = decodeURIComponent(route.request().url().split('/api/v2/patterns/')[1] ?? '');
    const pattern = patterns.find((p) => p.id === key);
    return pattern ? json(route, pattern) : route.fallback();
  });
}

/**
 * Mock the alley search: Nominatim geocodes `town` (anything else → no match),
 * Overpass lists `alleys` around it, and the Google Places fallback stays empty.
 * Local dev calls the upstreams directly; deployed builds go through the /api
 * proxies, so both shapes of URL are matched.
 */
export async function installAlleyMocks(page: Page, town: { name: string; lat: number; lon: number }, alleys: Alley[]): Promise<void> {
  await page.route(/nominatim\.openstreetmap\.org\/search|\/api\/nominatim/, (route) => {
    const q = (new URL(route.request().url()).searchParams.get('q') ?? '').toLowerCase();
    const found = q.includes(town.name.toLowerCase());
    return json(route, found ? [{ lat: String(town.lat), lon: String(town.lon), display_name: town.name }] : []);
  });
  await page.route(/overpass-api\.de\/api\/interpreter|\/api\/overpass/, (route) =>
    json(route, {
      elements: alleys.map((alley) => ({
        type: 'node',
        id: Number(alley.id.split('/')[1]),
        lat: alley.lat,
        lon: alley.lon,
        tags: { name: alley.name, leisure: 'bowling_alley' },
      })),
    }),
  );
  await page.route(/\/api\/places/, (route) => json(route, { places: [] }));
}

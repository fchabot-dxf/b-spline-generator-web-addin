/**
 * The worker's Openverse route (cloud/preset-worker/src/openverse-route.js), driven through the real worker fetch handler with
 * a mocked global fetch: only the declared params reach api.openverse.org (mature=false forced, page_size <= 40), the registered
 * key's token is fetched once and reused, a 429 comes back as a 429, and with no secrets the call goes out anonymously.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import worker from '../cloud/preset-worker/src/index.js';
import { _resetOpenverseForTests } from '../cloud/preset-worker/src/openverse-route.js';

const ID = 'dummy-client-id';          // never the real credentials
const SECRET = 'dummy-client-secret';
const TOKEN_URL = 'https://api.openverse.org/v1/auth_tokens/token/';
const SEARCH = 'https://api.openverse.org/v1/images/';
const PAGE = JSON.stringify({ result_count: 1, results: [{ id: 'a', title: 'Black Cat Vector', license: 'cc0', url: 'https://x.test/cat.svg' }] });

let calls;
function mockFetch({ searchStatus = 200, searchBody = PAGE, tokenStatus = 200, expiresIn = 36000 } = {}) {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === TOKEN_URL) {
      return tokenStatus === 200
        ? new Response(JSON.stringify({ access_token: `tok-${calls.length}`, token_type: 'Bearer', expires_in: expiresIn, scope: 'read write' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        : new Response(JSON.stringify({ error: 'invalid_client' }), { status: tokenStatus });
    }
    if (url.startsWith(SEARCH)) return new Response(searchBody, { status: searchStatus, headers: { 'Content-Type': 'application/json' } });
    throw new Error(`unexpected fetch ${url}`);
  }));
}
const secrets = { OPENVERSE_CLIENT_ID: ID, OPENVERSE_CLIENT_SECRET: SECRET };
const get = (path, env = secrets, method = 'GET') => worker.fetch(new Request(`https://w.test${path}`, { method }), env);
const searches = () => calls.filter((c) => c.url.startsWith(SEARCH));
const tokens = () => calls.filter((c) => c.url === TOKEN_URL);

beforeEach(() => { _resetOpenverseForTests(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('worker GET /openverse/images', () => {
  it('forwards only the whitelisted params, page_size at most 40, mature=false forced', async () => {
    mockFetch();
    const r = await get('/openverse/images?q=cat&page=2&page_size=500&license=cc0,by&license_type=commercial&category=illustration&extension=svg&mature=true&source=flickr&url=https://evil.test&token=x');
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await r.json()).toEqual(JSON.parse(PAGE));
    expect(searches()).toHaveLength(1);
    const sent = new URL(searches()[0].url);
    expect(sent.origin + sent.pathname).toBe(SEARCH);
    expect(Object.fromEntries(sent.searchParams)).toEqual({
      q: 'cat', page: '2', page_size: '40', license: 'cc0,by', license_type: 'commercial', category: 'illustration', extension: 'svg', mature: 'false',
    });
  });

  it('gets the token once with client_credentials and reuses it; the secret never comes back', async () => {
    mockFetch();
    const a = await get('/openverse/images?q=cat');
    await get('/openverse/images?q=dog');
    expect(tokens()).toHaveLength(1);
    const form = new URLSearchParams(tokens()[0].init.body);
    expect(tokens()[0].init.method).toBe('POST');
    expect(Object.fromEntries(form)).toEqual({ grant_type: 'client_credentials', client_id: ID, client_secret: SECRET });
    expect(searches()).toHaveLength(2);
    for (const s of searches()) expect(s.init.headers.Authorization).toBe('Bearer tok-1');
    expect(await a.text()).not.toContain(SECRET);
  });

  it('asks for a new token once the cached one is near its expiry', async () => {
    mockFetch({ expiresIn: 60 });        // shorter than the refresh margin: never reused
    await get('/openverse/images?q=cat');
    await get('/openverse/images?q=dog');
    expect(tokens()).toHaveLength(2);
  });

  it('passes a 429 through as a 429 with Openverse\'s body', async () => {
    const detail = JSON.stringify({ detail: 'Request was throttled. Expected available in 85389 seconds.' });
    mockFetch({ searchStatus: 429, searchBody: detail });
    const r = await get('/openverse/images?q=cat');
    expect(r.status).toBe(429);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await r.json()).toEqual(JSON.parse(detail));
  });

  it('with no secrets set, searches anonymously (no token request, no Authorization)', async () => {
    mockFetch();
    const r = await get('/openverse/images?q=cat', {});
    expect(r.status).toBe(200);
    expect(tokens()).toHaveLength(0);
    expect(searches()[0].init.headers.Authorization).toBeUndefined();
  });

  it('a failing token endpoint falls back to an anonymous search', async () => {
    mockFetch({ tokenStatus: 401 });
    const r = await get('/openverse/images?q=cat');
    expect(r.status).toBe(200);
    expect(searches()[0].init.headers.Authorization).toBeUndefined();
  });

  it('only GET, and only its own path: a POST asks nothing, a neighbouring path falls through to the other routes', async () => {
    mockFetch();
    expect((await get('/openverse/images?q=cat', secrets, 'POST')).status).toBe(405);
    expect((await get('/openverse/other?q=cat', { PRESETS: { get: async () => null, getWithMetadata: async () => ({ value: null, metadata: null }) } })).status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});

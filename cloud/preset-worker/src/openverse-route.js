// Openverse image search for the B-Spline app's Icon library (Pixel), through Fred's registered key.
//
//   GET /openverse/images?q=&page=&page_size=&license=&license_type=&category=&extension=
//       -> Openverse's own JSON (https://api.openverse.org/v1/images/), status passed through (429 stays 429)
//
// Not an open proxy: only the params in OPENVERSE_PARAMS are forwarded (anything else is dropped), page_size is
// at most OPENVERSE_MAX_PAGE_SIZE and mature=false is always sent. Only GET.
// Auth: client_credentials with the worker secrets OPENVERSE_CLIENT_ID / OPENVERSE_CLIENT_SECRET; the access token
// is kept until shortly before it expires (in memory per isolate, plus caches.default where the Cache API exists).
// With no secrets set (or the token endpoint failing) the call goes out anonymously, Openverse's small free quota.
// The secret and the token are never logged and never returned.
//
// Returns null for every other path so existing worker routes fall through.

export const OPENVERSE_UPSTREAM = 'https://api.openverse.org/v1/images/';
export const OPENVERSE_TOKEN_URL = 'https://api.openverse.org/v1/auth_tokens/token/';
export const OPENVERSE_PATH = '/openverse/images';
export const OPENVERSE_MAX_PAGE_SIZE = 40;
/** The params forwarded, each with how its value is cleaned (null = dropped). */
export const OPENVERSE_PARAMS = Object.freeze({
  q: (v) => text(v, 200),
  page: (v) => int(v, 1, 1000),
  page_size: (v) => int(v, 1, OPENVERSE_MAX_PAGE_SIZE),
  license: (v) => text(v, 120),
  license_type: (v) => text(v, 60),
  category: (v) => text(v, 60),
  extension: (v) => text(v, 60),
});
const TOKEN_MARGIN_S = 120;          // a token is refreshed this long before Openverse says it expires
const TOKEN_RETRY_MS = 60 * 1000;    // after a failed token request, anonymous calls for this long (no hammering)
const TOKEN_CACHE_KEY = 'https://openverse-token.projects-dansemur.internal/v1';
const USER_AGENT = 'projects-dansemur-worker (B-Spline app Icon library; +https://bspline-generator.pages.dev)';

function text(v, max) { const s = String(v).trim(); return s ? s.slice(0, max) : null; }
function int(v, lo, hi) { const n = Math.floor(Number(v)); return Number.isFinite(n) ? String(Math.min(hi, Math.max(lo, n))) : null; }

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}
function reply(body, status) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? 'public, max-age=600' : 'no-store', ...corsHeaders() },
  });
}

/** The upstream URL for a request: whitelisted params only, mature=false forced. */
export function upstreamUrl(url) {
  const out = new URLSearchParams();
  for (const [name, clean] of Object.entries(OPENVERSE_PARAMS)) {
    if (!url.searchParams.has(name)) continue;
    const v = clean(url.searchParams.get(name));
    if (v !== null) out.set(name, v);
  }
  out.set('mature', 'false');
  return `${OPENVERSE_UPSTREAM}?${out}`;
}

// ── Access token ─────────────────────────────────────────────────────────────
const _token = { value: null, exp: 0, failedAt: 0 };
export function _resetOpenverseForTests() { _token.value = null; _token.exp = 0; _token.failedAt = 0; }

async function cacheGet() {
  try {
    if (typeof caches === 'undefined' || !caches.default) return null;
    const hit = await caches.default.match(TOKEN_CACHE_KEY);
    if (!hit) return null;
    const t = await hit.json();
    return t && t.value && t.exp > Date.now() ? t : null;
  } catch (_) { return null; }
}
async function cachePut(t) {
  try {
    if (typeof caches === 'undefined' || !caches.default) return;
    const ttl = Math.max(1, Math.floor((t.exp - Date.now()) / 1000));
    await caches.default.put(TOKEN_CACHE_KEY, new Response(JSON.stringify(t), { headers: { 'Cache-Control': `max-age=${ttl}` } }));
  } catch (_) { /* best effort: the in-memory copy still holds */ }
}

async function cacheDrop() {
  try { if (typeof caches !== 'undefined' && caches.default) await caches.default.delete(TOKEN_CACHE_KEY); } catch (_) { /* best effort */ }
}

/** A bearer token, or null (no secrets set, or the token endpoint failed recently: the call goes out anonymously). */
async function accessToken(env, now = Date.now()) {
  if (!env.OPENVERSE_CLIENT_ID || !env.OPENVERSE_CLIENT_SECRET) return null;
  if (_token.value && now < _token.exp) return _token.value;
  if (now - _token.failedAt < TOKEN_RETRY_MS) return null;
  const cached = await cacheGet();
  if (cached) { _token.value = cached.value; _token.exp = cached.exp; return cached.value; }
  try {
    const res = await fetch(OPENVERSE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.OPENVERSE_CLIENT_ID, client_secret: env.OPENVERSE_CLIENT_SECRET }).toString(),
    });
    const body = res.ok ? await res.json() : null;
    if (!body || !body.access_token) throw new Error(`token ${res.status}`);
    const life = Math.max(0, (Number(body.expires_in) || 3600) - TOKEN_MARGIN_S);
    _token.value = body.access_token;
    _token.exp = now + life * 1000;
    _token.failedAt = 0;
    await cachePut({ value: _token.value, exp: _token.exp });
    return _token.value;
  } catch (_) {
    _token.value = null; _token.exp = 0; _token.failedAt = now;
    return null;
  }
}

async function search(target, token) {
  const headers = { Accept: 'application/json', 'User-Agent': USER_AGENT };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(target, { headers });
}

/**
 * @param {Request} request
 * @param {{OPENVERSE_CLIENT_ID?: string, OPENVERSE_CLIENT_SECRET?: string}} env
 * @param {URL} url
 * @returns {Promise<Response|null>}
 */
export async function handleOpenverse(request, env, url) {
  const path = url.pathname.replace(/\/+$/, '');
  if (path !== OPENVERSE_PATH) return null;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() });
  if (request.method !== 'GET') return reply(JSON.stringify({ error: 'method not allowed' }), 405);

  const target = upstreamUrl(url);
  try {
    let token = await accessToken(env);
    let res = await search(target, token);
    if (res.status === 401 && token) {          // a revoked / expired token: forget it, ask for a new one once
      _token.value = null; _token.exp = 0;
      await cacheDrop();
      token = await accessToken(env);
      res = await search(target, token);
    }
    return reply(await res.text(), res.status);
  } catch (_) {
    return reply(JSON.stringify({ error: 'openverse unreachable' }), 502);
  }
}

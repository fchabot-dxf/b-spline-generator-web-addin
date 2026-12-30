/**
 * Weekly boards, the worker side (Fred 2026-12-29): the scheduled task saves with its OWN key (X-Weekly-Key, secret WEEKLY_KEY),
 * never the edit password. It may PUT /projects/<"weekly ..."> with a project JSON -- also over an existing weekly board (a rework
 * replaces it in place) -- and nothing else: no other name, no DELETE, no other route. Drives the real worker fetch handler on
 * an in-memory KV (as edit-gate-worker.test.js).
 */
import { describe, it, expect } from 'vitest';
import worker from '../cloud/preset-worker/src/index.js';
import { WEEKLY_GATE } from '../cloud/preset-worker/src/weekly-gate.js';
import { MAX_BODY_BYTES } from '../cloud/preset-worker/src/body.js';

const KEY = 'dummy-weekly-key'; // never the real one
const PW = 'dummy-edit-password';

function kv() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k).v : null; },
    async getWithMetadata(k) { return m.has(k) ? { value: m.get(k).v, metadata: m.get(k).meta || null } : { value: null, metadata: null }; },
    async put(k, v, opts = {}) { m.set(k, { v: String(v), meta: opts.metadata, ttl: opts.expirationTtl }); },
    async delete(k) { m.delete(k); },
    async list({ prefix = '' } = {}) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ name: k, metadata: m.get(k).meta })) }; },
  };
}
const envWith = ({ key = KEY, pw = PW } = {}) => ({ PRESETS: kv(), LOADER_APPS: kv(), PAGE_VIEWS: kv(), BUS_DATA: kv(), PENPLOTTER: kv(),
  ...(key ? { WEEKLY_KEY: key } : {}), ...(pw ? { EDIT_PASSWORD: pw } : {}) });
const call = (env, method, path, { key, pw, body } = {}) => {
  const headers = { 'CF-Connecting-IP': '1.1.1.1' };
  if (key !== undefined) headers[WEEKLY_GATE.header] = key;
  if (pw) headers.Authorization = `Bearer ${pw}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return worker.fetch(new Request(`https://w.test${path}`, { method, headers, body }), env);
};
const P1 = JSON.stringify({ P: { widthIn: 6, heightIn: 9 }, preDelta: null, postDelta: null, extraThickenThinMask: null, thumbnail: null });
const P2 = JSON.stringify({ P: { widthIn: 5, heightIn: 8 } });
const WEEKLY = 'weekly 2026-12-31 05';
const at = (name) => `/projects/${encodeURIComponent(name)}`;

describe('weekly boards: the weekly key writes "weekly ..." projects only', () => {
  it('the key saves a "weekly ..." project (no edit password), and it shows in the list', async () => {
    const env = envWith();
    const r = await call(env, 'PUT', at(WEEKLY), { key: KEY, body: P1 });
    expect(r.status).toBe(200);
    expect(await env.PRESETS.get(WEEKLY)).toBe(P1);
    expect((await (await call(env, 'GET', '/projects')).json()).names).toContain(WEEKLY);
  });

  it('a rework replaces a weekly board in place (same name)', async () => {
    const env = envWith();
    await env.PRESETS.put(WEEKLY, P1);
    expect((await call(env, 'PUT', at(WEEKLY), { key: KEY, body: P2 })).status).toBe(200);
    expect(await env.PRESETS.get(WEEKLY)).toBe(P2);
  });

  it('with the key, a non-weekly name is refused (403) and an existing one is never overwritten', async () => {
    const env = envWith();
    await env.PRESETS.put('Fred board', P1);
    for (const name of ['Fred board', 'new board', 'weeklyX', 'Weekly 2026-12-31 01', 'folder/weekly 1', ' weekly 1']) {
      const r = await call(env, 'PUT', at(name), { key: KEY, body: P2 });
      expect(r.status, name).toBe(403);
    }
    expect(await env.PRESETS.get('Fred board')).toBe(P1);
    expect(await env.PRESETS.get('new board')).toBeNull();
  });

  it('the key can delete nothing, weekly or not', async () => {
    const env = envWith();
    await env.PRESETS.put(WEEKLY, P1);
    await env.PRESETS.put('Fred board', P1);
    expect((await call(env, 'DELETE', at(WEEKLY), { key: KEY })).status).toBe(403);
    expect((await call(env, 'DELETE', at('Fred board'), { key: KEY })).status).toBe(403);
    expect(await env.PRESETS.get(WEEKLY)).toBe(P1);
    expect(await env.PRESETS.get('Fred board')).toBe(P1);
  });

  it('the key opens no other route: the /presets alias, CAM profiles, the loader, a POST', async () => {
    const env = envWith();
    expect((await call(env, 'PUT', `/presets/${encodeURIComponent(WEEKLY)}`, { key: KEY, body: P1 })).status).toBe(403);
    expect((await call(env, 'PUT', '/cam-profiles/mill', { key: KEY, body: P1 })).status).toBe(403);
    expect((await call(env, 'PUT', '/loader/apps', { key: KEY, body: JSON.stringify({ apps: [] }) })).status).toBe(403);
    expect((await call(env, 'POST', at(WEEKLY), { key: KEY, body: P1 })).status).toBe(403);
    expect(env.PRESETS.m.size).toBe(0);
    expect(await env.LOADER_APPS.get('registry')).toBeNull();
  });

  it('the body must be a project JSON under the size cap', async () => {
    const env = envWith();
    for (const body of ['not json', '[1,2]', JSON.stringify({ a: 1 }), JSON.stringify({ P: [1] }), 'null']) {
      expect((await call(env, 'PUT', at(WEEKLY), { key: KEY, body })).status, body).toBe(400);
    }
    const big = JSON.stringify({ P: { pad: 'x'.repeat(MAX_BODY_BYTES) } });
    expect((await call(env, 'PUT', at(WEEKLY), { key: KEY, body: big })).status).toBe(413);
    expect(await env.PRESETS.get(WEEKLY)).toBeNull();
  });

  it('a wrong or empty key -> 401; no WEEKLY_KEY secret -> 503 (closed until Fred sets it)', async () => {
    expect((await call(envWith(), 'PUT', at(WEEKLY), { key: 'nope', body: P1 })).status).toBe(401);
    expect((await call(envWith(), 'PUT', at(WEEKLY), { key: '', body: P1 })).status).toBe(401);
    const closed = envWith({ key: null });
    expect((await call(closed, 'PUT', at(WEEKLY), { key: 'anything', body: P1 })).status).toBe(503);
    expect(closed.PRESETS.m.size).toBe(0);
  });

  it('the key is not the edit password, and the edit password still works without the header', async () => {
    const env = envWith();
    // the weekly key sent as the edit password opens nothing
    expect((await call(env, 'PUT', at('Fred board'), { pw: KEY, body: P1 })).status).toBe(401);
    // a weekly-key request never falls back to the edit password, even with a right one beside it
    expect((await call(env, 'PUT', at('Fred board'), { key: KEY, pw: PW, body: P1 })).status).toBe(403);
    expect(await env.PRESETS.get('Fred board')).toBeNull();
    expect((await call(env, 'PUT', at('Fred board'), { pw: PW, body: P1 })).status).toBe(200);
  });

  it('reads stay open with the header; CORS lets the header through', async () => {
    const env = envWith();
    await env.PRESETS.put(WEEKLY, P1);
    expect((await call(env, 'GET', at(WEEKLY), { key: 'nope' })).status).toBe(200);
    const r = await worker.fetch(new Request(`https://w.test${at(WEEKLY)}`, { method: 'OPTIONS' }), env);
    expect(r.headers.get('Access-Control-Allow-Headers')).toMatch(/X-Weekly-Key/);
  });
});

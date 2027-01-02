/** The owner's usage log route (cloud/preset-worker/src/usage-route.js) on the real worker + an in-memory KV. */
import { describe, it, expect } from 'vitest';
import worker from '../cloud/preset-worker/src/index.js';

const DUMMY = 'dummy-test-password';
function kv() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k).v : null; },
    async getWithMetadata(k) { return m.has(k) ? { value: m.get(k).v, metadata: m.get(k).meta || null } : { value: null, metadata: null }; },
    async put(k, v, opts = {}) { m.set(k, { v: String(v), meta: opts.metadata }); },
    async delete(k) { m.delete(k); },
    async list({ prefix = '' } = {}) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ name: k })) }; },
  };
}
const envWith = () => ({ PRESETS: kv(), LOADER_APPS: kv(), PAGE_VIEWS: kv(), BUS_DATA: kv(), PENPLOTTER: kv(), EDIT_PASSWORD: DUMMY });
const call = (env, method, path, { pw, body } = {}) => worker.fetch(new Request(`https://w.test${path}`, {
  method, headers: { 'CF-Connecting-IP': '2.2.2.2', ...(pw ? { Authorization: `Bearer ${pw}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
}), env);
const ev = (n, o = {}) => ({ n, t: 1000 + n, kind: 'tap', id: `c${n}`, label: 'x', panel: 'panel-board', tier: 'easy', view: 'sidebar', w: 390, ...o });
const DEV = 'abcdefgh1234';

describe('/usage', () => {
  it('reads AND writes need the edit password', async () => {
    const env = envWith();
    expect((await call(env, 'PUT', `/usage/${DEV}`, { body: { events: [ev(1)] } })).status).toBe(401);
    expect((await call(env, 'GET', `/usage/${DEV}`)).status).toBe(401);
    expect((await call(env, 'GET', '/usage')).status).toBe(401);
    expect((await call(env, 'PUT', `/usage/${DEV}`, { pw: DUMMY, body: { events: [ev(1)] } })).status).toBe(200);
  });
  it('appends; a resent batch adds nothing twice; the list and the log read back', async () => {
    const env = envWith();
    const put = (events) => call(env, 'PUT', `/usage/${DEV}`, { pw: DUMMY, body: { label: 'phone 390', events } }).then((r) => r.json());
    expect(await put([ev(1), ev(2)])).toMatchObject({ stored: 2, added: 2 });
    expect(await put([ev(2), ev(3)])).toMatchObject({ stored: 3, added: 1 });
    const log = await (await call(env, 'GET', `/usage/${DEV}`, { pw: DUMMY })).json();
    expect(log.events.map((e) => e.n)).toEqual([1, 2, 3]);
    expect(log.label).toBe('phone 390');
    expect((await (await call(env, 'GET', '/usage', { pw: DUMMY })).json()).devices).toEqual([{ deviceId: DEV, label: 'phone 390', count: 3 }]);
  });
  it('is not a project: the project list never shows it; junk is refused', async () => {
    const env = envWith();
    await call(env, 'PUT', `/usage/${DEV}`, { pw: DUMMY, body: { events: [ev(1)] } });
    expect((await (await call(env, 'GET', '/projects')).json()).names).toEqual([]);
    expect((await call(env, 'PUT', '/usage/x', { pw: DUMMY, body: { events: [] } })).status).toBe(400);
    expect((await call(env, 'PUT', `/usage/${DEV}`, { pw: DUMMY, body: { nope: 1 } })).status).toBe(400);
  });
});

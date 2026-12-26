/**
 * The brick matrix's one boot retry (tools/brick-matrix/boot.mjs). MEASURED: the palette DOCUMENT cancelled under load
 * (net::ERR_ABORTED, seat D's parallel strokes run r8) leaves the page on about:blank -- a reload reloads about:blank and
 * never boots, a fresh navigate boots (seat A, Fetch.failRequest 'Aborted'). A lost MODULE keeps its reload.
 */
import { describe, it, expect } from 'vitest';
import { bootRetry, BOOT_RELOAD_ERRORS, BOOT_RENAVIGATE_ERRORS } from '../tools/brick-matrix/boot.mjs';

describe('brick matrix boot retry', () => {
  it('the palette document aborted -> a fresh navigate (D r8, verbatim)', () => {
    expect(bootRetry(['bspline_gen_palette.html: net::ERR_ABORTED'])).toBe('navigate');
    expect(bootRetry(['bspline_gen_palette.html?realCloud=1: net::ERR_ABORTED'])).toBe('navigate');
  });
  it('a module lost to the network stack -> one reload, as before', () => {
    for (const e of BOOT_RELOAD_ERRORS) expect(bootRetry([`core/state.js: ${e}`])).toBe('reload');
  });
  it('a MODULE aborted is not retried (only the document case was measured)', () => {
    expect(bootRetry(['core/state.js: net::ERR_ABORTED'])).toBe(null);
  });
  it('nothing failed, or an unrelated failure (the cloud stand-in port 9) -> no retry', () => {
    expect(bootRetry([])).toBe(null);
    expect(bootRetry(['http://127.0.0.1:9/cloud-off/projects?_=1: net::ERR_UNSAFE_PORT'])).toBe(null);
  });
  it('the two declared lists do not overlap', () => {
    expect(BOOT_RENAVIGATE_ERRORS.filter((e) => BOOT_RELOAD_ERRORS.includes(e))).toEqual([]);
  });
});

import { bootOrReload } from '../tools/brick-matrix/boot.mjs';
describe('bootOrReload (the one wait every reloading row uses)', () => {
  const mk = (boots, failed = []) => {
    const calls = [], logs = [], failedRequests = [...failed];
    const queue = [...boots];
    return { calls, logs, failedRequests, page: { waitOnce: async () => queue.shift(), send: async (m, p) => { calls.push(m); }, failedRequests, url: 'u', log: (l) => logs.push(l) } };
  };
  it('first wait fails on ERR_NO_BUFFER_SPACE, second boots -> one reload, booted, reload line logged', async () => {
    const t = mk([{ booted: false, why: 'core/state.js failed to load' }, { booted: true, why: 'bootRestore.complete' }], ['core/state.js: net::ERR_NO_BUFFER_SPACE']);
    const r = await bootOrReload(t.page);
    expect(r).toEqual({ booted: true, why: 'bootRestore.complete', reloaded: 'reload' });
    expect(t.calls).toEqual(['Page.reload']);
    expect(t.logs).toEqual(['the app never booted (core/state.js: net::ERR_NO_BUFFER_SPACE) -- one reload']);
  });
  it('a booted page is not touched', async () => {
    const t = mk([{ booted: true, why: 'x' }]);
    expect((await bootOrReload(t.page)).reloaded).toBe(null);
    expect(t.calls).toEqual([]);
  });
  it('still dead after the retry -> why is logged, booted false', async () => {
    const t = mk([{ booted: false, why: 'w1' }, { booted: false, why: 'w2' }], ['core/state.js: net::ERR_NO_BUFFER_SPACE']);
    const r = await bootOrReload(t.page);
    expect(r.booted).toBe(false);
    expect(t.logs[1]).toMatch(/never booted \(w2; failed requests: none\) after one reload/);
  });
  it('dead with no retryable failure -> no retry, why logged', async () => {
    const t = mk([{ booted: false, why: 'never set' }]);
    await bootOrReload(t.page);
    expect(t.calls).toEqual([]);
    expect(t.logs).toEqual(['the app never booted (never set; failed requests: none)']);
  });
});

describe('bootOrReload ends the wait early', () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // a wait that would run 5 s; failures land when the test says
  const rig = (failAtMs, preexisting = []) => {
    const failedRequests = [...preexisting], calls = [], logs = []; let waits = 0;
    const waitOnce = async (shouldStop) => {
      waits++;
      if (waits === 2) return { booted: true, why: 'bootRestore.complete' };
      const t0 = Date.now();
      if (failAtMs != null) setTimeout(() => failedRequests.push('main/stamp/_update-scheduler.js: net::ERR_NO_BUFFER_SPACE'), failAtMs);
      while (Date.now() - t0 < 5000) { if (shouldStop()) return { booted: false, why: 'ended early' }; await sleep(20); }
      return { booted: false, why: 'never set in 5 s' };
    };
    return { failedRequests, calls, logs, page: { waitOnce, send: async (m) => { calls.push(m); }, failedRequests, url: 'u', log: (l) => logs.push(l) } };
  };
  it('a retryable failure at ~0.2 s retries at once, long before the 5 s wait would end', async () => {
    const t = rig(200);
    const t0 = Date.now();
    const r = await bootOrReload(t.page);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r).toEqual({ booted: true, why: 'bootRestore.complete', reloaded: 'reload' });
    expect(t.calls).toEqual(['Page.reload']);
    expect(t.logs[0]).toMatch(/_update-scheduler\.js: net::ERR_NO_BUFFER_SPACE\) -- one reload/);
  });
  it('a STALE retryable entry from an earlier load does not end the wait', async () => {
    const t = rig(null, ['core/state.js: net::ERR_NO_BUFFER_SPACE']);
    const w = Date.now();
    const p = bootOrReload({ ...t.page, waitOnce: async (stop) => { const t0 = Date.now(); while (Date.now() - t0 < 300) { if (stop()) return { booted: false, why: 'stopped' }; await sleep(20); } return { booted: true, why: 'booted on its own' }; } });
    const r = await p;
    expect(r.why).toBe('booted on its own');
    expect(t.calls).toEqual([]);
    expect(Date.now() - w).toBeGreaterThanOrEqual(280);
  });
});

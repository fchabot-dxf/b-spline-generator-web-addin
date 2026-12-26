/** The matrix's touch (tools/brick-matrix/touch.mjs): a tap's touchEnd must not wait on the touchStart's reply. */
import { describe, it, expect } from 'vitest';
import { touchSeq } from '../tools/brick-matrix/touch.mjs';

describe('brick matrix touch', () => {
  const rig = (startReplyMs) => {
    const log = [];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const send = async (m, p) => { log.push(`sent ${p.type}`); if (p.type === 'touchStart') await sleep(startReplyMs); log.push(`reply ${p.type}`); return {}; };
    return { log, send, sleep };
  };
  it('touchEnd is sent before the slow touchStart reply arrives, in order', async () => {
    const t = rig(80);
    await touchSeq(t, [[10, 20]]);
    expect(t.log.slice(0, 2)).toEqual(['sent touchStart', 'sent touchEnd']);
    expect(t.log.indexOf('sent touchEnd')).toBeLessThan(t.log.indexOf('reply touchStart'));
  });
  it('a drag keeps start, moves, end in order and sends the right points', async () => {
    const sent = [];
    await touchSeq({ send: async (m, p) => { sent.push([p.type, p.touchPoints[0]?.x]); }, sleep: async () => {} }, [[1, 0], [2, 0], [3, 0]]);
    expect(sent).toEqual([['touchStart', 1], ['touchMove', 2], ['touchMove', 3], ['touchEnd', undefined]]);
  });
  it('a declared hold waits between start and end', async () => {
    const sent = [], slept = [];
    await touchSeq({ send: async (m, p) => { sent.push(p.type); }, sleep: async (ms) => { slept.push(ms); sent.push('sleep'); } }, [[1, 1]], 30, { holdMs: 600 });
    expect(sent).toEqual(['touchStart', 'sleep', 'touchEnd']);
    expect(slept).toEqual([600]);
  });
});

import { touchFrames } from '../tools/brick-matrix/touch.mjs';
import { readdirSync, readFileSync } from 'node:fs';
describe('brick matrix touchFrames (swipes, gestures)', () => {
  it('a swipe: every frame and the end are sent while the start reply is still pending, in order', async () => {
    const log = [];
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const send = async (m, p) => { log.push(p.type); await sleep(100); };
    await touchFrames({ send, sleep }, [[{ x: 1, y: 1 }], [{ x: 1, y: 2 }], [{ x: 1, y: 3 }]], { stepMs: 5 });
    expect(log).toEqual(['touchStart', 'touchMove', 'touchMove', 'touchEnd']);
  });
  it('the swipe finishes in about its own step time, not one page reply per event', async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const send = () => sleep(150);
    const t0 = Date.now();
    await touchFrames({ send, sleep }, Array.from({ length: 9 }, () => [{ x: 0, y: 0 }]), { stepMs: 10 });
    expect(Date.now() - t0).toBeLessThan(400); // awaiting each reply would be 10 x 150 ms
  });
  it('no group sends its own awaited touchStart (only the mid-gesture-reading pinch in layout.mjs may)', () => {
    const dir = 'tools/brick-matrix/groups';
    const raw = readdirSync(dir).filter((f) => /type: 'touchStart'/.test(readFileSync(`${dir}/${f}`, 'utf8')));
    expect(raw).toEqual([]);
  });
});

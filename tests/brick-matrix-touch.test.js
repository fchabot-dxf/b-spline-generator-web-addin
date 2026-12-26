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

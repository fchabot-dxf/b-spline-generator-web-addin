/**
 * tools/brick-matrix/tap-work.mjs -- the blind group's TAP WORK / AMBIENT read of a timed action's trace (advisor
 * 2026-12-28). The events below have Chrome's own trace shapes (ph X / I, ts + dur in µs, args.data: EventDispatch type,
 * TimerInstall / TimerFire timerId, RequestAnimationFrame / FireAnimationFrame id, console.timeStamp message), as the
 * matrix receives them from Tracing.dataCollected on the page's main thread.
 */
import { describe, it, expect } from 'vitest';
import { tapWork, unionUs, TAP_EVENT_TYPE } from '../tools/brick-matrix/tap-work.mjs';
import { blindDetail, isGesture, BLIND_BUDGET } from '../tools/brick-matrix/groups/blind.mjs';

const P = 7, T = 1; // the page renderer's pid / main thread
const at = (ms) => 1e6 + ms * 1000; // trace µs for "ms after t0"
const mark = { name: 'TimeStamp', ph: 'I', pid: P, tid: T, ts: at(0), args: { data: { message: 'blindT0' } } };
const task = (ms, dur) => ({ name: 'ThreadControllerImpl::RunTask', ph: 'X', pid: P, tid: T, ts: at(ms), dur: dur * 1000 });
const ev = (name, ms, dur, data = {}) => ({ name, ph: 'X', pid: P, tid: T, ts: at(ms), dur: dur * 1000, args: { data } });
const inst = (name, ms, data) => ({ name, ph: 'I', pid: P, tid: T, ts: at(ms), args: { data } });

describe('blind tap work', () => {
  it('a sidebar eye tap: its click JS counts, the paint frame and the 3D frame before the card only in AMBIENT', () => {
    // MEASURED shape (main 8e053c12, CPU x4, a red run): a 48 ms 3D loop frame, then the click task (8 ms click + 38 ms
    // commit + 15 ms paint), the card at 110 ms
    const events = [mark,
      task(4, 55), ev('FireAnimationFrame', 5, 48, { id: 900 }), ev('FunctionCall', 5, 48, { functionName: 'loop' }),
      task(60, 45), ev('EventDispatch', 60, 8, { type: 'click' }), ev('Commit', 70, 25), ev('Paint', 90, 15),
      task(108, 300), ev('FireAnimationFrame', 108, 290, { id: 901 })];
    const r = tapWork(events, { endMs: 110 });
    expect(r.tapMs).toBe(8);
    expect(r.ambientMs).toBe(55 + 45 + 2); // the 300 ms task clipped at the card
    expect(r.tapTop[0]).toEqual([8, 'EventDispatch(click)']);
  });

  it('work the handler schedules before the card counts too: a timer it set, a frame it asked for, followed on', () => {
    const events = [mark,
      task(10, 6), ev('EventDispatch', 10, 5, { type: 'pointerup' }), inst('TimerInstall', 12, { timerId: 3 }),
      task(30, 62), ev('TimerFire', 30, 60, { timerId: 3 }), inst('RequestAnimationFrame', 50, { id: 44 }),
      task(100, 21), ev('FireAnimationFrame', 100, 20, { id: 44 }),
      task(130, 40), ev('TimerFire', 130, 40, { timerId: 99 })]; // someone else's timer: ambient only
    const r = tapWork(events, { endMs: 200 });
    expect(r.tapMs).toBe(5 + 60 + 20);
    expect(r.ambientMs).toBe(6 + 62 + 21 + 40);
  });

  it('the microtasks after a dispatch from script (a field set + change) count; the harness scroll does not', () => {
    const events = [mark,
      task(0, 15), ev('EventDispatch', 1, 2, { type: 'scroll' }),
      task(20, 70), ev('EventDispatch', 21, 3, { type: 'input' }), ev('EventDispatch', 25, 4, { type: 'change' }), ev('RunMicrotasks', 30, 55),
      task(95, 30), ev('RunMicrotasks', 96, 25)]; // a later task's microtasks: not the action's
    const r = tapWork(events, { endMs: 300 });
    expect(r.tapMs).toBe(3 + 4 + 55);
  });

  it('overlapping work counts once (a nested dispatch inside a click), and nothing after the card', () => {
    const events = [mark, task(10, 100), ev('EventDispatch', 10, 80, { type: 'click' }), ev('EventDispatch', 20, 30, { type: 'pointerup' })];
    expect(tapWork(events, { endMs: 50 }).tapMs).toBe(40);
    expect(unionUs([[0, 10], [5, 20], [30, 40]], 0, 100)).toBe(30);
  });

  it('a gesture (a stroke): its moves are live feedback -- the window starts at the release task; what a move scheduled still counts', () => {
    // MEASURED shape (a brush stroke, main 8e053c12, CPU x4): pointermoves of 4-22 ms each across the stroke, then the release
    const events = [mark,
      task(0, 20), ev('EventDispatch', 0, 16, { type: 'pointerdown' }),
      task(40, 25), ev('EventDispatch', 40, 22, { type: 'pointermove' }), inst('TimerInstall', 50, { timerId: 8 }),
      task(80, 12), ev('EventDispatch', 80, 10, { type: 'pointermove' }),
      // the release's task: the last move coalesced into it first (20 ms of feedback), then the pointerup and the touchend
      task(280, 29), ev('EventDispatch', 280, 20, { type: 'pointermove' }), ev('EventDispatch', 300, 3, { type: 'pointerup' }), ev('EventDispatch', 304, 4, { type: 'touchend' }),
      task(320, 31), ev('TimerFire', 320, 30, { timerId: 8 })]; // the debounced bake a move set, before the card: counts
    const r = tapWork(events, { endMs: 400, fromRelease: true });
    expect(r.fromMs).toBe(300);
    expect(r.tapMs).toBe(3 + 4 + 30);
    expect(r.ambientMs).toBe(9 + 31);
    expect(tapWork(events, { endMs: 400 }).tapMs).toBe(16 + 22 + 10 + 20 + 3 + 4 + 30); // a tap's window: from t0
  });

  it('no t0 mark (the trace lost its start): null, so the row falls back to the long-task number', () => {
    expect(tapWork([task(0, 60)], { endMs: 100 })).toBeNull();
  });

  it('the row detail: tap work against the budget, ambient flagged only before a card, the old long-task number labelled', () => {
    const m = { blindMs: 37, cardMs: 170, actMs: 154, longestMs: 85, tasks: [[60, 85]] };
    const d = blindDetail(m, { tapMs: 8, ambientMs: 210, fromMs: 0, tapTop: [[8, 'EventDispatch(click)']] }, 25, 150);
    expect(d).toMatch(/^tap work 8 ms \(budget 25\), ambient 210 ms \(flag at 150\) AMBIENT HIGH -- a flag, not a failure/);
    expect(d).toMatch(/old measure \(transition\): long-task blind 37 ms/);
    const noCard = blindDetail({ ...m, cardMs: null }, { tapMs: 39, ambientMs: 196, fromMs: 0, tapTop: [] }, 100, 150);
    expect(noCard).toMatch(/ambient 196 ms \(no card: to settled, not flagged\)/);
    expect(noCard).not.toMatch(/AMBIENT HIGH/);
    expect(blindDetail(m, null, 25)).toMatch(/^tap work: no trace read/);
    expect(BLIND_BUDGET.rows.filter((r) => isGesture(r.act)).map((r) => r.name)).toEqual(['Surface: smoothing slider drag', 'Brush stroke', 'Raised brush stroke', 'Grout cut stroke', 'Area brush stroke']);
  });

  it('the input events are the user ones', () => {
    for (const t of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'click', 'input', 'change', 'keydown', 'focusin']) expect(TAP_EVENT_TYPE.test(t)).toBe(true);
    for (const t of ['scroll', 'load', 'editorCommit', 'resize', 'message']) expect(TAP_EVENT_TYPE.test(t)).toBe(false);
  });
});

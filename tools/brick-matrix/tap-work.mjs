// The blind group's TAP WORK / AMBIENT measure (advisor 2026-12-28, after fix-eye-hide-bricks / fix-hide-bricks-freeze):
// a light Chrome trace of each timed action, read here. Pure: the trace's events in, two numbers out.
//
// WHY (MEASURED, CPU x4, the sidebar Bricks eye on main 8e053c12): the old number summed browser LONG TASKS before the card,
// and those only exist from 50 ms up -- a 49 ms task read 0 and a 51 ms one straddling the card about 37, so small rows
// flipped 0 / 37. And what filled the window was mostly not the tap: the tap's own JS was 4-14 ms, while sidebar paint /
// layerize / commit frames (12-39 ms each) and 3D preview frames already in flight (48 ms) made the reds.
//   TAP WORK  the action's own JavaScript before the card: its input events' dispatch (touch / pointer / mouse / click /
//             input / change / key / focus), and what it scheduled -- a timer it set or an animation frame it asked for that
//             fires before the card, followed transitively -- plus the microtasks run after them in the same task.
//             Overlaps counted once; clipped to [t0, card). The verdict (each row's existing budget).
//   AMBIENT   every main-thread task in [t0, card), no floor (paint, layout, commit, the 3D loop, the tap): a reported
//             number with a flag limit (BLIND_BUDGET.ambientFlagMs) that warns, never fails.
// A GESTURE (a stroke, a slider drag) is read from its release, not t0: its moves are its live feedback (fromRelease below).
// Not followed: a continuation after an await on a fetch / dynamic import (its task is not linked in the trace) -- AMBIENT
// still shows it.

/** The trace categories a timed action records (light: top-level tasks, the timeline's dispatch / timer / frame events,
 *  the microtask runs). */
export const TAP_TRACE_CATEGORIES = 'toplevel,devtools.timeline,v8.execute';
/** The input events whose dispatch is the action's own work (the harness's own scroll is not one). */
export const TAP_EVENT_TYPE = /^(touch|pointer|mouse|click$|dblclick$|auxclick$|contextmenu$|input$|beforeinput$|change$|key|focus|blur$|wheel$|gotpointercapture$|lostpointercapture$)/;
/** A gesture's release (its last input): where a stroke's / a slider drag's window starts (`fromRelease`). */
export const RELEASE_EVENT_TYPE = /^(pointerup|pointercancel|touchend|touchcancel|mouseup|click|change)$/;
const TOP_TASK = /^(ThreadControllerImpl::RunTask|RunTask)$/;

const dataOf = (e) => (e.args && (e.args.data || e.args.beginData)) || {};

/** Union length (µs) of intervals [a, b), each clipped to [lo, hi). */
export function unionUs(intervals, lo, hi) {
  const iv = intervals.map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, curA = null, curB = null;
  for (const [a, b] of iv) {
    if (curB == null || a > curB) { if (curB != null) total += curB - curA; curA = a; curB = b; } else if (b > curB) curB = b;
  }
  if (curB != null) total += curB - curA;
  return total;
}

/**
 * Read one timed action's trace. `events`: Tracing.dataCollected values; `t0Mark`: the console.timeStamp message set at
 * t0 (its thread IS the page's main thread, its ts the trace time of t0); `endMs`: the window's end after t0 (the card's
 * first visible frame; no card: the caller's end). `fromRelease` (a stroke, a slider drag): the window starts at the task of
 * the gesture's LAST release event instead of t0 -- the moves before it are the gesture's live feedback (the stroke drawn,
 * the thumb moved), while the card is for what the release starts (MEASURED: a brush stroke's 12 pointermoves summed 74-146 ms
 * of drawing, none over 22, while its long-task blind read 0). What the gesture's events scheduled still counts when it
 * fires inside the window. Returns null when the mark is missing, else
 * { tapMs, ambientMs, fromMs, tapTop: [[ms, label]...] } (ms rounded to 0.1; fromMs = the window's start after t0).
 */
export function tapWork(events, { t0Mark = 'blindT0', endMs, fromRelease = false }) {
  const mark = events.find((e) => e.name === 'TimeStamp' && dataOf(e).message === t0Mark);
  if (!mark) return null;
  const { pid, tid } = mark, T0 = mark.ts, T1 = T0 + endMs * 1000;
  const mine = events.filter((e) => e.pid === pid && e.tid === tid && e.ts + (e.dur || 0) >= T0 - 1000 && e.ts <= T1)
    .sort((a, b) => a.ts - b.ts || (b.dur || 0) - (a.dur || 0));
  const tops = mine.filter((e) => e.ph === 'X' && TOP_TASK.test(e.name));
  const topOf = (e) => tops.find((t) => t.ts <= e.ts && e.ts < t.ts + t.dur) || null;
  const timers = new Set(), frames = new Set(), roots = [];
  const inRoot = (ts) => roots.some((r) => r.ts <= ts && ts <= r.ts + r.dur);
  for (const e of mine) {
    const d = dataOf(e);
    if (e.name === 'TimerInstall' && d.timerId != null) { if (inRoot(e.ts)) timers.add(d.timerId); continue; }
    if (e.name === 'RequestAnimationFrame' && d.id != null) { if (inRoot(e.ts)) frames.add(d.id); continue; }
    if (e.ph !== 'X') continue;
    const own = (e.name === 'EventDispatch' && TAP_EVENT_TYPE.test(String(d.type || '')))
      || (e.name === 'TimerFire' && timers.has(d.timerId))
      || (e.name === 'FireAnimationFrame' && frames.has(d.id));
    if (own) { roots.push(e); continue; }
    // the microtasks a root's task runs after it (an async handler's continuation, a dispatch from script)
    if (e.name === 'RunMicrotasks') { const t = topOf(e); if (t && roots.some((r) => r.ts < e.ts && topOf(r) === t)) roots.push(e); }
  }
  // the window's start: t0, or (a gesture) its release -- the first release event of the task that ran the last one (a last
  // pointermove coalesced into that task runs before it, and is still the gesture's feedback: MEASURED, an area-brush stroke's
  // last move took 20.5 ms in its pointerup's task)
  let W0 = T0;
  if (fromRelease) {
    const rels = mine.filter((e) => e.name === 'EventDispatch' && e.ph === 'X' && e.ts >= T0 && e.ts < T1 && RELEASE_EVENT_TYPE.test(String(dataOf(e).type || '')));
    const last = rels[rels.length - 1];
    if (last) { const t = topOf(last); W0 = (t ? rels.find((e) => topOf(e) === t) : last).ts; }
  }
  const us = (list) => unionUs(list.map((e) => [e.ts, e.ts + (e.dur || 0)]), W0, T1);
  const r1 = (x) => Math.round(x / 100) / 10;
  const label = (e) => { const d = dataOf(e); return e.name + (d.type ? `(${d.type})` : '') + (e.name === 'TimerFire' ? `(timer ${d.timerId})` : ''); };
  const tapTop = roots.map((e) => [r1(unionUs([[e.ts, e.ts + (e.dur || 0)]], W0, T1)), label(e)]).filter(([ms]) => ms >= 1)
    .sort((a, b) => b[0] - a[0]).slice(0, 4);
  return { tapMs: r1(us(roots)), ambientMs: r1(us(tops)), fromMs: r1(W0 - T0), tapTop };
}

/**
 * core/perf-stage.js -- in-page stage timings for probes (bricks speed, 2026-12-28).
 *
 * A DevTools profile inlines the engine's hot loops, so a probe times the declared stages in the page instead:
 * perfStage(name, fn) runs fn and, ONLY while a probe has set globalThis.__bsplinePerf = true, records a
 * performance measure named `name` around it (read back with performance.getEntriesByType('measure')). Off (every
 * real session): one property read, then fn -- nothing recorded, nothing kept.
 */
const on = () => typeof globalThis !== 'undefined' && globalThis.__bsplinePerf === true && typeof performance !== 'undefined';
const measure = (name, t0) => { try { performance.measure(name, { start: t0, end: performance.now() }); } catch (_) { /* no measure */ } };

/** fn() timed as `name` (sync; a returned promise is timed until it settles). */
export function perfStage(name, fn) {
  if (!on()) return fn();
  const t0 = performance.now();
  let r;
  try { r = fn(); } catch (e) { measure(name, t0); throw e; }
  if (r && typeof r.then === 'function') return r.finally(() => measure(name, t0));
  measure(name, t0);
  return r;
}

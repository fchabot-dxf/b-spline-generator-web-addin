// Brick matrix: one real CDP touch. A TAP or SWIPE must not depend on how fast the page answers: the touchEnd goes out
// right behind the touchStart (CDP runs a session's Input commands in order), never after waiting for each reply -- on a
// busy page a reply took 640-860 ms, past layer-stack.js pressHold's 450 ms, and a tap became a long-press that opened the
// row's context menu (Surface node, 11a25ab5, blind "Wall Generate"), a quick swipe became a row drag (layers "Row drag by
// touch"). A touch that MEANS a hold says so: { holdMs } waits between start and the first move/end.

/** frames: a list of frames, each a list of touchPoints ({x, y, ...}); the first is the start, the last frame is NOT the end
 *  (the end is always sent after). opts { stepMs: gap between frames, holdMs: wait after the start }. */
export async function touchFrames({ send, sleep }, frames, { stepMs = 30, holdMs = 0 } = {}) {
  const ev = (type, touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
  const sent = [ev('touchStart', frames[0])];
  if (holdMs) await sleep(holdMs);
  for (const f of frames.slice(1)) { await sleep(stepMs); sent.push(ev('touchMove', f)); }
  sent.push(ev('touchEnd', []));
  await Promise.all(sent);
}

/** One finger through points [[x, y], ...] (a tap is one point). */
export const touchSeq = (ctx, points, stepMs = 30, { holdMs = 0 } = {}) =>
  touchFrames(ctx, points.map((p) => [{ x: p[0], y: p[1] }]), { stepMs, holdMs });

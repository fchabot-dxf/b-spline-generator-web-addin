// Brick matrix: one real CDP touch. A TAP must not depend on how fast the page answers: the touchEnd goes out right
// behind the touchStart (CDP runs a session's Input commands in order), never after waiting for the start's reply -- on a
// busy page that reply took 640-860 ms, past layer-stack.js pressHold's 450 ms, and the tap became a long-press that
// opened the row's context menu over the tap point (Surface node, 11a25ab5, blind "Wall Generate"). A touch that MEANS a
// hold says so: { holdMs } waits between start and end (none of today's callers hold).
export async function touchSeq({ send, sleep }, points, stepMs = 30, { holdMs = 0 } = {}) {
  const ev = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  const sent = [ev('touchStart', points[0])];
  if (holdMs) await sleep(holdMs);
  for (const p of points.slice(1)) { await sleep(stepMs); sent.push(ev('touchMove', p)); }
  sent.push(ev('touchEnd'));
  await Promise.all(sent);
}

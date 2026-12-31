// The frame template's outline on a 4 x 6 board, read from THIS checkout's own frame engine in node (the same pure
// functions the editor draws it with: core/frame-record.js FRAME_DEFS + editor/editor-frame-profile.js frameCutProfile),
// so a recipe can keep its subject inside the shape. Editor inches (origin top-left, y down).
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';

const HTML = `${ROOT}/b-spline-gen/html`;
const { FRAME_DEFS } = await import(pathToFileURL(`${HTML}/core/frame-record.js`).href);
const { frameCutProfile } = await import(pathToFileURL(`${HTML}/editor/editor-frame-profile.js`).href);

/** { inside(x, y, margin = 0) -> bool, span(y) -> [xLeft, xRight] | null, polygon } for a template on a W x H board. */
export function frameShape(templateId, W = 4, H = 6) {
  const prof = frameCutProfile(FRAME_DEFS, { templateId, params: {} }, { widthIn: W, heightIn: H });
  if (!prof) throw new Error('no frame profile for ' + templateId);
  const poly = prof.polygon.map((p) => (Array.isArray(p) ? p : [p.x, p.y]));
  const n = poly.length;
  const edgeDist = (x, y) => {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-12;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    return best;
  };
  const inPoly = (x, y) => {
    let c = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const span = (y) => {
    const xs = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n];
      if ((ay <= y) !== (by <= y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
    if (!xs.length) return null;
    return [Math.min(...xs), Math.max(...xs)];
  };
  return { inside: (x, y, margin = 0) => inPoly(x, y) && (margin <= 0 || edgeDist(x, y) >= margin), span, polygon: poly, name: prof.name };
}

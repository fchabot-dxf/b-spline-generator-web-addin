/**
 * core/preview/stock-outline.js -- the STOCK in the 3D view (Fred 2027-01-02: "we need a preview of the stock outline when there is
 * one"): the edges of the CAM setup's stock box round the board, and the setup's own axes at its work zero (X red, Y green, Z blue,
 * as in Fusion: they show a board turned in its stock). `outline` = core/fusion-stock.js stockOutline. Display only: never in a
 * snapshot, never exported.
 */
export const STOCK_LOOK = Object.freeze({
  edge: 0xb45309, edgeOpacity: 0.85,
  axes: Object.freeze([0xff3b30, 0x34c759, 0x2f6bff]),
  axisShare: 0.12, // an axis mark's length, of the stock's longest side
});

/** A THREE.Group named 'stockOutline' for `outline` ({ edges: [[a, b]], zero, axes, size }, board inches). */
export function stockOutlineGroup(THREE, outline) {
  const group = new THREE.Group();
  group.name = 'stockOutline';
  const lines = (name, pts, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ transparent: true, ...mat }));
    l.name = name;
    group.add(l);
    return l;
  };
  lines('Stock edges', outline.edges.flat(2), { color: STOCK_LOOK.edge, opacity: STOCK_LOOK.edgeOpacity });
  const len = outline.size * STOCK_LOOK.axisShare;
  outline.axes.forEach((a, j) => {
    const end = outline.zero.map((v, k) => v + a[k] * len);
    // seen through the board: a zero under it (a back setup's) must still show
    lines(`Work zero ${'XYZ'[j]}`, [...outline.zero, ...end], { color: STOCK_LOOK.axes[j], opacity: 1, depthTest: false, depthWrite: false }).renderOrder = 8;
  });
  return group;
}

export function disposeStockOutline(group) {
  for (const c of group.children) { c.geometry.dispose(); c.material.dispose(); }
}

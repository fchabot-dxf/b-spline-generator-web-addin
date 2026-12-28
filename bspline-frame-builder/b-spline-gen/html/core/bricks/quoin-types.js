/**
 * Quoin types (Fred 2026-12-28: "Use a quoin there" -- quoins are their own declared types, any frame corner slot takes
 * one). A slot names its type by ONE declared field (the arch head's springer: ARCH_SPECS.arch_head.springerQuoin); the
 * slot's code calls quoinBlock and never knows the shape. The full quoin table (a 'Corners' picker, more types) extends
 * QUOIN_TYPES here.
 *
 * A type's block(ctx) builds the stone standing on a straight vertical side (a jamb) in board inches:
 *   ctx = { xo, n, y1, Dw, Sw, J }
 *     xo  the side's outer edge (the band's outer line), n = +1 when the inside is +x, -1 when it is -x;
 *     y1  the block's top (y grows down), a joint below the course above it;
 *     Dw  the band's depth above the slot (the head: hood + rings), Sw the band's depth below it (the side course),
 *         each measured from xo to a joint past the rows' inner edge; J the joint.
 *   returns { polygon, clear, yFoot }
 *     polygon  the stone (convex);
 *     clear    the board the wall keeps off: the stone and a joint round its inner faces, from a joint above its top
 *              (y1 - J) to its foot line;
 *     yFoot    the level line the course below it starts on (a joint below the stone).
 */

export const QUOIN_TYPES = Object.freeze({
  // plain: one square block, the band's full depth each way -- no sloped face; the rows above start on its top, the
  // course below under its foot, the wall stepping round its inner corner
  plain: Object.freeze({
    label: 'Plain',
    block: ({ xo, n, y1, Dw, J }) => {
      const w = Dw - J, y2 = y1 + w, yFoot = y2 + J;
      return {
        polygon: [{ x: xo, y: y1 }, { x: xo + n * w, y: y1 }, { x: xo + n * w, y: y2 }, { x: xo, y: y2 }],
        clear: [{ x: xo - n * Dw, y: y1 - J }, { x: xo + n * Dw, y: y1 - J }, { x: xo + n * Dw, y: yFoot }, { x: xo - n * Dw, y: yFoot }],
        yFoot,
      };
    },
  }),
});

/** the block of quoin type `type` for one slot (see the header); throws on an undeclared type */
export function quoinBlock(type, ctx) {
  const t = QUOIN_TYPES[type];
  if (!t) throw new Error(`quoin-types: no quoin type '${type}'`);
  return t.block(ctx);
}

/**
 * Expand strategy 1: <text> via opentype.js. Loads the bundled .ttf for
 * the element's font-family, generates a glyph-outline path, bakes an
 * arbitrary matrix into the path data (textGlyphPathD, below — SE8d:
 * extracted so the Fusion carve-bake path (editor-io.js's SA-ROUNDTRIP-2
 * fix) can reuse the SAME font-loading/glyph-generation logic instead of
 * a second, drifting copy), then hands off to the shared
 * commitExpandedPath helper (fill, stroke, layer, snapshot, select,
 * pushState).
 *
 * Returns true if it handled the element (success or expected skip),
 * false if the orchestrator should fall through to the next strategy.
 *
 * Skip reasons that return false:
 *   - The element isn't a <text>.
 *   - The font-family isn't in FONT_MAP (orchestrator can try Step 3
 *     trace, which will at least rasterize the text via canvg).
 *   - opentype.js threw (network failure, font parse error). Logged.
 */
import { FONT_MAP } from './editor-fonts.js';
import { dbg } from './debug.js';
import { localAnchor, transformPoint } from './editor-coords.js';
import { commitExpandedPath } from './editor-expand-commit.js';

/**
 * T40 part 2: parsed-font cache, keyed by font FILE (not family — two
 * families never share a file in FONT_MAP, but keying on the file is the
 * literal cache key that matters). `textGlyphPathD` used to re-fetch and
 * re-parse the WHOLE font on every single call, fine for its two ORIGINAL
 * callers (a discrete, user-triggered Expand or a one-shot carve export)
 * but not for the outline-preview's own OUTLINE_KINDS.text, which reruns
 * on every commit (editor-outline-preview.js's own header) — an unedited
 * word on an Outline layer would otherwise refetch/reparse its font on
 * every unrelated edit elsewhere on the board. Caches the PROMISE, not
 * just the resolved font, so two calls racing on the same uncached font
 * (e.g. two text elements, same family, both on a layer whose preview is
 * rebuilding) share one fetch instead of firing two.
 */
const _fontCache = new Map();
function _loadFont(fontFile) {
  let entry = _fontCache.get(fontFile);
  if (entry) return entry;
  entry = (async () => {
    const opentypeMod = await import('https://esm.sh/opentype.js');
    const opentype = opentypeMod.default || opentypeMod;
    const fontUrl = new URL(`../fonts/${fontFile}`, import.meta.url).href;
    const fontResp = await fetch(fontUrl);
    if (!fontResp.ok) throw new Error(`Font fetch failed: ${fontResp.status} ${fontUrl}`);
    const fontBuffer = await fontResp.arrayBuffer();
    return opentype.parse(fontBuffer);
  })();
  entry.catch(() => _fontCache.delete(fontFile)); // don't cache a rejection -- a transient network failure shouldn't poison every later call
  _fontCache.set(fontFile, entry);
  return entry;
}

/**
 * Load the bundled font for `el`'s font-family, generate its glyph
 * outline AT THE ELEMENT'S OWN ANCHOR, and bake matrix `m` into every
 * coordinate. The anchor is the element's own x/y attributes (localAnchor)
 * moved by its text-anchor (start / middle / end: 0, a half, the whole of
 * the run's advance width) -- where an SVG renderer, hence the editor
 * canvas and the carve mask, draws it. `m` is the matrix from the text's
 * LOCAL frame onward: expandText passes el.matrix() (in place), the carve
 * bake (editor-io.js _carveText) carveMatrix x el.matrix() (the back
 * features' mirrored one too), localGlyphPathD the identity (LOCAL-frame
 * `d` for OUTLINE_KINDS.text, whose preview copies the element's own
 * transform). Every glyph point p goes to m x (p + anchor) -- the SVG
 * order (the transform applies to the positioned glyphs). Before
 * 2026-12-28 each caller added the anchor itself, or not: the carve bake
 * never did (a mirrored back text's sketch landed at the board's corner,
 * measured live), Expand added it OUTSIDE el.matrix() (a rotated text
 * jumped ~2 in on Expand), and none read text-anchor (a middle-anchored
 * text's outline sat half its width aside).
 *
 * Returns the baked path `d` string, or null on any failure (no font
 * mapping for the family, font fetch/parse error) — callers decide the
 * fallback; this never throws.
 */
export async function textGlyphPathD(el, m) {
    const rawFamily = el.attr('font-family') || "Arial";
    const fontFamily = rawFamily.replace(/['"]/g, '').trim();
    const fontSize = parseFloat(el.attr('font-size') || '3.0');

    const contentNodes = el.node.childNodes;
    let rawContent = "";
    contentNodes.forEach(node => {
        if (node.nodeType === 3) rawContent += node.nodeValue;
        else if (node.nodeName === 'tspan') rawContent += node.textContent;
    });
    if (!rawContent) rawContent = el.text() || "";

    const fontFile = FONT_MAP[fontFamily];
    if (!fontFile) {
        console.warn(`[EXPAND] No mapping for "${fontFamily}"`);
        return null;
    }

    try {
        dbg('EXPAND', `Starting: "${fontFamily}"`);
        const font = await _loadFont(fontFile);
        if (!font) return null;

        // Baseline mode depends on which convention the <text> was
        // placed under:
        //   - new (alphabetic): el.attr('y') is already the baseline →
        //     opentype generates path with baseline at y=0, translation
        //     by ay lands the baseline at the same world y as the live
        //     render and the stamp.
        //   - legacy (hanging): el.attr('y') is the visual top, so
        //     opentype keeps the historical +ascender shift.
        const ascentUnits = font.tables.hhea?.ascender || font.ascender || font.tables.os2?.sTypoAscender || 0;
        const scaleFactor = (1 / font.unitsPerEm) * fontSize;
        const ascender = ascentUnits * scaleFactor;
        const isLegacyHanging = el.attr('dominant-baseline') === 'hanging';
        const baselineYOffset = isLegacyHanging ? ascender : 0;

        // PUA Mapping for symbol fonts: ASCII chars map to the Private
        // Use Area block where the symbol glyphs actually live in the
        // bundled Symbol/Wingdings/Webdings TTFs.
        let processedContent = rawContent;
        const isSymbolic = ["Symbol", "Wingdings", "Webdings"].includes(fontFamily);
        if (isSymbolic) {
            processedContent = Array.from(rawContent).map(c => {
                const code = c.charCodeAt(0);
                return (code > 31 && code < 127) ? String.fromCharCode(0xF000 + code) : c;
            }).join('');
        }

        const pathObj = font.getPath(processedContent, 0, baselineYOffset, fontSize);
        const rawD = pathObj.toPathData(2);
        const { x: ax, y: ay } = glyphAnchor(el, font.getAdvanceWidth(processedContent, fontSize));

        // Bake matrix `m` into every coord in the path. SVG.js's
        // .transform() API has historically failed to bake transforms
        // reliably for path elements, so walk the segments manually and
        // apply the matrix to each coord pair.
        const pArray = new SVG.PathArray(rawD);
        pArray.forEach(seg => {
            for (let i = 1; i < seg.length; i += 2) {
                if (typeof seg[i] === 'number' && typeof seg[i + 1] === 'number') {
                    // Manual affine (transformPoint), not SVG.Point.transform —
                    // the latter is unreliable/absent in some host builds and
                    // silently dropped the scale → micro text (EX1).
                    const pt = transformPoint(m, { x: seg[i] + ax, y: seg[i + 1] + ay });
                    seg[i] = pt.x;
                    seg[i + 1] = pt.y;
                }
            }
        });
        return pArray.toString();
    } catch (e) {
        console.error("[EXPAND] Opentype logic failed:", e);
        return null;
    }
}

/**
 * T40 part 2: glyph outline in the element's own LOCAL frame — translated
 * by its anchor (x,y attrs) only, NOT its full `el.matrix()` — matching
 * the contract every other OUTLINE_KINDS entry already follows
 * (editor-outline-preview.js's own refreshOutlinePreview copies the
 * source element's `transform` attribute onto the preview shapes itself;
 * an entry that also baked the matrix in would double-apply it). Same
 * null-on-failure contract as textGlyphPathD.
 */
export async function localGlyphPathD(el) {
    return textGlyphPathD(el, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }); // the anchor (x/y + text-anchor) is textGlyphPathD's own
}

/** TEXT_ANCHOR_SHARE: how much of the run's advance width an SVG text-anchor puts LEFT of x (absent / unknown = start). */
export const TEXT_ANCHOR_SHARE = Object.freeze({ start: 0, middle: 0.5, end: 1 });
/** Where a <text>'s glyph run starts in its LOCAL frame: its x/y attributes (localAnchor), x moved left by its text-anchor's
 *  share of `advance` (the run's advance width, font units already scaled to the font size). Pure. */
export function glyphAnchor(el, advance) {
    const { x, y } = localAnchor(el);
    return { x: x - textAnchorShare(el) * (Number(advance) || 0), y };
}
/** A <text>'s TEXT_ANCHOR_SHARE (its text-anchor attribute; absent / unknown = start, 0). */
export function textAnchorShare(el) {
    return TEXT_ANCHOR_SHARE[String((el && el.attr('text-anchor')) || 'start').trim()] ?? 0;
}

export async function expandText(editor, el, { commit = true } = {}) {
    if (el.type !== 'text') return false;

    // the glyphs at the element's own anchor (textGlyphPathD: x/y + text-anchor, inside el.matrix() as SVG draws them)
    const bakedD = await textGlyphPathD(el, el.matrix());
    if (!bakedD) return false;

    const expanded = commitExpandedPath(editor, el, bakedD, {
        commit,
        isText: true,
    });
    if (!expanded) return false;
    return true;
}

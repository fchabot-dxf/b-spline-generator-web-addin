// packages/core/plot/svg/index.js — TASK 1192: pure plottable SVG writer for Pen Plotter ("plot file").
// Takes pre-optimized polylines grouped by pen (in mm, Y down, document coordinates) and emits a standalone,
// Inkscape/Illustrator-valid SVG with one <g> per pen containing only <polyline points="..."/> elements.
// Pure and app-agnostic: zero DOM, zero app state, no machine settings (pen offsets/heights/speeds live on the machine).

export const NO_PEN_NAME = "No pen";
export const NO_PEN_COLOR = "#000000";

// Format marker written on the root <svg> (TASK 1203): the plot SVG is an exchange file read by other apps.
// Bump it ONLY if one of the format rules changes: mm units / Y down; one <g> per pen in plot order carrying
// data-pen-name, stroke, stroke-width (pen width, mm), fill="none"; <polyline> geometry only (no transforms, paths,
// arcs or nested groups), already expanded exactly as the per-pen G-code draws it.
export const PLOT_SVG_FORMAT = "sketch-studio-plot/1";

function fmt(n) {
    const v = Math.abs(n) < 0.0005 ? 0 : n;
    return v.toFixed(3).replace(/\.?0+$/, "");
}

function escXml(s) {
    return String(s)
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
}

function penSlug(name, used) {
    let base = String(name || "pen").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!base || !/^[a-z_]/.test(base)) base = `pen-${base || "layer"}`;
    let id = base;
    let n = 2;
    while (used.has(id)) id = `${base}-${n++}`;
    used.add(id);
    return id;
}

/**
 * Build a standalone plottable SVG string from pen-grouped polylines.
 *   width, height  document size in mm (1 user unit = 1 mm, Y down)
 *   groups         [{ id?, name, color, width?, polylines: [[[x, y], ...], ...] }] in pen order
 *                  width = that pen's own stroke width in mm (TASK 1203); falls back to strokeWidth
 *   strokeWidth    stroke-width (mm) for a group with no width (default 0.5 mm)
 */
export function renderPlotSvg({ width, height, groups, strokeWidth = 0.5 }) {
    const w = fmt(width);
    const h = fmt(height);
    const usedIds = new Set();
    const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!-- units: mm, Y down, document coordinates -->',
        `<svg xmlns="http://www.w3.org/2000/svg" data-format="${PLOT_SVG_FORMAT}" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
    ];

    for (const g of groups || []) {
        const polys = (g.polylines || []).filter(p => p && p.length >= 2);
        if (polys.length === 0) continue;
        const name = g.name || NO_PEN_NAME;
        const color = g.color || NO_PEN_COLOR;
        const id = penSlug(g.id || name, usedIds);
        lines.push(`  <g id="${escXml(id)}" data-pen-name="${escXml(name)}" stroke="${escXml(color)}" stroke-width="${fmt(g.width ?? strokeWidth)}" fill="none">`);
        for (const poly of polys) {
            const pts = poly.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(" ");
            lines.push(`    <polyline points="${pts}"/>`);
        }
        lines.push("  </g>");
    }

    lines.push("</svg>");
    return lines.join("\n");
}

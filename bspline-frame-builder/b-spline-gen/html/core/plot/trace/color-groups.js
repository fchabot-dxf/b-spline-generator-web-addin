// packages/core/trace/color-groups.js — Pure colour-group model, drag-merge rules,
// SVG recolouring (without re-quantization), and re-trace merge reconciliation (no DOM).
//
// Declared data shapes:
//   PaletteEntry: { hex: '#rrggbb', share: number (0..100), area: number, pathCount: number }
//   ColorMerge:   { target: '#rrggbb', members: ['#rrggbb', ...] }  (persisted in doc.hosts.trace.colorMerges)
//   ColorGroup:   { id: '#rrggbb', target: '#rrggbb', members: ['#rrggbb', ...], share, area, pathCount, memberCount, merged }

export const COLORS_MIN = 2;
export const COLORS_MAX = 64;
export const COLORS_DEFAULT = 16;

// Euclidean RGB distance (0..441.67) used to re-match remembered merge members after a re-trace.
// 24 (~9.4% of one channel) absorbs minor k-means centroid drift across blur/simplify/re-trace
// while keeping genuinely distinct shades cleanly separate.
export const MERGE_MATCH_TOLERANCE = 24;

export function clampColors(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return COLORS_DEFAULT;
  return Math.max(COLORS_MIN, Math.min(COLORS_MAX, Math.round(n)));
}

export function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return '#' + c(r) + c(g) + c(b);
}

export function hexToRgb(hex) {
  if (typeof hex !== 'string') return null;
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function normalizeHex(color) {
  if (typeof color !== 'string') return null;
  const s = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
  if (rgb) return rgbToHex(+rgb[1], +rgb[2], +rgb[3]);
  return null;
}

export function rgbDistance(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return Infinity;
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

/** Validate and normalize a persisted list of merges ({ target, members }). */
export function normalizeMerges(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const claimed = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const target = normalizeHex(item.target);
    if (!target || claimed.has(target)) continue;
    const members = [];
    const seen = new Set();
    const rawMembers = Array.isArray(item.members) ? item.members : [];
    for (const m of [target, ...rawMembers]) {
      const h = normalizeHex(m);
      if (h && !seen.has(h) && !claimed.has(h)) {
        seen.add(h);
        members.push(h);
      }
    }
    if (members.length >= 2) {
      for (const h of members) claimed.add(h);
      out.push({ target, members });
    }
  }
  return out;
}

/**
 * Merge one or more source groups (by their target hexes) into a destination group.
 * Keeps the DESTINATION's colour (Addendum 4); dropping onto a merged group keeps that group's colour.
 */
export function mergeManyInto(merges, sourceTargets, destTarget) {
  const dest = normalizeHex(destTarget);
  if (!dest) return normalizeMerges(merges);
  const sources = [...new Set((Array.isArray(sourceTargets) ? sourceTargets : [sourceTargets]).map(normalizeHex).filter((h) => h && h !== dest))];
  if (!sources.length) return normalizeMerges(merges);

  const cur = normalizeMerges(merges);
  const involved = new Set([dest, ...sources]);
  const kept = [];
  const combined = new Set([dest]);

  for (const m of cur) {
    const touches = involved.has(m.target) || m.members.some((h) => involved.has(h));
    if (touches) {
      for (const h of m.members) combined.add(h);
    } else {
      kept.push(m);
    }
  }
  for (const s of sources) combined.add(s);

  const members = [dest, ...[...combined].filter((h) => h !== dest)];
  if (members.length >= 2) kept.push({ target: dest, members });
  return kept;
}

/** Merge a single source colour/group into a destination colour/group, keeping destination's colour. */
export function mergeGroups(merges, sourceTarget, destTarget) {
  return mergeManyInto(merges, [sourceTarget], destTarget);
}

/** Separate a merged group back into its individual member colours. */
export function separateGroup(merges, targetHex) {
  const target = normalizeHex(targetHex);
  if (!target) return normalizeMerges(merges);
  return normalizeMerges(merges).filter((m) => m.target !== target && !m.members.includes(target));
}

/**
 * Re-apply remembered merges to a fresh trace's palette.
 * Each saved member is matched to its closest unclaimed palette colour within `tolerance` (Euclidean RGB).
 * A merge whose colours no longer produce at least 2 distinct palette matches is dropped quietly.
 */
export function reconcileMerges(palette, savedMerges, tolerance = MERGE_MATCH_TOLERANCE) {
  if (!Array.isArray(palette) || !palette.length) return [];
  const palHexes = palette.map((p) => normalizeHex(p.hex)).filter(Boolean);
  const claimed = new Set();
  const reconciled = [];

  for (const saved of normalizeMerges(savedMerges)) {
    // Build all candidate (savedMember -> palHex) pairs within tolerance and greedily match closest first
    // so two close saved members match two distinct palette colours rather than fighting over one.
    const candidates = [];
    for (const sm of saved.members) {
      for (const ph of palHexes) {
        if (claimed.has(ph)) continue;
        const d = rgbDistance(sm, ph);
        if (d <= tolerance) candidates.push({ sm, ph, d });
      }
    }
    candidates.sort((a, b) => a.d - b.d);

    const matchedBySaved = new Map();
    const usedPal = new Set();
    for (const c of candidates) {
      if (matchedBySaved.has(c.sm) || usedPal.has(c.ph)) continue;
      matchedBySaved.set(c.sm, c.ph);
      usedPal.add(c.ph);
    }

    if (usedPal.size < 2) continue; // colours disappeared -> drop quietly

    // Target is the palette colour matched by saved.target, or else the matched member closest to saved.target.
    let target = matchedBySaved.get(saved.target) || null;
    if (!target) {
      let bestDist = Infinity;
      for (const ph of usedPal) {
        const d = rgbDistance(saved.target, ph);
        if (d < bestDist) { bestDist = d; target = ph; }
      }
    }

    const members = [target, ...[...usedPal].filter((h) => h !== target)];
    for (const ph of members) claimed.add(ph);
    reconciled.push({ target, members });
  }

  return reconciled;
}

/** Build the ordered display list of colour groups from the traced palette and active merges. */
export function buildColorGroups(palette, merges) {
  if (!Array.isArray(palette) || !palette.length) return [];
  const byHex = new Map();
  for (const p of palette) {
    const hex = normalizeHex(p.hex);
    if (!hex) continue;
    byHex.set(hex, { hex, share: Number(p.share) || 0, area: Number(p.area) || 0, pathCount: Number(p.pathCount) || 0 });
  }

  const used = new Set();
  const groups = [];

  for (const m of normalizeMerges(merges)) {
    const present = m.members.filter((h) => byHex.has(h) && !used.has(h));
    if (present.length < 2) continue;
    const target = present.includes(m.target) ? m.target : present[0];
    let share = 0, area = 0, pathCount = 0;
    for (const h of present) {
      used.add(h);
      const entry = byHex.get(h);
      share += entry.share;
      area += entry.area;
      pathCount += entry.pathCount;
    }
    const members = [target, ...present.filter((h) => h !== target)];
    groups.push({ id: target, target, members, share, area, pathCount, memberCount: members.length, merged: true });
  }

  for (const [hex, entry] of byHex) {
    if (used.has(hex)) continue;
    groups.push({ id: hex, target: hex, members: [hex], share: entry.share, area: entry.area, pathCount: entry.pathCount, memberCount: 1, merged: false });
  }

  groups.sort((a, b) => (b.share - a.share) || a.target.localeCompare(b.target));
  return groups;
}

/** Build Map<fromHex, toHex> for every colour that needs recolouring. */
export function buildColorMap(merges) {
  const map = new Map();
  for (const m of normalizeMerges(merges)) {
    for (const h of m.members) {
      if (h !== m.target) map.set(h, m.target);
    }
  }
  return map;
}

/**
 * Recolour merged paths in a traced SVG string without re-quantizing.
 * Returns `svgString` unchanged when no merges apply.
 */
export function recolorSvg(svgString, merges) {
  if (!svgString) return svgString;
  const colorMap = buildColorMap(merges);
  if (colorMap.size === 0) return svgString;

  const rgbStrings = new Map();
  for (const [fromHex, toHex] of colorMap) {
    const rgb = hexToRgb(toHex);
    if (rgb) rgbStrings.set(fromHex, `rgb(${rgb.r},${rgb.g},${rgb.b})`);
  }

  return svgString.replace(/\b(fill|stroke)="([^"]+)"/gi, (match, attr, val) => {
    const hex = normalizeHex(val);
    if (!hex || !rgbStrings.has(hex)) return match;
    return `${attr}="${rgbStrings.get(hex)}"`;
  });
}

/** Extract sorted unique #rrggbb colours from <path fill="..."> attributes in an SVG string. */
export function collectSvgColors(svgString) {
  if (!svgString) return [];
  const colors = new Set();
  const pathRe = /<path\b[^>]*>/gi;
  let m;
  while ((m = pathRe.exec(svgString)) !== null) {
    const fillM = /\bfill="([^"]+)"/i.exec(m[0]);
    if (!fillM) continue;
    const hex = normalizeHex(fillM[1]);
    if (hex) colors.add(hex);
  }
  return [...colors].sort();
}

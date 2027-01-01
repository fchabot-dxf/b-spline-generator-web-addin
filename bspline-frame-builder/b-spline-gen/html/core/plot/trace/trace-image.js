// packages/core/trace/trace-image.js — Pure bitmap-to-SVG tracing pipeline (no DOM, runs in Node and Workers).
// Uses the vendored imagetracerjs@1.2.6 library and operates on plain { data, width, height } RGBA pixel objects.

import ImageTracer from './vendor/imagetracer.js';
import { COLORS_DEFAULT, clampColors } from './color-groups.js';

export const DEFAULT_TRACE_PARAMS = Object.freeze({
  threshold: 128,
  blur: 0,
  colorMode: 'bw',
  colors: COLORS_DEFAULT,
  simplify: 0,
  smooth: 0,
  outlineOnly: true,
});

export function buildOptions(params) {
  const { threshold, blur, colorMode, simplify = 0, smooth = 0, colors } = params;
  const ltres = 1 + (smooth * smooth * 0.5);
  const qtres = 1 + (smooth * smooth * 0.5);
  const pathomit = 8 + (simplify * simplify * 50);

  if (colorMode === 'bw') {
    return {
      numberofcolors: 2,
      mincolorratio:  0,
      colorquantcycles: 1,
      blurradius:     blur,
      blurdelta:      20,
      ltres:          ltres,
      qtres:          qtres,
      pathomit:       pathomit,
      rightangleenhance: true,
      colorsampling: 0,
      palette: [
        { r: 0,   g: 0,   b: 0,   a: 255 },
        { r: 255, g: 255, b: 255, a: 0   },
      ],
    };
  }

  return {
    numberofcolors: clampColors(colors),
    mincolorratio:  0.02,
    colorquantcycles: 3,
    blurradius:     blur,
    blurdelta:      20,
    ltres:          ltres,
    qtres:          qtres,
    pathomit:       pathomit,
    rightangleenhance: true,
    colorsampling: 2,
  };
}

// Exact signed area of a closed ImageTracer path (L and Q segments) via Green's theorem.
export function tracedPathArea(path) {
  const segs = path && path.segments;
  if (!segs || !segs.length) return 0;
  let sum = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.type === 'Q' && s.x3 !== undefined) {
      sum += (2 / 3) * (s.x1 * s.y2 - s.x2 * s.y1 + s.x2 * s.y3 - s.x3 * s.y2) + (1 / 3) * (s.x1 * s.y3 - s.x3 * s.y1);
    } else {
      sum += s.x1 * s.y2 - s.x2 * s.y1;
    }
  }
  return Math.abs(sum) * 0.5;
}

export function rgbObjToHex(c) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return '#' + h(c.r) + h(c.g) + h(c.b);
}

// Extract colours and percentage shares directly from ImageTracer's tracedata (palette + layers).
export function extractPaletteFromTracedata(tracedata) {
  if (!tracedata || !Array.isArray(tracedata.palette) || !Array.isArray(tracedata.layers)) return [];
  const byHex = new Map();
  let totalArea = 0;

  for (let lnum = 0; lnum < tracedata.layers.length; lnum++) {
    const col = tracedata.palette[lnum];
    if (!col || col.a === 0) continue;
    const layer = tracedata.layers[lnum];
    if (!layer || !layer.length) continue;

    let layerArea = 0;
    let pathCount = 0;
    for (let pcnt = 0; pcnt < layer.length; pcnt++) {
      const p = layer[pcnt];
      if (!p || p.isholepath) continue;
      pathCount++;
      let area = tracedPathArea(p);
      if (Array.isArray(p.holechildren)) {
        for (let h = 0; h < p.holechildren.length; h++) {
          area -= tracedPathArea(layer[p.holechildren[h]]);
        }
      }
      if (area > 0) layerArea += area;
    }
    if (pathCount === 0) continue;

    const hex = rgbObjToHex(col);
    totalArea += layerArea;
    const prev = byHex.get(hex);
    if (prev) {
      prev.area += layerArea;
      prev.pathCount += pathCount;
    } else {
      byHex.set(hex, { hex, area: layerArea, pathCount, share: 0 });
    }
  }

  const entries = [...byHex.values()];
  for (const e of entries) {
    e.share = totalArea > 0 ? (e.area / totalArea) * 100 : (entries.length ? 100 / entries.length : 0);
  }
  entries.sort((a, b) => (b.share - a.share) || a.hex.localeCompare(b.hex));
  return entries;
}

export function applyThreshold(imgData, threshold) {
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
    const v   = lum < threshold ? 0 : 255;
    data[i]   = v;
    data[i+1] = v;
    data[i+2] = v;
    data[i+3] = 255;
  }
}

export function applyOutlineOnly(imgData) {
  const w = imgData.width;
  const h = imgData.height;
  if (w <= 0 || h <= 0) return;
  const data = imgData.data;
  const size = w * h;
  const lastRow = size - w;
  const stack = new Int32Array(size);
  let sp = 0;

  const pushIfWhite = (p) => {
    const idx = p * 4;
    if (data[idx] === 255) {
      data[idx] = 128;
      stack[sp++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    pushIfWhite(x);
    pushIfWhite(lastRow + x);
  }
  for (let y = 1; y < h - 1; y++) {
    pushIfWhite(y * w);
    pushIfWhite(y * w + w - 1);
  }

  while (sp > 0) {
    const p = stack[--sp];
    const x = p % w;
    if (x + 1 < w) {
      const np = p + 1;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
    if (x > 0) {
      const np = p - 1;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
    if (p < lastRow) {
      const np = p + w;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
    if (p >= w) {
      const np = p - w;
      if (data[np * 4] === 255) { data[np * 4] = 128; stack[sp++] = np; }
    }
  }

  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === 128) {
      data[i]   = 255;
      data[i+1] = 255;
      data[i+2] = 255;
    } else if (data[i] === 255) {
      data[i]   = 0;
      data[i+1] = 0;
      data[i+2] = 0;
    }
  }
}

// ImageTracer often omits the viewBox attribute, which prevents CSS scaling.
// Inject it based on the width/height attributes it outputs.
export function ensureSvgViewBox(svgStr) {
  if (!svgStr || svgStr.includes('viewBox')) return svgStr;
  return svgStr.replace(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/, (match, w, h) => {
    return match + ` viewBox="0 0 ${w} ${h}"`;
  });
}

export function traceImageData(imageData, params) {
  if (params.colorMode === 'bw') {
    applyThreshold(imageData, params.threshold);
    if (params.outlineOnly) {
      applyOutlineOnly(imageData);
    }
  }
  const options = buildOptions(params);
  let svgStr;
  let palette = [];
  if (params.colorMode === 'bw') {
    svgStr = ImageTracer.imagedataToSVG(imageData, options);
  } else {
    const checked = ImageTracer.checkoptions(options);
    const td = ImageTracer.imagedataToTracedata(imageData, checked);
    svgStr = ImageTracer.getsvgstring(td, checked);
    palette = extractPaletteFromTracedata(td);
  }
  svgStr = ensureSvgViewBox(svgStr);
  return { svgStr, palette };
}

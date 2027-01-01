// The line tracer (core/plot/tracer.js loadLineTracer) in a test: its two vendored files read from disk, where the app fetches them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lineTracerSource, loadLineTracer } from '../../bspline-frame-builder/b-spline-gen/html/core/plot/tracer.js';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../bspline-frame-builder/b-spline-gen/html/core/plot/trace');
/** Point the loader at the disk, then load it. */
export async function useLineTracer() {
  lineTracerSource.read = async (file, as) => (as === 'text' ? readFileSync(path.join(DIR, file), 'utf8') : new Uint8Array(readFileSync(path.join(DIR, file))));
  await loadLineTracer();
}

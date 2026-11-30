// node make-fixture.cjs <capDir> <out.json>: tests/fixtures/stamp-supersample-boards.json from capture.js's cap-<board>.json
// files (see cdp.mjs's header for the whole sequence). The pinned mask hashes are the app's OWN layer._mask in the page.
const fs = require('fs'); const zlib = require('zlib');
const [dir, outFile] = process.argv.slice(2);
const boards = [
  ['hourglass', "Fred's 'Tapered Hourglass 7x9 2026-11-23' (cloud, read-only): its V-bit 90 deg stroke, 0.18 in fillet"],
  ['flat', 'a default board + a flat-endmill square turned 30 deg (editor polygon), raised 0.25'],
  ['ballfillet', 'a default board + a ball-nose ellipse 2.8 x 2.0 in, 0.35 deep, 0.12 in fillet'],
  ['text', "a default board + V-bit 90 deg text 'Fred' (Arial bold, 2.2 in)"],
];
const out = {};
for (const [k, what] of boards) {
  const [e] = JSON.parse(fs.readFileSync(`${dir}/cap-${k}.json`, 'utf8'));
  if (JSON.stringify(e.app) !== JSON.stringify(e.replay)) throw new Error(`${k}: the replay does not reproduce the app's mask`);
  const alpha = Buffer.from(e.alphaB64, 'base64');
  if (alpha.length !== e.bufferW * e.bufferH) throw new Error('size ' + k);
  out[k] = { what, layer: e.layer, nx: e.nx, nz: e.nz, s: e.s, bufferW: e.bufferW, bufferH: e.bufferH, widthIn: e.widthIn, heightIn: e.heightIn,
    blurIn: e.blurIn, tool: e.tool, mask: e.app, alphaGzB64: zlib.gzipSync(alpha, { level: 9 }).toString('base64') };
  console.log(k, 'alpha gz b64', out[k].alphaGzB64.length);
}
fs.writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');

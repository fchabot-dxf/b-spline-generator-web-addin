// ONE-OFF PROOF (kept as evidence; to re-run: copy this file to tests/_proof-filters-rework.test.js, then npx vitest run that file).
// Each approved Filter Lab proto, read from its branch (copies in .evidence/filters-rework/protos/: mars-v2 9d57ddde, dunes-v2
// 0d9ac341, faceted-v3 1f7ef95f, mycelium-v2 d6ad2bc7), gives the SAME raw values and heights as the app module it was
// graduated into, through the lab's own path (lab-core evaluate -> core/terrain.js generateHeightmap). Result: hash-proof.json.
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import * as lab from '../tools/filter-lab/lab-core.js';
import { PROTOS } from '../tools/filter-lab/protos/index.js';
import * as marsV2 from '../.evidence/filters-rework/protos/mars-v2.js';
import * as dunesV2 from '../.evidence/filters-rework/protos/dunes-v2.js';
import * as facetedV3 from '../.evidence/filters-rework/protos/faceted-v3.js';
import * as myceliumV2 from '../.evidence/filters-rework/protos/mycelium-v2.js';
import { PINS, hashOf } from './noise-rework-pins.cases.js';

PROTOS.push(marsV2, dunesV2, facetedV3, myceliumV2);
const PROTO_OF = { mars: 'proto:marsV2', dunes: 'proto:dunesV2', faceted: 'proto:facetedV3', mycelium: 'proto:myceliumV2' };
const rows = [];
describe('proto == app module (default board 4x6 at 40 samples/in, DEFAULT seed)', () => {
  for (const c of PINS) {
    it(`${c.mode} ${c.name}`, () => {
      const st = { ...lab.DEFAULT_STATE, mode: c.mode, view: c.view, symmetry: c.symmetry || 'none', tweaks: c.tweaks };
      // the proto's 0 / 1 "... Follow Symmetry" slider is the app's symmetry-free checkbox, inverted (free = not following)
      const pt = { ...c.tweaks };
      if ('cracksFree' in pt) { pt.cracksFollowSymmetry = pt.cracksFree ? 0 : 1; delete pt.cracksFree; }
      if ('crestSharp' in pt) { pt.crestSharpness = pt.crestSharp; delete pt.crestSharp; } // (the proto's key; renamed in the app)
      if ('webFree' in pt) { pt.webFollowsSymmetry = pt.webFree ? 0 : 1; delete pt.webFree; }
      const app = lab.evaluate(st), proto = lab.evaluate({ ...st, mode: PROTO_OF[c.mode], tweaks: pt });
      expect(proto.info.source).toBe('proto');
      let d = 0; for (let k = 0; k < app.raw.length; k++) d = Math.max(d, Math.abs(app.raw[k] - proto.raw[k]));
      const ha = hashOf(app.heights), hp = hashOf(proto.heights);
      rows.push({ mode: c.mode, case: c.name, view: c.view, symmetry: c.symmetry || 'none', tweaks: c.tweaks, grid: `${app.nx}x${app.nz}`, protoHash: hp, appHash: ha, rawMaxAbsDiff: d });
      expect(d).toBe(0);
      expect(ha).toBe(hp);
    });
  }
  it('writes the table', () => { writeFileSync('.evidence/filters-rework/hash-proof.json', JSON.stringify(rows, null, 1)); expect(rows.length).toBe(PINS.length); });
});

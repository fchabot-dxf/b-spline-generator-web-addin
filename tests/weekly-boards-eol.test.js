// @vitest-environment node
/**
 * Weekly boards' tool scripts (tools/weekly-boards/*.mjs) load in vitest on EVERY checkout. MEASURED 2026-12-30 on the
 * batch-1229c merge: with core.autocrlf=true and no .gitattributes rule for *.mjs, the scripts were checked out CRLF, and a
 * CRLF "#!/usr/bin/env node" line is not stripped by vitest's transform -- "SyntaxError: Invalid or unexpected token" with 0
 * tests (generate.mjs, save.mjs, finalize.mjs; every test that imports them). The rule pins every *.mjs (and the rules file)
 * to LF in the working tree, whatever the machine's autocrlf.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FILES = ['tools/weekly-boards/generate.mjs', 'tools/weekly-boards/save.mjs', 'tools/weekly-boards/finalize.mjs',
  'tools/weekly-boards/harness.mjs', 'tools/weekly-boards/sheet.mjs', 'tools/weekly-boards/rules.json'];

describe('weekly boards: the tool scripts check out LF on every machine', () => {
  it('git resolves eol=lf for every weekly tool file', () => {
    const out = execFileSync('git', ['check-attr', 'eol', '--', ...FILES], { encoding: 'utf8' });
    for (const f of FILES) expect(out).toContain(`${f}: eol: lf`);
  });
  it('every script\'s first line ends without a CR (a CRLF shebang is not stripped by vitest)', () => {
    for (const f of FILES.filter((x) => x.endsWith('.mjs'))) {
      const head = readFileSync(f, 'utf8').split('\n')[0];
      expect(head.endsWith('\r'), f).toBe(false);
    }
  });
});

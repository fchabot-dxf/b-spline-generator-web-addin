/**
 * The matrix's CPU-lock eta is declared per group (groups/index.mjs MATRIX_GROUP_ETA_MIN), from measured runs: wall took
 * 10-13 min alone yet declared 5, so it overlapped a main-lane job (~/.shared-cpu/short-overrun.log).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { matrixLockEtaMin, MATRIX_GROUP_ETA_MIN } from '../tools/brick-matrix/groups/index.mjs';

describe('matrix CPU-lock eta', () => {
  it('a single wall / layout run declares an eta over 5 (the main lane), a never-overrunning group keeps 5', () => {
    expect(matrixLockEtaMin('wall', false)).toBeGreaterThan(5);
    expect(matrixLockEtaMin('layout', false)).toBeGreaterThan(5);
    expect(matrixLockEtaMin('password', false)).toBe(5);
  });
  it('a full or --parallel run declares at least the measured 40 min, whatever group is named', () => {
    expect(matrixLockEtaMin(undefined, false)).toBeGreaterThanOrEqual(40);
    expect(matrixLockEtaMin('wall', true)).toBeGreaterThanOrEqual(40);
  });
  it('run.mjs takes the lock through the helper, not a fixed number', () => {
    const src = readFileSync('tools/brick-matrix/run.mjs', 'utf8');
    expect(src).toMatch(/takeCpuLock\([^\n]*matrixLockEtaMin\(arg\('group'\), flag\('parallel'\)\)/);
    expect(Object.keys(MATRIX_GROUP_ETA_MIN).length).toBeGreaterThan(0);
  });
});

/**
 * Two matrix runs started in the same second both took port 9701 and drove one Chrome (the Ally, 2027-01-01): a run now claims
 * its port with a file only one process can create (tools/brick-matrix/ports.mjs claimPort), then checks that it is free.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { claimPort, releasePort, PORT_CLAIM_MS } from '../tools/brick-matrix/ports.mjs';

let dir;
const live = () => true;
beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'port-claim-test-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('claimPort', () => {
  it('one port goes to one run; another port is free; the owner may ask again', () => {
    expect(claimPort(9701, { dir, pid: 11, isAlive: live })).toBe(true);
    expect(claimPort(9701, { dir, pid: 22, isAlive: live })).toBe(false);
    expect(claimPort(9711, { dir, pid: 22, isAlive: live })).toBe(true);
    expect(claimPort(9701, { dir, pid: 11, isAlive: live })).toBe(true);
  });
  it('only its owner gives a claim back', () => {
    claimPort(9701, { dir, pid: 11, isAlive: live });
    releasePort(9701, { dir, pid: 22 });
    expect(claimPort(9701, { dir, pid: 22, isAlive: live })).toBe(false);
    releasePort(9701, { dir, pid: 11 });
    expect(claimPort(9701, { dir, pid: 22, isAlive: live })).toBe(true);
  });
  it('a dead run\'s claim, and one past its time, are taken over', () => {
    const now = Date.now();
    claimPort(9701, { dir, pid: 11, now });
    expect(claimPort(9701, { dir, pid: 22, now, isAlive: () => false })).toBe(true);
    expect(claimPort(9701, { dir, pid: 33, now: now + PORT_CLAIM_MS + 1, isAlive: live })).toBe(true);
  });
  it('a claim another run is still writing (no content yet) counts as taken', () => {
    writeFileSync(path.join(dir, '9701.json'), '');
    expect(claimPort(9701, { dir, pid: 22, isAlive: live })).toBe(false);
  });
});

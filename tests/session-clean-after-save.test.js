/**
 * After a Save the stored last session must read clean (it used to keep dirty:true because the save wrote the session
 * BEFORE markClean). Real state/dirty functions, real localStorage.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { saveLastSession } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { markDirty, markClean, isDirty } from '../bspline-frame-builder/b-spline-gen/html/core/dirty.js';

const stored = () => JSON.parse(localStorage.getItem('splineGenLastSession'));

describe('stored session dirty flag follows a completed save', () => {
  beforeEach(() => { localStorage.clear(); markClean(); });

  it('save order (session written, then markClean) leaves the stored session clean; a new edit makes it dirty again', () => {
    markDirty();
    saveLastSession();                 // the save path's session write, while still dirty
    expect(stored().dirty).toBe(true);
    markClean();                       // the save finishing
    expect(stored().dirty).toBe(false);
    markDirty();
    saveLastSession();                 // the next edit's session write
    expect(stored().dirty).toBe(true);
  });

  it('a failed save (no markClean) stays dirty', () => {
    markDirty();
    saveLastSession();
    expect(isDirty()).toBe(true);
    expect(stored().dirty).toBe(true);
  });
});

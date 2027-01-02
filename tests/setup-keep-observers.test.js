/** tests/setup-keep-observers.js: an observer still hears its page after a garbage collection. FAIL-BEFORE: it heard nothing. */
import { it, expect } from 'vitest';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

it('a MutationObserver outlives a garbage collection, and stops at disconnect()', async () => {
  setFlagsFromString('--expose_gc');
  const gc = runInNewContext('gc'), turn = () => new Promise((r) => setTimeout(r, 5));
  const el = document.body.appendChild(document.createElement('div')), child = el.appendChild(document.createElement('p'));
  let heard = 0;
  const mo = new MutationObserver(() => { heard++; });
  mo.observe(el, { attributes: true, subtree: true });
  await turn(); gc(); await turn();
  el.style.display = 'flex';
  await turn();
  expect(heard).toBe(1);
  child.setAttribute('title', 'x');
  await turn();
  expect(heard).toBe(2);
  mo.disconnect();
  el.style.display = 'none';
  await turn();
  expect(heard).toBe(2);
});

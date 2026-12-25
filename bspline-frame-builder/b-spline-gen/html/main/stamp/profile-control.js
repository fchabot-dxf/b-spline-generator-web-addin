/**
 * Tool Profile + V-Bit Angle — the profile dropdown plus the conditional
 * V-Bit Angle input that only some profiles need.
 *
 * Which conditional inputs to show is data-driven: each profile module
 * declares its `uiParams` array, and this module reads it to flip the
 * vBitAngleContainer visibility. Adding a new profile that needs the
 * angle input is a one-line change in that profile's file.
 */
import { listProfiles, getProfile } from '../../core/stamp/profiles/index.js';

const ANGLE_CONTAINER_ID = 'vBitAngleContainer';

function syncConditionalInputs(profileId) {
  const profile = getProfile(profileId);
  const needsAngle = (profile.uiParams || []).includes('stampVBitAngle');
  const container = document.getElementById(ANGLE_CONTAINER_ID);
  if (container) container.style.display = needsAngle ? 'block' : 'none';
}

/** Item 9 (Fred 2026-12-25, "one control per value; segmented instead of native selects"): the profiles as ONE segmented
 *  row (their short `summary` words) in place of the dropdown, which stays in the page hidden -- still the bound control
 *  (a tap sets it and fires its own 'change', so every write and rebuild path is the one it always was). */
export const PROFILE_SEGMENTS_ID = 'stampProfileSegments';
function mountProfileSegments(sel) {
  if (document.getElementById(PROFILE_SEGMENTS_ID)) return;
  const box = sel.closest('.cad-nested-input') || sel;
  const group = document.createElement('div');
  group.id = PROFILE_SEGMENTS_ID;
  group.className = 'segmented-group stamp-profile-segments';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Tool profile');
  for (const p of listProfiles()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'editor-fillmode-btn';
    b.style.flex = '1';
    b.dataset.value = p.id;
    b.textContent = p.summary || p.label;
    b.title = p.label;
    b.addEventListener('click', () => {
      if (sel.value === p.id) return;
      sel.value = p.id;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    group.appendChild(b);
  }
  box.style.display = 'none';
  box.parentNode.insertBefore(group, box.nextSibling);
  syncSegments(sel.value);
}
function syncSegments(value) {
  const group = document.getElementById(PROFILE_SEGMENTS_ID);
  if (!group) return;
  for (const b of group.querySelectorAll('button[data-value]')) {
    const on = b.dataset.value === value;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  }
}

export function initProfileControl(ctx) {
  // Populate the profile dropdown from the registry so adding a new
  // profile shows up automatically. (Only does anything if the HTML
  // <select> is present and starts empty; we keep static <option>s as
  // a safety net so the panel still works without this module.)
  const sel = document.getElementById('stampProfile');
  if (sel) {
    // Only repopulate if we'd actually be changing anything — otherwise
    // we'd lose the user's selection when this re-runs.
    const registryIds = listProfiles().map((p) => p.id).join(',');
    const currentIds = Array.from(sel.options).map((o) => o.value).join(',');
    if (registryIds !== currentIds) {
      const previous = sel.value;
      sel.innerHTML = '';
      listProfiles().forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        sel.appendChild(opt);
      });
      // Restore previous selection if it still exists; else first option.
      sel.value = listProfiles().some((p) => p.id === previous) ? previous : listProfiles()[0]?.id || '';
    }

    // Show/hide the V-Bit Angle input based on the active profile.
    sel.addEventListener('change', () => { syncConditionalInputs(sel.value); syncSegments(sel.value); });
    mountProfileSegments(sel);
    syncConditionalInputs(sel.value);
  }

  // V-Bit Angle is just a number input — bindNumberSlider with sliderId=null
  // because there's no slider, only a number stepper.
  const syncAngle = ctx.bindNumberSlider('stampVBitAngle', null, 'angle');

  return ctx.registerModule({
    id: 'profile-control',
    syncFromLayer(layer) {
      if (!layer) return;
      if (sel && layer.profile) sel.value = layer.profile;
      syncConditionalInputs(layer.profile || (sel && sel.value) || '');
      if (sel) syncSegments(sel.value);
      syncAngle(layer);
    },
  });
}

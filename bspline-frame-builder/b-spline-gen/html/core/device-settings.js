/**
 * core/device-settings.js -- the Settings panel's per-DEVICE switches, DECLARED ONCE (Fred 2026-10-20: "the new row is
 * not the same style as the other right above"). Each entry is a checkbox row; ONE renderer paints them all, so they
 * look identical by construction; ONE reader / writer holds their storage. A device setting is a dedicated
 * localStorage value, never the project file (a saved board is not changed by any of them).
 *
 *   id            the checkbox's element id (kept from the hand-written rows: other code and tests look it up)
 *   key           the localStorage key ('1' / '0')
 *   defaultValue  what an unset device reads: a boolean, or a function (haptics: ON on a touch device)
 *   label         the bold row label
 *   title         (optional) the tooltip on the row -- the detail lives here, not in a paragraph under the row
 *
 * core/haptics.js and core/job-timeline-enabled.js keep their own exports (isHapticEnabled / setHapticEnabled,
 * isJobTimelineEnabled / setJobTimelineEnabled) as thin readers of this table.
 */

const _coarsePointer = () => {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch (_) {
    return false;
  }
};

export const DEVICE_SETTINGS = [
  // H13 HAPTICS: default ON on touch devices.
  { id: 'hapticEnabled', key: 'bspline.editor.hapticEnabled', defaultValue: _coarsePointer, label: 'Haptic feedback' },
  // Fred 2026-10-16: DEFAULT OFF. Off: the strip is hidden and the canvas keeps its full height; the saved timeline stays.
  { id: 'jobTimelineEnabled', key: 'bspline.jobTimeline.enabled', defaultValue: false, label: 'Job timeline' },
  // Fred 2026-10-20: "I never use centerlines." DEFAULT OFF. Send writes a lattice layer's [constrained] sketch only; ON also
  // sends the layer's leftover plain art (centrelines, hand-drawn / detached pieces) as its plain 'Source - Lx' sketch.
  {
    id: 'sendCentrelines', key: 'bspline.sendCentrelines', defaultValue: false, label: 'Send centrelines to Fusion',
    title: 'Off: a layer that has a constrained sketch sends only that sketch. On: also its plain centrelines and '
      + 'hand-drawn or detached pieces, as a second sketch. This device only; your project is not changed.',
  },
];

// One row = the checkbox and its label on ONE line, checkbox first (Fred 2026-10-20 approved changing the two existing rows
// too: the checkbox used to sit above a centred label). The declared `.cad-label-inline` class (styles/base.css) turns the
// label's default column into a row; the whole label is the touch target, at least 28 px high.
const ROW_CLASS = 'cad-label cad-label-inline';
const ROW_STYLE = 'display:flex; align-items:center; gap:8px; min-height:32px; cursor:pointer;';

const _byId = (id) => {
  const s = DEVICE_SETTINGS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown device setting '${id}'`);
  return s;
};

const _memory = {};   // the value of a setting whose storage is unavailable (private mode): still works this session

const _default = (s) => (typeof s.defaultValue === 'function' ? !!s.defaultValue() : !!s.defaultValue);

/** The setting's value on this device: the stored one, else the in-memory one, else its declared default. */
export function readDeviceSetting(id) {
  const s = _byId(id);
  try {
    const raw = localStorage.getItem(s.key);
    if (raw === '1') return true;
    if (raw === '0') return false;
    return _default(s);                       // readable storage, nothing saved: the declared default
  } catch (_) {
    return id in _memory ? _memory[id] : _default(s);   // storage unavailable: this session's value, else the default
  }
}

export function writeDeviceSetting(id, value) {
  const s = _byId(id);
  _memory[id] = !!value;
  try { localStorage.setItem(s.key, value ? '1' : '0'); } catch (_) { /* the in-memory value still works this session */ }
}

/**
 * Paint every declared row into `container`, in table order. The three rows share ONE markup (a `.cad-panel-section` holding a
 * flex-row `.cad-label` with the checkbox, then a `<span>`). `onChange[id]`, when given,
 * runs after the value is written (the Job timeline re-renders its strip at once).
 */
export function renderDeviceSettings(container, { onChange = {} } = {}) {
  const doc = container.ownerDocument;
  container.textContent = '';
  for (const s of DEVICE_SETTINGS) {
    const section = doc.createElement('div');
    section.className = 'cad-panel-section';
    const label = doc.createElement('label');
    label.className = ROW_CLASS;
    label.setAttribute('style', ROW_STYLE);
    if (s.title) label.title = s.title;
    const box = doc.createElement('input');
    box.type = 'checkbox';
    box.id = s.id;
    box.checked = readDeviceSetting(s.id);
    box.addEventListener('change', () => {
      writeDeviceSetting(s.id, box.checked);
      if (onChange[s.id]) onChange[s.id](box.checked);
    });
    const text = doc.createElement('span');
    text.textContent = s.label;
    label.append(box, text);
    section.append(label);
    container.append(section);
  }
}

/** Send's switch (main/export-flow.js): does a lattice layer also send its leftover plain art? Default OFF. */
export const isSendCentrelinesEnabled = () => readDeviceSetting('sendCentrelines');

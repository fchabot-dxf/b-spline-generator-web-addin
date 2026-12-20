/**
 * core/noto-emoji.js -- Fred (2026-12-20): every emoji the app shows drawn as Google's Noto emoji picture, so it looks the
 * same on Windows, Mac, iPhone/iPad and Android (each OS draws its own today). Pictures only, never the Noto Color Emoji
 * font (Safari's support for its colour format is incomplete).
 *
 * Declared config, where the pictures live: Fred's shared asset site (one copy every app loads, any origin allowed),
 * NOTO_EMOJI_BASE for the emoji, NOTO_EMOJI_FLAG_BASE for the flags. An empty base turns the swap off (the plain
 * characters stay, the page exactly as it was).
 *
 * No per-emoji table: the file name is COMPUTED the way github.com/googlefonts/noto-emoji names its svg/ files
 * ('emoji_u' + each codepoint as lowercase hex, at least 4 digits, joined by '_', the FE0F variation selector dropped):
 *   🧱 -> emoji_u1f9f1.svg   ⚙️ -> emoji_u2699.svg   #️⃣ -> emoji_u0023_20e3.svg   🧘‍♂️ -> emoji_u1f9d8_200d_2642.svg
 * (checked against the file list of noto-emoji tag v2026-09-24-unicode18_0, folder 2D/svg). A FLAG (two regional-indicator
 * letters) is the site's flags/<CC>.svg: 🇨🇦 -> CA.svg. A picture that fails to load (offline, a name the site does not
 * have) falls back to the plain character -- an emoji is never dropped.
 *
 * Labels keep their emoji characters as data. notoEmojify(root) swaps them, when drawing, for
 *   <img class="noto-emoji" src=... alt="🧱" data-emoji="🧱" draggable="false">   (sized in styles/base.css)
 * an emoji with words in the same text kept with them in one <span class="noto-emoji-run"> (a flex parent keeps the space),
 * called once over the page at boot (main/main.js) and by each builder that draws an emoji after boot. A reader that
 * needs a label's words (the ESP board adapters, the action log) reads them through emojiText(node), which puts the
 * character back where a picture stands -- the img's alt never shows in textContent.
 *
 * Swapped: an emoji PRESENTED as a picture -- a sequence with FE0F / a keycap / a ZWJ join / a flag, a character whose
 * default is emoji (Emoji_Presentation), or any pictograph at U+1F000 and above (🗑 🖼 👁 🖌 🏛 draw in colour on every
 * OS though their default is text). Left alone: text symbols whose default is text (⚠ ✂ ↔ ✓ ☑ ✒ ▪ ⤵ ...) unless written
 * with FE0F, Material Symbols ligatures, and the out-of-scope places: <option> text, title / aria attributes, canvas and
 * SVG text, <title>, form fields, anything sent to Fusion or the ESP board.
 */

/** THE config: the folder URL the emoji_u*.svg pictures are served from ('' = off: the plain characters stay). */
export const NOTO_EMOJI_BASE = 'https://fchabot-assets.pages.dev/noto-emoji/svg/';
/** The folder URL of the flags, <CC>.svg by region code ('' = flags stay characters). */
export const NOTO_EMOJI_FLAG_BASE = 'https://fchabot-assets.pages.dev/noto-emoji/flags/';

/** One emoji sequence: a flag pair, a keycap, or a pictograph with its optional FE0F / skin tone and ZWJ joins. */
const SEQ = String.raw`\p{Regional_Indicator}\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*`;
const SEQ_RE = () => new RegExp(SEQ, 'gu');
const ANY_RE = /\p{Extended_Pictographic}|\u20E3|\p{Regional_Indicator}/u;
const EMOJI_PRESENTATION = /^\p{Emoji_Presentation}/u;

/** Is this matched sequence drawn as a picture (an emoji), not a text symbol? (see the header) */
export function isEmojiPresented(seq) {
  if (!seq) return false;
  if (/[\uFE0F\u20E3\u200D]/u.test(seq) || /\p{Regional_Indicator}/u.test(seq)) return true;
  const cp = seq.codePointAt(0);
  return cp >= 0x1f000 || EMOJI_PRESENTATION.test(seq);
}

/** Every emoji (presented as a picture) in `text`, in order. */
export function findEmoji(text) {
  const out = [];
  for (const m of String(text || '').matchAll(SEQ_RE())) if (isEmojiPresented(m[0])) out.push(m[0]);
  return out;
}

/** The Noto file name of one emoji sequence: 'emoji_u' + lowercase hex codepoints (>= 4 digits) joined by '_', FE0F dropped. */
export function notoEmojiFile(seq) {
  const hex = [...String(seq)].map((c) => c.codePointAt(0)).filter((cp) => cp !== 0xfe0f).map((cp) => cp.toString(16).padStart(4, '0'));
  return `emoji_u${hex.join('_')}.svg`;
}

/** A flag's file name: its two regional-indicator letters as the region code (🇨🇦 -> 'CA.svg'), or null (not a flag). */
export function notoFlagFile(seq) {
  const cps = [...String(seq)].map((c) => c.codePointAt(0));
  if (cps.length !== 2 || !cps.every((cp) => cp >= 0x1f1e6 && cp <= 0x1f1ff)) return null;
  return `${cps.map((cp) => String.fromCharCode(65 + cp - 0x1f1e6)).join('')}.svg`;
}

const folder = (base) => (base.endsWith('/') ? base : `${base}/`);
/** The picture's URL for `seq` (a flag under `flagBase`, any other emoji under `base`; default: the config), or '' while
 *  that base is empty. */
export function notoEmojiSrc(seq, base = NOTO_EMOJI_BASE, flagBase = NOTO_EMOJI_FLAG_BASE) {
  const flag = notoFlagFile(seq);
  if (flag) return base && flagBase ? `${folder(flagBase)}${flag}` : '';
  return base ? `${folder(base)}${notoEmojiFile(seq)}` : '';
}

/** URLs that failed once: never tried again this session (their emoji stay characters). */
const _failed = new Set();

/** A picture that did not load becomes its plain character again (also catches copies made by innerHTML: the
 *  document-level listener below). */
function fallBack(img) {
  if (!img || !img.parentNode) return;
  _failed.add(img.getAttribute('src'));
  img.replaceWith(img.ownerDocument.createTextNode(img.dataset.emoji || img.alt || ''));
}
let _listening = false;
function listenForErrors(doc) {
  if (_listening || !doc || typeof doc.addEventListener !== 'function') return;
  _listening = true;
  // an img's error does not bubble: caught on the way down, for every img.noto-emoji (innerHTML copies carry no handler)
  doc.addEventListener('error', (e) => { const t = e.target; if (t && t.tagName === 'IMG' && t.classList.contains('noto-emoji')) fallBack(t); }, true);
}

/** One picture for `seq`. */
function emojiImg(doc, seq, src) {
  const img = doc.createElement('img');
  img.className = 'noto-emoji';
  img.alt = seq;
  img.dataset.emoji = seq;
  img.setAttribute('draggable', 'false');
  img.decoding = 'async';
  img.onerror = () => fallBack(img);
  img.src = src;
  return img;
}

/** Text never swapped: inside these (form fields, option lists, SVG / canvas text, Material Symbols ligatures, an
 *  element marked data-noto-skip). */
const SKIP = 'script, style, textarea, option, optgroup, select, title, svg, canvas, input, [contenteditable=""], [contenteditable="true"], .material-symbols-outlined, .material-symbols-rounded, .material-symbols-sharp, [data-noto-skip]';

/**
 * Swap every emoji in the text under `root` for its Noto picture. No-op (returns 0, the DOM untouched) while the base is
 * empty. Idempotent: a picture already there is left as is. Returns how many were swapped. `opts.base` / `opts.flagBase`
 * override the config (tests / probes).
 */
export function notoEmojify(root, opts = {}) {
  const base = opts.base ?? NOTO_EMOJI_BASE;
  if (!base || !root) return 0;
  const doc = root.ownerDocument || root;
  if (!doc.createTreeWalker) return 0;
  listenForErrors(doc);
  const start = root.nodeType === 9 ? root.body || root.documentElement : root;
  if (!start) return 0;
  const texts = [];
  if (start.nodeType === 3) texts.push(start);
  else {
    const w = doc.createTreeWalker(start, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (ANY_RE.test(n.nodeValue)) texts.push(n);
  }
  let count = 0;
  for (const t of texts) {
    const parent = t.parentElement;
    if (!parent || parent.closest(SKIP)) continue;
    const value = t.nodeValue;
    const parts = [];
    let last = 0;
    for (const m of value.matchAll(SEQ_RE())) {
      const seq = m[0];
      if (!isEmojiPresented(seq)) continue;
      const src = notoEmojiSrc(seq, base, opts.flagBase ?? NOTO_EMOJI_FLAG_BASE);
      if (!src || _failed.has(src)) continue;
      if (m.index > last) parts.push(doc.createTextNode(value.slice(last, m.index)));
      parts.push(emojiImg(doc, seq, src));
      last = m.index + seq.length;
      count++;
    }
    if (!parts.length) continue;
    if (last < value.length) parts.push(doc.createTextNode(value.slice(last)));
    // words beside the picture: kept in ONE inline run. In a flex / grid parent (a .cad-btn, a panel header) each child is
    // its own item and an item's edge spaces collapse: '🎲 Generate' would lose its space between the img and the words
    // (measured 2026-12-20, Generate New Seed). One span = one item, its inner space kept as the character's was.
    if (parts.some((n) => n.nodeType === 3 && n.nodeValue.trim())) {
      const run = doc.createElement('span');
      run.className = 'noto-emoji-run';
      run.append(...parts);
      t.replaceWith(run);
    } else t.replaceWith(...parts);
  }
  return count;
}

/**
 * The words of `node` as before any swap: its textContent (or innerText: `prop`) with each Noto picture read back as its
 * emoji character. A node with no picture reads exactly as `node[prop]`.
 */
export function emojiText(node, prop = 'textContent') {
  if (!node) return '';
  if (node.nodeType === 1 && node.tagName === 'IMG' && node.classList.contains('noto-emoji')) return node.dataset.emoji || node.alt || '';
  if (node.nodeType !== 1 || !node.querySelector || !node.querySelector('img.noto-emoji')) return node[prop] ?? node.textContent ?? '';
  const c = node.cloneNode(true);
  // innerText leaves out what is not rendered: the copy drops each element hidden on the page (no boxes) -- only where
  // there is layout to ask (the node itself has boxes), the same element order in both trees
  if (prop === 'innerText' && node.getClientRects?.().length) {
    const live = node.querySelectorAll('*'), copy = c.querySelectorAll('*');
    live.forEach((e, i) => { if (e.tagName !== 'IMG' && e.tagName !== 'BR' && !e.getClientRects().length) copy[i].remove(); });
  }
  for (const img of c.querySelectorAll('img.noto-emoji')) img.replaceWith(c.ownerDocument.createTextNode(img.dataset.emoji || img.alt || ''));
  return c.textContent ?? '';
}

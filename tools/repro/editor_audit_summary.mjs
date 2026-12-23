// Summarise tools/repro/editor_audit.mjs's results JSON per size x type (the numbers REPORT.md quotes).
// node tools/repro/editor_audit_summary.mjs [results.json]
import { readFileSync } from 'node:fs';
const file = process.argv[2] || '.evidence/audit/results-phone390_phone412_tablet_desktop_fusion.json';
const R = JSON.parse(readFileSync(file, 'utf8'));
const j = (v) => JSON.stringify(v);
const moved = (sw) => (sw || []).map((w) => (w.moved ? w.moved.map((m) => `${m.el}:${m.from}->${m.to}/${m.max}`).join(';') : j(w))).filter(Boolean).join(' | ');
const dys = (w) => Object.entries((w && w.refs) || {}).filter(([, v]) => v.dy || v.dh || (v.swing && v.swing > 1)).map(([k, v]) => `${k}:dy${v.dy ?? '-'}/dh${v.dh ?? '-'}/sw${v.swing ?? '-'}`).join(', ');
for (const [sk, S] of Object.entries(R.sizes)) {
  console.log(`\n######## ${sk} ${j(S.size)}`);
  console.log('load', j(S.load));
  console.log('rows', (S.boardRows || []).map((r) => r.text).join(' | '));
  if (S.drawerSnaps) for (const k of ['start', 'top', 'bottom', 'half', 'back']) { const d = S.drawerSnaps[k]; if (d) console.log(`drawer ${k}`, j({ drawer: d.drawer && [d.drawer.top, d.drawer.h], undoShown: d.undoShown, undo: d.undo && [d.undo.top, d.undo.left], history: d.historyClass, canvas: d.canvas && [d.canvas.top, d.canvas.h], toolRow: d.toolRow && d.toolRow.top, stack: d.stack && [d.stack.top, d.stack.h], body: d.body && [d.body.top, d.body.h] })); }
  if (S.focus) { const F = S.focus; const firstPanel = F.list.findIndex((f) => !/edStack|ed-stack|editorLayerStack/.test(f.el)); console.log('focus', j({ rules: F.rules, stops: F.stops, noVisible: F.noVisibleFocus, outside: F.outsideModal, offScreen: F.offScreen, firstNonListStop: firstPanel, firstNonList: F.list[firstPanel] && F.list[firstPanel].el, outlines: [...new Set(F.list.map((f) => f.outline))].slice(0, 4) })); }
  for (const [tk, T] of Object.entries(S.types)) {
    console.log(`\n== ${sk} / ${tk}  select: tab=${T.select && T.select.tab} ms=${T.select && T.select.ms} gap=${T.select && T.select.watch && T.select.watch.maxFrameGapMs} jumps: ${T.select && dys(T.select.watch)}`);
    for (const st of ['folded', 'unfolded', 'open']) {
      const s = T[st]; if (!s) continue;
      console.log(` [${st}] ${s.shot}`);
      console.log('   scrollers', s.scrollers.map((x) => `${x.el} sH${x.sH}/cH${x.cH}/sT${x.sT} ${x.oy}${x.sW > x.cW + 1 ? ` sW${x.sW}/cW${x.cW} ${x.ox}` : ''} [${x.top}-${x.bottom}]`).join(' ; '));
      if (s.targets) console.log('   targets<28', s.targets.map((x) => `${x.el} ${x.w}x${x.h}${x.n > 1 ? ' x' + x.n : ''}${x.onScreen ? '' : ' (off)'}`).join(' ; '));
      console.log('   overlap', s.overlap.map((o) => `${o.type} ${o.el} by ${o.by} ${o.cutY != null ? 'cutY' + o.cutY + ' cutX' + o.cutX : 'z' + o.z}`).join(' ; '));
      console.log('   sticky', s.sticky.map((x) => `${x.el} top${x.top} z${x.z} @${x.rTop} h${x.h}`).join(' ; '));
      console.log('   tiny', s.tiny.map((x) => `${x.el}@${x.px}:"${x.text}"${x.n > 1 ? ' x' + x.n : ''}`).join(' ; '));
      console.log('   trunc', s.trunc.map((x) => `${x.el} "${x.text}" ${x.sW}>${x.cW}${x.ellipsis ? ' …' : ''}${x.onScreen ? '' : ' (off)'}`).join(' ; '));
      console.log('   header', s.header.filter((h) => h.shown).map((h) => `${h.s}[${h.r.top},${h.r.left} ${h.r.w}x${h.r.h}]`).join(' '));
      console.log('   topGroups', s.topGroups.map((g) => `${g.el}[${g.r.top} ${g.r.w}x${g.r.h}] "${g.text}"`).join(' ; '));
      console.log('   panels', s.panels.map((p) => `${p.el}[${p.r.top}-${p.r.bottom} w${p.r.w}] {${p.heads.join('|')}}`).join(' ; '));
      console.log('   tools', (s.tools || []).map((t) => `${t.id}@${t.r.top},${t.r.left} ${t.r.w}x${t.r.h} in ${t.parent}`).join(' ; '));
      console.log('   stackRows', s.stackRows.map((r) => `${r.text}@${r.r.top}`).join(' | '));
    }
    for (const sp of ['foldedScroll', 'unfoldedScroll', 'scroll']) { const s = T[sp]; if (!s) continue; console.log(` ${sp}: ${moved(s.swipes)} | unseen ${s.unseen.length}: ${s.unseen.slice(0, 14).map((u) => `${u.k} vis${u.visFrac} hit:${u.hitBy} @${u.top}`).join(' ; ')}`); }
    if (T.unfoldJump) console.log(' unfoldJump', dys(T.unfoldJump), 'gap', T.unfoldJump.maxFrameGapMs);
    if (T.foldJump) console.log(' foldJump', T.foldJump.tap, dys(T.foldJump), 'folded', T.foldJump.folded);
    if (T.listSwipe) console.log(' listSwipe', j({ sH: T.listSwipe.sH, cH: T.listSwipe.cH, top: T.listSwipe.top, bottom: T.listSwipe.bottom, sT: T.listSwipe.listScrollTop }));
    if (T.folds) console.log(' folds', T.folds.map((f) => `${f.kind}:"${f.title}" ${f.seq.map((x) => (x ? 'o' : 'c')).join('')} title${f.titleOpensCloses ? 'OK' : 'BAD'} chev${f.chevOpensCloses ? 'OK' : 'BAD'} chev${f.chev ? (f.chev.pseudo ? '(::before)' : ` ${f.chev.w}x${f.chev.h}`) : '-'} headDy${f.headDy}${dys(f.titleTapWatch) ? ' {' + dys(f.titleTapWatch) + '}' : ''}`).join(' ; '));
    if (T.foldSurvives) console.log(' foldSurvives', j(T.foldSurvives));
    if (T.tools) console.log(' toolTaps', T.tools.map((t) => `${t.id}${t.reach && !t.reach.hit ? ' UNREACHABLE(top' + t.reach.top + ')' : ''}${t.responds ? '' : ' NO-RESPONSE'}${t.drawerAfter ? ' drawer@' + t.drawerAfter.top : ''} ${t.before.mode}>${t.after.mode} topH${t.before.topH}>${t.after.topH}${t.secondTap.menus ? ' 2nd:menu' : ''}${dys(t.jump) ? ' {' + dys(t.jump) + '}' : ''}`).join(' ; '));
  }
}
console.log('\npageErrors', j(R.pageErrors));

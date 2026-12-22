// 使い方：node test/t-pdftext-bench3.cjs bench_pdftext3 [v|json] [ソースのフォルダ]
// 文章のPDFの検証（版5.15）：印（G01 など）で、見つけた変更・見落とし・余計な変更を数え、余計な変更を「分割」と「混線」に分ける。
//   分割：印のある変更と同じ変更のかたまり（変わっていない段落にはさまれた所）にある、印の無い項目、または同じ印がもう一度出た項目
//   混線：それ以外の、印の無い項目（中身の同じ文章が、読み方の違いで変わったように見えたもの）
//   合体：2つ以上の印を含む項目（別々の変更が1件にまとまったもの）
//   60〜80%帯：書き換えの項目のうち、旧と新で同じ文字の割合（ツールの計算）が 60% 以上 80% 未満のもの
const fs = require('fs'), path = require('path'); const G = globalThis;
const R = process.argv[4] || path.join(__dirname, '..', 'src', 'js') + '/';
for (const f of ['00-core', '10-diff', '24-pdftext', '30-compare']) require(R + f + '.js');
const Z = G.ZDC; const NMR = path.join(__dirname, '..', 'node_modules') + '/';
const pdfjsLib = require(NMR + 'pdfjs-dist/legacy/build/pdf.js'); G.pdfjsLib = pdfjsLib;
const open = (f) => pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(f)), cMapUrl: NMR + 'pdfjs-dist/cmaps/', cMapPacked: true, standardFontDataUrl: NMR + 'pdfjs-dist/standard_fonts/', verbosity: 0 }).promise;
// ツールと同じ計算（30-compare.js の sameRatio を写したもの。計算式は変えない）
function sameRatio(segs) {
  const len = (f) => segs.filter(f).reduce((n, x) => n + x.s.replace(/[\s\u3000]/g, '').length, 0);
  const eq = len((x) => x.t === 'eq'), lo = len((x) => x.t !== 'ins'), ln = len((x) => x.t !== 'del');
  if (lo === eq || ln === eq || Math.min(lo, ln) < 10) return 1;
  return eq / Math.max(lo, ln);
}
(async () => {
  const dir = process.argv[2], TJ = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')).doc, T = TJ.edits;
  const nz = (t) => (t || '').replace(/[\s\u3000]/g, '');
  const TX = Object.fromEntries(Object.entries(TJ.texts || {}).map(([k, v]) => [k, v.map(nz).join('\n')]));
  const a = await Z.pdfPagesText(await open(path.join(dir, 'doc_old.pdf'))), b = await Z.pdfPagesText(await open(path.join(dir, 'doc_new.pdf')));
  const A = Z.pdfBlocks(a, { unit: 'para' }).blocks, B = Z.pdfBlocks(b, { unit: 'para' }).blocks;
  const t0 = Date.now();
  const r = Z.compareBlocks(A, B, { ws: true, moves: true, reseg: true });
  const ms = Date.now() - t0;
  const marks = (t) => [...new Set([...(t || '').matchAll(/（([A-Z]\d{1,2}[a-z]?)）/g)].map((m) => m[1]).filter((x) => T[x]))];
  // 変更のかたまり：変わっていない行にはさまれた、変更の行の並び
  const runOf = new Map(); let run = 0, inRun = false;
  r.rows.forEach((row) => { const ch = row.t !== 'eq' && row.t !== 'seg'; if (ch && !inRun) run++; inRun = ch; if (ch && row.item && !runOf.has(row.item)) runOf.set(row.item, run); });
  const found = new Set(), runsWithMark = new Set(), list = [];
  const runMarks = new Map();
  for (const it of r.items) { const m = marks(it.old + '\n' + it.neu); if (m.length) { runsWithMark.add(runOf.get(it)); const l = runMarks.get(runOf.get(it)) || []; l.push(...m); runMarks.set(runOf.get(it), l); } }
  // 印の無い項目が、同じかたまりにある変更の段落のかけらか（旧・新のどちらかの文字が、その変更の文にそのまま含まれる）
  const pieceOf = (it) => { const ms = runMarks.get(runOf.get(it)) || []; return [nz(it.old), nz(it.neu)].some((s) => s.length >= 4 && ms.some((k) => TX[k] && TX[k].includes(s))); };
  let split = 0, cross = 0, merged = 0, mergedMarks = 0;
  const band = { real: 0, look: 0, list: [] }, bands4 = [0.6, 0.65, 0.7, 0.75, 0.8].slice(0, 4).map((lo) => ({ lo, real: 0, look: 0 }));
  for (const it of r.items) {
    const m = marks(it.old + '\n' + it.neu), fresh = m.filter((x) => !found.has(x));
    let kind;
    if (m.length >= 2) { merged++; mergedMarks += m.length; }
    if (fresh.length) { fresh.forEach((x) => found.add(x)); kind = m.length >= 2 ? '合体' : '正解'; }
    else if (m.length || pieceOf(it)) { split++; kind = '分割'; }
    else { cross++; kind = '混線'; }
    const segs = it.t === 'chg' ? Z.diffText(it.old, it.neu, (x) => (/^[\s\u3000]+$/.test(x) ? '' : x)) : null;
    const ratio = segs ? sameRatio(segs) : null;
    const realRw = m.some((x) => T[x] === '書き換え') && kind !== '分割' && kind !== '混線';
    if (ratio != null && ratio >= 0.6 && ratio < 0.8) {
      if (realRw) band.real++; else band.look++;
      band.list.push({ no: it.no, ratio: +(ratio * 100).toFixed(1), kind, marks: m, old: it.old, neu: it.neu });
      const q = bands4.filter((x) => ratio >= x.lo).pop(); if (realRw) q.real++; else q.look++;
    }
    list.push({ no: it.no, t: it.t, label: it.label, where: it.where, kind, marks: m, ratio: ratio == null ? null : +(ratio * 100).toFixed(1), old: it.old, neu: it.neu });
  }
  const miss = Object.keys(T).filter((k) => !found.has(k));
  const out = { blocks: [A.length, B.length], items: r.items.length, edits: Object.keys(T).length, found: found.size, miss, extra: split + cross, split, cross, merged, mergedMarks, band: { real: band.real, look: band.look }, bands4, ms };
  if (process.argv[3] === 'json') { console.log(JSON.stringify({ ...out, list, bandList: band.list })); return; }
  console.log(JSON.stringify(out));
  if (process.argv[3] === 'v') list.filter((x) => x.kind !== '正解').forEach((x) => console.log(`  ${x.kind} #${x.no} ${x.label} ${x.where} ${x.ratio ?? ''} 旧「${x.old.slice(0, 40)}」新「${x.neu.slice(0, 40)}」`));
})();

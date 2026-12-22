// 使い方：UNIT=para node test/t-pdftext-bench.cjs bench_pdftext [v]
// 文章のPDFの検証：段落の印（E1a など）で、見つけた変更と余計な変更を数える
const fs = require('fs'), path = require('path'); const G = globalThis; const R = process.argv[4] || require('path').join(__dirname, '..', 'src', 'js') + '/';
for (const f of ['00-core', '10-diff', '24-pdftext', '30-compare']) require(R + f + '.js');
const Z = G.ZDC; const pdfjsLib = require(require('path').join(__dirname, '..', 'node_modules') + '/pdfjs-dist/legacy/build/pdf.js'); G.pdfjsLib = pdfjsLib;
const NM = require('path').join(__dirname, '..', 'node_modules') + '/pdfjs-dist/';
const open = (f) => pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(f)), cMapUrl: NM + 'cmaps/', cMapPacked: true, standardFontDataUrl: NM + 'standard_fonts/', verbosity: 0 }).promise;
(async () => {
  const dir = process.argv[2], truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')).doc.edits;
  const a = await Z.pdfPagesText(await open(path.join(dir, 'doc_old.pdf'))), b = await Z.pdfPagesText(await open(path.join(dir, 'doc_new.pdf')));
  const U = process.env.UNIT || 'sent'; const pb = (x) => { const r = Z.pdfBlocks(x, { unit: U === 'line' ? 'line' : 'para' }); return { blocks: U === 'sent' && Z.pdfSentences ? Z.pdfSentences(r.blocks) : r.blocks }; };
  const A = pb(a), B = pb(b);
  const r = Z.compareBlocks(A.blocks, B.blocks, { ws: true, wide: true, reseg: process.env.RESEG !== '0' });
  const marks = (t) => [...t.matchAll(/（([EF]\d[a-z]?)）|([EF]\d)）/g)].map((m) => m[1] || m[2]);
  const found = new Set(); let extra = 0; const ex = [];
  for (const it of r.items) {
    const m = [...new Set([...marks(it.old), ...marks(it.neu)])].filter((x) => truth[x] && !found.has(x));
    if (m.length) m.forEach((x) => found.add(x)); else { extra++; ex.push(`${it.label} ${it.where} 旧「${it.old.slice(0, 30)}」新「${it.neu.slice(0, 30)}」`); }
  }
  const miss = Object.keys(truth).filter((k) => !found.has(k));
  console.log(JSON.stringify({ blocks: [A.blocks.length, B.blocks.length], items: r.items.length, edits: Object.keys(truth).length, found: found.size, miss, extra }));
  if (process.argv[3] === 'v') ex.slice(0, 30).forEach((x) => console.log('  ', x));
})();

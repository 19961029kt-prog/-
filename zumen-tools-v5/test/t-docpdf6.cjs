// 版5.18 の確かめ：tools/mkdocpdf6.py で作った架空の仕様書（旧版・新版のPDF）を、画面と同じ設定で比べて採点する
// 使い方：node test/t-docpdf6.cjs フォルダ… [--src=ソースのjsフォルダ/]
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), src = (args.find((a) => a.startsWith('--src=')) || '').slice(6) || path.join(__dirname, '..', 'src', 'js') + '/';
const dirs = args.filter((a) => !a.startsWith('--'));
for (const f of ['00-core', '10-diff', '24-pdftext', '30-compare', '31-annotate']) { const p = src + f + '.js'; if (fs.existsSync(p)) require(p); }
const Z = globalThis.ZDC, NMR = path.join(__dirname, '..', 'node_modules') + '/';
const pdfjsLib = require(NMR + 'pdfjs-dist/legacy/build/pdf.js'); globalThis.pdfjsLib = pdfjsLib;
const open = (f) => pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(f)), cMapUrl: NMR + 'pdfjs-dist/cmaps/', cMapPacked: true, standardFontDataUrl: NMR + 'pdfjs-dist/standard_fonts/', verbosity: 0 }).promise;
(async () => {
  const tot = { exp: 0, hit: 0, split: 0, extra: 0, hdr: 0, falseTbl: 0, tblRows: 0, sp: 0, body: 0 };
  for (const dir of dirs) {
    const T = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')), M = T.mark;
    const ra = Z.pdfBlocks(await Z.pdfPagesText(await open(path.join(dir, 'doc_old.pdf'))), { unit: 'para', skipHf: true });
    const rb = Z.pdfBlocks(await Z.pdfPagesText(await open(path.join(dir, 'doc_new.pdf'))), { unit: 'para', skipHf: true });
    const r = Z.compareBlocks(ra.blocks, rb.blocks, { ws: true, moves: true, reseg: true }); if (Z.annotate) Z.annotate(r, ra.blocks, rb.blocks, 'pdftext');
    const its = r.items, used = new Set();
    const N = (t) => (t || '').replace(/[\s\u3000]/g, '');
    const find = (f) => { const k = its.findIndex((it, i) => !used.has(i) && f(it, N(it.old), N(it.neu))); return k; };
    const checks = [
      ['日付', (it, o, n) => it.t === 'chg' && n.includes('2027年3月')],
      ['工期', (it, o, n) => it.t === 'chg' && n.includes('2028年3月31日')],
      ['項の追加', (it, o, n) => it.t === 'ins' && n.includes('作業計画を提出')],
      ['項の削除', (it, o, n) => it.t === 'del' && o.includes('撤去した機器')],
      ['語句の追加', (it, o, n) => it.t === 'chg' && n.includes('夜間に限る')],
      ['表の行の書き換え', (it, o, n) => it.t === 'chg' && n.includes(M.tbl1) && n.includes('配線変更あり'), (it, o, n) => n.includes(M.tbl1) || o.includes(M.tbl1)],
      ['表の行の追加', (it, o, n) => it.t === 'ins' && n.includes(M.tbl2)],
      ['表の行の削除', (it, o, n) => it.t === 'del' && o.includes(M.tbl3new)],
      ['合計の行', (it, o, n) => it.t === 'chg' && n.startsWith('合計'), (it, o, n) => n.startsWith('合計') || o.startsWith('合計')],
      ['用語の書き換え', (it, o, n) => it.t === 'chg' && n.includes(M.term_chg) && n.includes('記録を残す')],
      ['用語の追加', (it, o, n) => it.t === 'ins' && n.includes('復帰')],
      ['用語の削除', (it, o, n) => it.t === 'del' && o.includes(M.term_del)],
    ];
    const res = [];
    for (const [name, ok, part] of checks) {
      const k = find(ok);
      if (k >= 0) { used.add(k); res.push([name, '○']); continue; }
      // 分割：削除＋追加の2件になった（見つけてはいるが1件にまとまらない）
      const ks = part ? its.map((it, i) => (!used.has(i) && part(it, N(it.old), N(it.neu)) ? i : -1)).filter((i) => i >= 0) : [];
      if (ks.length) { ks.forEach((i) => used.add(i)); res.push([name, `分割${ks.length}`]); tot.split += ks.length - 1; tot.hit++; continue; }
      res.push([name, '×']);
    }
    tot.exp += checks.length; tot.hit += res.filter((x) => x[1] === '○').length;
    const extra = its.filter((it, i) => !used.has(i));
    const hdr = its.filter((it) => /駅名/.test(it.old + it.neu) || /改[12]）/.test(it.old + it.neu)).length;
    // 種別：表に読まれたブロックのうち、表の行でないもの（駅の行・見出し行・合計の行以外）と、本文に入った余分な全角空白
    const B = rb.blocks, O = Z.outline ? Z.outline(B, 'pdftext') : null;
    const isRow = (t) => /^(駅名|合計|.{1,6}駅)/.test(N(t));
    const falseTbl = B.filter((b, i) => (O ? O.kind[i] === '表' : b.table) && !isRow(b.text));
    const tblRows = B.filter((b) => isRow(b.text)).length;
    const body = B.filter((b, i) => !(O ? O.kind[i] === '表' : b.table) && !isRow(b.text));
    const sp = body.filter((b) => /[^\s\u3000]\u3000[^\s\u3000]/.test(b.text) && !/株式会社|用語の説明|特記仕様書|^.{1,6}\u3000/.test(b.text) && !/^(.{1,6})\s{2}/.test(b.text));
    tot.extra += extra.length; tot.hdr += hdr; tot.falseTbl += falseTbl.length; tot.tblRows += tblRows; tot.sp += sp.length; tot.body += body.length;
    console.log(`${path.basename(dir).padEnd(10)} 件数${its.length} 正解${checks.length} 見つけた${res.filter((x) => x[1] !== '×').length}（1件にまとまった${res.filter((x) => x[1] === '○').length}） 余計${extra.length} 見出し行・ページの頭${hdr} 表でない所が表${falseTbl.length} 本文の余分な空白${sp.length}${T.hang ? ' （用語はぶら下げ）' : ''}`);
    for (const [n, v] of res) if (v !== '○') console.log(`     ${n}：${v}`);
    for (const it of extra) console.log(`     余計：${it.label} ${it.where} ${(it.old || '').slice(0, 30)} → ${(it.neu || '').slice(0, 30)}`);
    for (const b of falseTbl) console.log(`     表でない所が表：${b.text.slice(0, 40)}`);
    for (const b of sp) console.log(`     余分な空白：${b.text.slice(0, 40)}`);
    if (ra.repHead || rb.repHead) console.log(`     くり返しの見出し行を比べなかった：旧${ra.repHead || 0}・新${rb.repHead || 0}`);
  }
  console.log('合計 ' + JSON.stringify(tot));
})();

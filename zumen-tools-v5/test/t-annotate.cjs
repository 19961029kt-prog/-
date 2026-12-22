// 使い方：node test/t-annotate.cjs ダミーのフォルダ [pdf|docx] [v|json] [ソースのフォルダ/]
// 版5.17：変更ごとの種別・直前の見出し・一言が、正解（tools/mkdocpdf5.py の truth.json）と合っているかを数える。
//   見つけた変更（印 G01 など）ごとに、種別・見出し（章と節）・一言の型（数値なら旧と新の値も）を比べる。
//   検出（一覧の件数・見つけた・見落とし・余計）も合わせて出す（版5.16 と同じかを確かめるため）。
const fs = require('fs'), path = require('path'); const G = globalThis;
const R = process.argv[5] || path.join(__dirname, '..', 'src', 'js') + '/';
for (const f of ['00-core', '10-diff', '21-docx', '24-pdftext', '30-compare', '31-annotate']) { try { require(R + f + '.js'); } catch (e) { if (f !== '31-annotate') throw e; } }
const Z = G.ZDC; const NMR = path.join(__dirname, '..', 'node_modules') + '/';
const pdfjsLib = require(NMR + 'pdfjs-dist/legacy/build/pdf.js'); G.pdfjsLib = pdfjsLib;
const open = (f) => pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(f)), cMapUrl: NMR + 'pdfjs-dist/cmaps/', cMapPacked: true, standardFontDataUrl: NMR + 'pdfjs-dist/standard_fonts/', verbosity: 0 }).promise;
const GT = { 数値: 'num', 語句の置き換え: 'rep', 語句の追加: 'addw', 語句の削除: 'delw', 文の追加: 'adds', 文の削除: 'dels', 追加: 'ins', 削除: 'del', 大きく書き換え: 'big' };
const nh = (s) => (s || '').replace(/[（(]G\d\d[)）]/g, '').replace(/[\s\u3000]/g, '');
(async () => {
  const dir = process.argv[2], kindOf = process.argv[3] || 'pdf', TJ = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')).doc, T = TJ.truth;
  let A, B, mode;
  if (kindOf === 'docx') {
    mode = 'word';
    A = Z.parseDocx(new Uint8Array(fs.readFileSync(path.join(dir, 'doc_old.docx')))).blocks; B = Z.parseDocx(new Uint8Array(fs.readFileSync(path.join(dir, 'doc_new.docx')))).blocks;
  } else {
    mode = 'pdftext'; const f = kindOf === 'pdf' ? 'doc' : kindOf;
    A = Z.pdfBlocks(await Z.pdfPagesText(await open(path.join(dir, f + '_old.pdf'))), { unit: 'para' }).blocks;
    B = Z.pdfBlocks(await Z.pdfPagesText(await open(path.join(dir, f + '_new.pdf'))), { unit: 'para' }).blocks;
  }
  const res = Z.compareBlocks(A, B, mode === 'pdftext' ? { ws: true, moves: true, reseg: true } : { ws: true, moves: true });
  if (Z.annotate) Z.annotate(res, A, B, mode);
  const marks = (t) => [...new Set([...(t || '').matchAll(/（(G\d\d)）/g)].map((m) => m[1]).filter((x) => T[x]))];
  const found = new Map(); let extra = 0;
  for (const it of res.items) {
    let m = marks(it.old + '\n' + it.neu);
    if (!m.length && it.label === '画像の差し替え') m = Object.keys(T).filter((k) => T[k].img && !found.has(k));
    const fresh = m.filter((x) => !found.has(x));
    if (!fresh.length) { extra++; continue; }
    fresh.forEach((x) => found.set(x, it));
  }
  const rows = []; const sc = { kind: 0, head: 0, gist: 0, n: 0 };
  for (const [k, t] of Object.entries(T)) {
    const it = found.get(k); if (!it) { rows.push({ k, miss: true }); continue; }
    sc.n++;
    const okKind = it.kind === t.kind;
    const okHead = JSON.stringify((it.head || []).map(nh)) === JSON.stringify((t.head || []).map(nh));
    let want = GT[t.gist], okGist = it.gistType === want;
    const shapeOk = ({ 書き換え: 'chg', 追加: 'ins', 削除: 'del' })[t.edit] === it.t || !!(t.img && it.t === 'chg');
    if (!shapeOk) { sc.shape = (sc.shape || 0) + 1; }
    if (kindOf === 'docx' && t.img) okGist = it.gistType === 'img';
    if (okGist && want === 'num') {
      const o = String(t.old).split(','), n = String(t.new).split(','), p = it.gistPairs || [];
      okGist = p.length === o.length && p.every((x, j) => x[0] === o[j] && x[1] === n[j]);
    }
    sc.kind += okKind; sc.head += okHead; sc.gist += okGist; if (shapeOk) { sc.gn = (sc.gn || 0) + 1; sc.gok = (sc.gok || 0) + okGist; }
    rows.push({ k, t: it.t, want: [t.kind, (t.head || []).join(' ＞ '), t.gist], got: [it.kind, (it.head || []).join(' ＞ '), it.gistType, it.gist], ok: [okKind, okHead, okGist], shape: shapeOk });
  }
  const out = { dir: path.basename(dir), src: kindOf, items: res.items.length, edits: Object.keys(T).length, found: found.size, miss: Object.keys(T).filter((k) => !found.has(k)), extra, kind: sc.kind, head: sc.head, gist: sc.gist, n: sc.n, gistSameShape: [sc.gok || 0, sc.gn || 0], shapeDiff: sc.shape || 0 };
  if (process.argv[4] === 'json') { console.log(JSON.stringify({ ...out, rows })); return; }
  console.log(JSON.stringify(out));
  if (process.argv[4] === 'v') rows.filter((x) => x.miss || x.ok.some((y) => !y)).forEach((x) => console.log(x.miss ? `  ${x.k} 見落とし` : `  ${x.k} ${x.t} 正解[${x.want.join('｜')}] 結果[${x.got.join('｜')}] ${x.ok.map((y) => (y ? '○' : '×')).join('')}${x.shape ? '' : '（検出の形が正解と違う）'}`));
})();

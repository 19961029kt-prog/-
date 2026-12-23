// 版5.23 の確かめ：tools/mkxlsort.py の組を、画面と同じ設定で比べて採点する。node test/t-xlfx.cjs フォルダ… [--src=ソース/]
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), src = (args.find((a) => a.startsWith('--src=')) || '').slice(6) || path.join(__dirname, '..', 'src', 'js') + '/';
for (const f of ['00-core', '10-diff', '22-xlsx', '30-compare']) require(src + f + '.js');
const Z = globalThis.ZDC; const tot = { exp: 0, hit: 0, extra: 0 };
for (const dir of args.filter((a) => !a.startsWith('--'))) {
  const T = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
  const ld = (s) => Z.parseXlsx(new Uint8Array(fs.readFileSync(path.join(dir, `st_${s}.${T.ext}`))), `fx_${s}.${T.ext}`);
  const r = Z.compareBooks(ld('old'), ld('new'), { formulas: true, alignCols: true, ws: true, width: false, alignRows: true });
  const its = r.items, used = new Set(), miss = [];
  for (const e of T.items) {
    const k = its.findIndex((it, i) => !used.has(i) && it.label === e.label && (e.old === '*' || String(it.old || '') === e.old) && (e.neu === '*' || String(it.neu || '') === e.neu));
    if (k >= 0) used.add(k); else miss.push(e);
  }
  const extra = its.filter((_, i) => !used.has(i));
  tot.exp += T.items.length; tot.hit += T.items.length - miss.length; tot.extra += extra.length;
  console.log(`${path.basename(dir).padEnd(8)} ${T.kind.padEnd(7)} 件数${its.length} 正解${T.items.length} 見つけた${T.items.length - miss.length} 余計${extra.length}`);
  for (const e of miss) console.log(`     見落とし：${e.label} ${e.old} → ${e.neu}`);
  for (const it of extra.slice(0, 4)) console.log(`     余計：${it.label} ${it.where} ${String(it.old || '').slice(0, 24)} → ${String(it.neu || '').slice(0, 24)}`);
}
console.log('合計 ' + JSON.stringify(tot));

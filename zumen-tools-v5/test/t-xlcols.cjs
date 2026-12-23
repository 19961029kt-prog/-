// 版5.21 の確かめ：tools/mkxlcols.py の組を、画面と同じ設定で比べて採点する。node test/t-xlcols.cjs フォルダ… [--src=ソース/]
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), src = (args.find((a) => a.startsWith('--src=')) || '').slice(6) || path.join(__dirname, '..', 'src', 'js') + '/';
for (const f of ['00-core', '10-diff', '22-xlsx', '30-compare']) require(src + f + '.js');
const Z = globalThis.ZDC; const tot = { exp: 0, hit: 0, extra: 0 };
for (const dir of args.filter((a) => !a.startsWith('--'))) {
  const T = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8')), ext = T.kind === 'csv' ? 'csv' : 'xlsx';
  const ld = (s) => Z.parseXlsx(new Uint8Array(fs.readFileSync(path.join(dir, `cols_${s}.${ext}`))), `cols_${s}.${ext}`);
  const r = Z.compareBooks(ld('old'), ld('new'), { formulas: true, alignCols: true, ws: true, width: false, alignRows: true });
  const its = r.items, used = new Set();
  const take = (f) => { const k = its.findIndex((it, i) => !used.has(i) && f(it)); if (k >= 0) used.add(k); return k >= 0; };
  const exp = [...T.added.map((c) => ['列の追加 ' + c, (it) => it.label === '列の追加' && (it.neu || '').includes(c)]), ...T.deleted.map((c) => ['列の削除 ' + c, (it) => it.label === '列の削除' && (it.old || '').includes(c)]),
    ...T.values.map((v, i) => ['値の変更 ' + v, (it) => /値の変更/.test(it.label) && (i === 0 ? /戊電子|甲電機/.test(it.neu) : /保守センター/.test(it.neu))])];
  if (T.header_renamed) exp.push(['見出しの名前の変更', (it) => /値の変更/.test(it.label) && it.neu === 'メーカー']);
  const res = exp.map(([n, f]) => [n, take(f)]); const extra = its.filter((_, i) => !used.has(i));
  tot.exp += exp.length; tot.hit += res.filter((x) => x[1]).length; tot.extra += extra.length;
  console.log(`${path.basename(dir).padEnd(12)} ${T.kind.padEnd(6)} 件数${its.length} 正解${exp.length} 見つけた${res.filter((x) => x[1]).length} 余計${extra.length}`);
  for (const [n, ok] of res) if (!ok) console.log(`     見落とし：${n}`);
  for (const it of extra.slice(0, 4)) console.log(`     余計：${it.label} ${it.where} ${String(it.old || '').slice(0, 20)} → ${String(it.neu || '').slice(0, 20)}`);
}
console.log('合計 ' + JSON.stringify(tot));

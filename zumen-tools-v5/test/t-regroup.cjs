// 版5.15：段落の区切りの違いをまとめる仕組み（文章のPDFだけ）の確かめ。node test/t-regroup.cjs
const G = globalThis; for (const f of ['00-core', '10-diff', '30-compare']) require('../src/js/' + f + '.js');
const Z = G.ZDC, B = (ts) => ts.map((text, i) => ({ text, page: 1, boxes: [], loc: 'p.1', i }));
let ng = 0; const ok = (c, m) => { console.log((c ? 'OK ' : 'NG ') + m); if (!c) ng++; };
const P1 = '架空の監視盤は、指令所からの信号を受けて表示灯に知らせる。', P2 = '保守担当者は、記録装置の状態を確かめてから受信器を切り替える。', P3 = '巡回担当は、点検表の指示に従って配線盤を点検する。';
const run = (a, b, reseg = true) => Z.compareBlocks(B(a), B(b), { ws: true, reseg });
// 1) 区切りだけの違い（旧で1段落、新で2段落。中身は同じ）→ 0件
let r = run([P1 + P2, P3], [P1, P2, P3]); ok(r.items.length === 0, `区切りだけの違いは0件（まとめないと ${run([P1 + P2, P3], [P1, P2, P3], false).items.length} 件）`);
// 2) 1つの書き換えが、段落のかけらに分かれた → 1件
const P2x = P2.replace('確かめてから', 'よく確かめたうえで');
r = run([P1 + P2, P3], [P1, P2x, P3]); ok(r.items.length === 1 && r.items[0].t === 'chg', `かけらに分かれた書き換えは1件（まとめないと ${run([P1 + P2, P3], [P1, P2x, P3], false).items.length} 件）`);
// 3) 隣り合う2つの段落の別々の書き換え（区切りは同じ）→ 2件のまま（合体しない）
const P1x = P1.replace('表示灯', '警報器');
r = run([P1, P2, P3], [P1x, P2x, P3]); ok(r.items.length === 2, '別々の段落の書き換えは2件のまま');
// 4) 段落の追加と、隣の段落の書き換え → 2件（追加1・書き換え1）
const N = '新しく加えた架空の手順として、予備系の電源を月に一度試験する。';
r = run([P1, P2, P3], [P1, N, P2x, P3]); ok(r.items.length === 2 && r.items.some((x) => x.t === 'ins') && r.items.some((x) => x.t === 'chg'), '追加と書き換えは別々に2件');
// 5) 段落の削除だけ → 1件
r = run([P1, P2, P3], [P1, P3]); ok(r.items.length === 1 && r.items[0].t === 'del', '削除は1件');
// 6) 大きく違う書き換え（同じ文字が7割未満）は元の組のまま：ほどかない
const Q = '架空の監視盤は、月例の報告で異常時の手配を臨時に決めて部品を交換する。';
const r0 = run([P1, P2], [Q, P2], false); r = run([P1, P2], [Q, P2]);
ok(r.items.length === r0.items.length && r.items.map((x) => x.label).join() === r0.items.map((x) => x.label).join(), `大きく違う書き換えの数え方は同じ（${r.items.map((x) => x.label).join('、')}）`);
// 7) reseg を付けない（Word など）ときは、今までと同じ
r = run([P1 + P2, P3], [P1, P2, P3], false); ok(r.items.length === 2, 'Word などでは今までどおり（区切りの違いも出す）');
// 8) （版5.16）よくある言い回しが少し重なるだけの、別の段落の削除は、隣の書き換えとまとめない
const D = '保守担当者は、記録装置の状態を確かめてから予備の電源を月に一度試験する。';
r = run([P1, P2, D, P3], [P1, P2x, P3]); ok(r.items.length === 2 && r.items.some((x) => x.t === 'del'), `書き換えと、言い回しの似た別の段落の削除は2件（${r.items.map((x) => x.label).join('、')}）`);
// 9) （版5.16）移動と、まとめで行の数が変わる所が同じ文書にあっても止まらない（版5.15では止まることがあった）
const M = '巡回担当は、月に一度、架空の配線盤の表示を見ながら記録装置を確かめる。';
let err = null; try { r = run(['Q0。', P1 + P2, 'Q9。', M], [M, 'Q0。', P1, P2, 'Q9。']); } catch (e) { err = e; }
ok(!err && r.items.length === 1 && r.items[0].t === 'mov', `移動とまとめが同じ文書にあっても止まらない（${err ? err.message : r.items.map((x) => x.label).join('、')}）`);
console.log(ng ? `NG ${ng}` : 'all ok'); process.exit(ng ? 1 : 0);

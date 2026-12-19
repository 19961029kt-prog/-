const G = globalThis; require('../src/js/00-core.js'); require('../src/js/10-diff.js'); const Z = G.ZDC;
const A = ['第1条 目的', 'この規程は安全を確保する。', '第2条 定義', '用語は次のとおり。', '第3条 点検', '点検は月1回行う。', '第4条 雑則', 'その他は別に定める。'];
const B = ['第1条 目的', 'この規程は列車の安全を確保する。', '第2条 定義', '第3条 点検', '点検は月2回行う。', '新しい条文を追加する。', '第4条 雑則', 'その他は別に定める。', '用語は次のとおり。'];
const n = Z.normalizer({ ws: true });
const rows = Z.diffBlocks(A.map((s) => ({ key: n(s) })), B.map((s) => ({ key: n(s) })));
for (const r of rows) console.log(r.t, r.a >= 0 ? A[r.a] : '', '|', r.b >= 0 ? B[r.b] : '');
console.log(JSON.stringify(Z.diffText('点検は月1回行う。', '点検は月2回行う。')));
console.log(Z.segsSummary(Z.diffText('この規程は安全を確保する。', 'この規程は列車の安全を確保する。')));
console.log(JSON.stringify(Z.diffText('Speed limit 45 km/h applies', 'Speed limit 50 km/h applies here')));
// big
const big = Array.from({ length: 20000 }, (_, i) => 'line ' + (i % 997) + ' ' + (i * 7 % 13));
const big2 = big.slice(); big2.splice(5000, 3, 'X', 'Y'); big2.splice(15000, 0, 'Z');
console.time('big'); const r2 = Z.diffKeys(big, big2); console.timeEnd('big'); console.log(r2.filter((o) => o[0] !== 'e').length);

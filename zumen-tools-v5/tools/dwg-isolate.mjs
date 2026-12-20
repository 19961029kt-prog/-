// DWG試作の誤検出の切り分け：同じ図形の大事な値を、①元のDXF ②acadrustで読んだDWG ③LibreDWGで読んだDWG で並べる
// 使い方：node tools/dwg-isolate.mjs <元のDXF> <DWG>（LIBREDWG_DIR で対照の読み手の場所を指定）
// ダミーを作る側も確かめるには：tools/dxf2dwg-rs の dxf2dwg --dxf 元.dxf 往復.dxf（DWGを通さずacadrustで読み書き）の結果を、元のDXFと並べる
import fs from 'fs';
const LD = process.env.LIBREDWG_DIR || '/tmp/dwgr/pkg/x/package';   // @mlightcad/libredwg-web を展開した所（対照の読み手）
const { LibreDwg } = await import(LD + '/dist/libredwg-web.js');
const lib = (await LibreDwg.create(LD + '/wasm/')).wasmInstance;
const A = (await WebAssembly.instantiate(fs.readFileSync(new URL('./dwg-wasm-rs/', import.meta.url).pathname + 'target/wasm32-unknown-unknown/release/acadrust_dwg2dxf.wasm'), {})).instance.exports;
const viaLib = (b) => { lib.FS.writeFile('i.dwg', b); lib.dwg_write_dxf('i.dwg', 'o.dxf'); if (!lib.FS.analyzePath('o.dxf', false).exists) return null; const o = lib.FS.readFile('o.dxf'); lib.FS.unlink('o.dxf'); return o; };
const viaA = (b) => { const p = A.alloc(b.length); new Uint8Array(A.memory.buffer, p, b.length).set(b); if (A.convert(p, b.length)) return null; const o = new Uint8Array(A.memory.buffer, A.out_ptr(), A.out_len()).slice(); A.clear(); return o; };
// DXFを「図形ごとの組コードの並び」に
function ents(buf) {
  let s = new TextDecoder().decode(buf); if (s.includes('\uFFFD') || /\$DWGCODEPAGE[\s\S]{0,20}ANSI_932/.test(s)) s = new TextDecoder('shift_jis').decode(buf); const t = s.replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).split(/\r?\n/); const out = []; let cur = null, sec = '';
  for (let i = 0; i + 1 < t.length; i += 2) {
    const c = +t[i].trim(), v = t[i + 1].trim();
    if (c === 0) { if (v === 'SECTION' || v === 'ENDSEC') { cur = null; continue; } cur = { type: v, sec, g: [] }; out.push(cur); continue; }
    if (c === 2 && cur && cur.type === 'SECTION') { sec = v; continue; }
    if (!cur) { if (c === 2) sec = v; continue; }
    cur.g.push([c, v]);
  }
  return out;
}
const get = (e, c) => e.g.filter(([k]) => k === c).map(([, v]) => v);
function show(tag, buf) {
  if (!buf) { console.log(`  ${tag}: 読めなかった`); return; }
  const E = ents(buf), H = new Map(E.map((e) => [get(e, 5)[0], e]));
  const vps = E.filter((e) => e.type === 'VIEWPORT');
  const texts = E.filter((e) => e.type === 'TEXT' && /改訂/.test(get(e, 1)[0] || ''));
  console.log(`  ${tag}: ビューポート ${vps.length}`);
  for (const v of vps) {
    const f = +(get(v, 90)[0] || 0), clip = get(v, 340)[0], ref = clip && H.get(clip);
    console.log(`    VP id69=${get(v, 69)[0] || '-'} 67=${get(v, 67)[0] || '0'} 90=${f}（四角以外の切り抜き=${(f & 65536) ? 'あり' : 'なし'}） 340=${clip || '-'}→${ref ? ref.type + (ref.type === 'LWPOLYLINE' ? '(' + get(ref, 90)[0] + '点)' : '') : '見つからない'}`);
  }
  for (const x of texts) console.log(`    TEXT「${get(x, 1)[0]}」 67(紙の上)=${get(x, 67)[0] || '0'} 330(持ち主)=${get(x, 330)[0] || '-'}→${((o) => o ? o.type + '「' + (get(o, 2)[0] || '') + '」' : '-')(H.get(get(x, 330)[0]))} 区分=${x.sec}`);
}
const [src, dwg] = process.argv.slice(2), b = new Uint8Array(fs.readFileSync(dwg));
console.log(dwg);
show('①元のDXF', fs.readFileSync(src)); show('②acadrustで読む', viaA(b)); show('③LibreDWGで読む', viaLib(b));

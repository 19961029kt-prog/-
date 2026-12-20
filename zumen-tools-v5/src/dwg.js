  // ---------- DWG を読む（版5.8・試作） ----------
  // LibreDWG（GNU の自由ソフトウェア、GPL-3.0）を WebAssembly にした @mlightcad/libredwg-web を同梱し、
  // ブラウザの中で DWG を DXF に変換してから、今までの DXF の比較に流す。ファイルはどこにも送らない。
  // この部品は GPL-3.0 なので、この試作版の HTML は本体（版5.8）と分けて作る（tools/build.mjs を DWG=1 で動かす）
  window.ZDC_DWG = (() => {
    let mod = null;
    const VER = { AC1012: 'AutoCAD R13形式', AC1014: 'AutoCAD R14形式', AC1015: 'AutoCAD 2000形式', AC1018: 'AutoCAD 2004形式', AC1021: 'AutoCAD 2007形式', AC1024: 'AutoCAD 2010形式', AC1027: 'AutoCAD 2013形式', AC1032: 'AutoCAD 2018形式' };
    async function load() {
      if (mod) return mod;
      const b64 = window.__LIBREDWG_WASM_B64, bin = new Uint8Array(b64.length * 3 / 4 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0));
      { const raw = atob(b64); for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i); }
      mod = await window.__libredwgCreate({ wasmBinary: bin, print() {}, printErr() {} });
      return mod;
    }
    // 戻り値：{ dxf: Uint8Array, err: LibreDWG の番号（0＝問題なし、128 未満は注意）, ver, verName }。変換できなければ null
    async function toDxf(bytes) {
      const M = await load(), ver = String.fromCharCode(...bytes.slice(0, 6));
      const ex = (f) => M.FS.analyzePath(f, false).exists, rm = (f) => { if (ex(f)) M.FS.unlink(f); };
      rm('in.dwg'); rm('out.dxf');
      M.FS.writeFile('in.dwg', bytes);
      let err = 0, out = null;
      try { err = M.dwg_write_dxf('in.dwg', 'out.dxf'); if (ex('out.dxf')) out = M.FS.readFile('out.dxf'); }
      catch (e) { out = null; }
      finally { rm('in.dwg'); rm('out.dxf'); }
      if (!out || out.length < 100 || err >= 128) return null;
      return { dxf: out, err, ver, verName: VER[ver] || ver, lib: 'LibreDWG' };
    }
    return { toDxf, VER, lib: 'LibreDWG' };
  })();

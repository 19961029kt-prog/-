  // ---------- DWG を読む（版5.9・試作：acadrust） ----------
  // acadrust（Rust のライブラリ、MPL-2.0）を WebAssembly にした部品（tools/dwg-wasm-rs）を同梱し、
  // ブラウザの中で DWG を DXF に変換してから、今までの DXF の比較に流す。ファイルはどこにも送らない。
  // 本体（版5.9）には入れず、別のファイルの試作版だけに入れる（tools/build.mjs を DWG=acadrust で動かす）
  window.ZDC_DWG = (() => {
    let A = null;
    const VER = { AC1012: 'AutoCAD R13形式', AC1014: 'AutoCAD R14形式', AC1015: 'AutoCAD 2000形式', AC1018: 'AutoCAD 2004形式', AC1021: 'AutoCAD 2007形式', AC1024: 'AutoCAD 2010形式', AC1027: 'AutoCAD 2013形式', AC1032: 'AutoCAD 2018形式' };
    async function load() {
      if (A) return A;
      const b64 = window.__ACADRUST_WASM_B64, raw = atob(b64), bin = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
      const { instance } = await WebAssembly.instantiate(bin, {});
      return (A = instance.exports);
    }
    // 戻り値：{ dxf: Uint8Array, err: 0, ver, verName, lib }。変換できなければ null
    async function toDxf(bytes) {
      const ver = String.fromCharCode(...bytes.slice(0, 6));
      try {
        const X = await load(), p = X.alloc(bytes.length);
        new Uint8Array(X.memory.buffer, p, bytes.length).set(bytes);
        const r = X.convert(p, bytes.length);
        if (r !== 0) return null;
        const out = new Uint8Array(X.memory.buffer, X.out_ptr(), X.out_len()).slice(); X.clear();
        if (out.length < 100) return null;
        return { dxf: out, err: 0, ver, verName: VER[ver] || ver, lib: 'acadrust' };
      } catch (e) { A = null; return null; }   // 途中で止まったら、次は作り直す
    }
    return { toDxf, VER, lib: 'acadrust' };
  })();

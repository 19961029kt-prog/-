// Excel（.xlsx / .xlsm）と CSV の読み取り：シートごとのセルの値と数式
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};

  // 列番号 ⇔ 列名
  Z.colName = (c) => { let s = ''; c++; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
  Z.colIndex = (s) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const parseRef = (r) => { const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(r || ''); return m ? { c: Z.colIndex(m[1]), r: +m[2] - 1 } : null; };
  Z.parseRef = parseRef;

  // 共有数式：基準の数式の相対参照を、ずれた分だけ動かす
  function shiftFormula(f, dr, dc) {
    if (!dr && !dc) return f;
    let out = '', i = 0;
    while (i < f.length) {
      if (f[i] === '"') { const j = f.indexOf('"', i + 1); const e = j < 0 ? f.length : j + 1; out += f.slice(i, e); i = e; continue; }
      if (f[i] === "'") { const j = f.indexOf("'", i + 1); const e = j < 0 ? f.length : j + 1; out += f.slice(i, e); i = e; continue; }
      const m = /^(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/.exec(f.slice(i));
      const prev = i ? f[i - 1] : '';
      if (m && !/[A-Za-z0-9_.]/.test(prev)) {
        const c = m[1] ? Z.colIndex(m[2]) : Z.colIndex(m[2]) + dc, r = m[3] ? +m[4] : +m[4] + dr;
        out += m[1] + Z.colName(Math.max(0, c)) + m[3] + Math.max(1, r); i += m[0].length; continue;
      }
      out += f[i++];
    }
    return out;
  }
  Z.shiftFormula = shiftFormula;
  // 比べる用：参照を「そのセルから何行・何列離れているか」に直す（行の挿入でずれただけの数式を同じとみなす）
  Z.relFormula = (f, r0, c0) => {
    if (!f) return '';
    let out = '', i = 0;
    while (i < f.length) {
      if (f[i] === '"') { const j = f.indexOf('"', i + 1); const e = j < 0 ? f.length : j + 1; out += f.slice(i, e); i = e; continue; }
      if (f[i] === "'") { const j = f.indexOf("'", i + 1); const e = j < 0 ? f.length : j + 1; out += f.slice(i, e); i = e; continue; }
      const m = /^(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/.exec(f.slice(i));
      const prev = i ? f[i - 1] : '';
      if (m && !/[A-Za-z0-9_.]/.test(prev)) {
        const c = Z.colIndex(m[2]), r = +m[4] - 1;
        out += 'R' + (m[3] ? r + 1 : '[' + (r - r0) + ']') + 'C' + (m[1] ? c + 1 : '[' + (c - c0) + ']'); i += m[0].length; continue;
      }
      out += f[i++];
    }
    return out;
  };

  // 版5.21→5.22：旧の数式の列の参照を、列の対応（旧の列 → 新の列）で新の位置に読み替える。列を足したり消したりして参照の列名だけが変わった数式を「同じ」とみなすため。
  //   self＝このシートの対応（シート名なしの参照）、bySheet＝シート名 → 対応（「シート名!A1」の参照）。対応は Map（旧の列の番号 → 新の列の番号、消えた列は -1）。対応のない参照はそのまま
  Z.mapFormulaCols = (f, self, bySheet) => {
    if (!f || (!self && !(bySheet && bySheet.size))) return f;
    const look = (ctx) => (ctx == null ? self : bySheet ? bySheet.get(ctx) : null);
    const mc = (mp, letters) => { if (!mp) return letters; const k = mp.get(Z.colIndex(letters)); return k === undefined ? letters : k < 0 ? '#DEL' + letters : Z.colName(k); };
    let out = '', i = 0, ctx = null;
    const idc = /[A-Za-z0-9_.]/;
    while (i < f.length) {
      const rest = f.slice(i), prev = i ? f[i - 1] : '';
      if (f[i] === '"') { const j = f.indexOf('"', i + 1); const e = j < 0 ? f.length : j + 1; out += f.slice(i, e); i = e; ctx = null; continue; }
      let m = /^'((?:[^']|'')+)'!/.exec(rest) || (!idc.test(prev) && !/[^\x00-\x7f]/.test(prev) ? /^([^\s!"'(),:;=+\-*/&<>^%{}\[\]]+)!/.exec(rest) : null);
      if (m) { out += m[0]; ctx = m[1].replace(/''/g, "'"); i += m[0].length; continue; }
      if (!idc.test(prev)) {
        m = /^(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/.exec(rest);
        if (m) { out += m[1] + mc(look(ctx), m[2]) + m[3] + m[4]; i += m[0].length; if (f[i] !== ':') ctx = null; continue; }
        m = /^(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})(?![A-Za-z0-9_(])/.exec(rest);
        if (m) { const mp = look(ctx); out += m[1] + mc(mp, m[2]) + ':' + m[3] + mc(mp, m[4]); i += m[0].length; ctx = null; continue; }
      }
      if (f[i] !== ':') ctx = null;
      out += f[i++];
    }
    return out;
  };

  // 日付の表示形式かどうか
  const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
  const isDateFmt = (code) => { const s = String(code || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return /[ymdhs年月日]/i.test(s) && !/[#0]/.test(s.replace(/[ymdhs]/gi, '')); };
  const fmtNum = (v) => {
    const n = Number(v); if (!Number.isFinite(n)) return String(v);
    if (Number.isInteger(n)) return String(n);
    return String(Number(n.toPrecision(15)));
  };
  const serialToDate = (v, d1904) => {
    const n = Number(v); if (!Number.isFinite(n)) return String(v);
    const ms = Math.round(((d1904 ? n + 1462 : n) - 25569) * 86400000);
    const d = new Date(ms), p = (x) => String(x).padStart(2, '0');
    const date = `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}`;
    const t = n % 1; if (Math.abs(t) < 1e-9) return date;
    const tm = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}${d.getUTCSeconds() ? ':' + p(d.getUTCSeconds()) : ''}`;
    return n < 1 ? tm : `${date} ${tm}`;
  };

  Z.parseXlsx = (u8, name) => {
    if (/\.(csv|txt|tsv)$/i.test(name || '')) return Z.parseCsvBook(u8, name);
    if (u8[0] === 0xd0 && u8[1] === 0xcf) throw Z.userError('古い形式のExcel（.xls）は読めません。Excelで開いて「名前を付けて保存」→「Excel ブック (*.xlsx)」で保存し直してから選んでください。');
    const zip = Z.unzip(u8);
    const wbPath = 'xl/workbook.xml';
    if (!zip.has(wbPath)) throw Z.userError('Excelのブック（.xlsx）として読めませんでした。');
    const wb = Z.parseXml(zip.text(wbPath));
    const rels = Z.readRels(zip, wbPath);
    const d1904 = /1|true/.test(Z.attr(Z.all(wb, 'workbookPr')[0], 'date1904') || '');
    // 共有文字列（ふりがなは除く）
    const sst = [];
    const ssRel = Object.values(rels).find((r) => r.type === 'sharedStrings');
    const ssx = zip.text(ssRel ? ssRel.target : 'xl/sharedStrings.xml');
    if (ssx) for (const si of Z.all(Z.parseXml(ssx), 'si')) {
      let s = '';
      for (const x of si.c) { if (typeof x !== 'object') continue; if (x.n === 't') s += Z.textOf(x); else if (x.n === 'r') s += Z.textOf(Z.kid(x, 't')); }
      sst.push(s);
    }
    // 表示形式
    const fmtCodes = {}, xfFmt = [];
    const stRel = Object.values(rels).find((r) => r.type === 'styles');
    const stx = zip.text(stRel ? stRel.target : 'xl/styles.xml');
    if (stx) {
      const st = Z.parseXml(stx);
      for (const f of Z.all(st, 'numFmt')) fmtCodes[Z.attr(f, 'numFmtId')] = Z.attr(f, 'formatCode');
      const cx = Z.all(st, 'cellXfs')[0];
      for (const xf of Z.kids(cx, 'xf')) xfFmt.push(+Z.attr(xf, 'numFmtId') || 0);
    }
    const isDateStyle = (s) => { const id = xfFmt[s]; if (id == null) return false; return DATE_IDS.has(id) || (fmtCodes[id] != null && isDateFmt(fmtCodes[id])); };

    const sheets = [];
    for (const sh of Z.all(wb, 'sheet')) {
      const name = Z.attr(sh, 'name'), rid = Z.rid(sh), state = Z.attr(sh, 'state') || 'visible';
      const r = rels[rid];
      if (!r || !zip.has(r.target)) { sheets.push({ name, hidden: state !== 'visible', kind: r ? r.type : '', cells: new Map(), nRows: 0, nCols: 0, note: 'グラフシートなど、セルのないシート' }); continue; }
      sheets.push(readSheet(zip.text(r.target), name, state !== 'visible'));
    }
    return { type: 'xlsx', sheets };

    function readSheet(xml, name, hidden) {
      const cells = new Map(); // key 'r,c' → { v: 表示値, f: 数式 }
      let nRows = 0, nCols = 0;
      const shared = {};
      // 大きいシートでも速いように、行・セルは正規表現で読む
      const reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      const attr = (s, n) => { const m = new RegExp('\\b' + n + '="([^"]*)"').exec(s); return m ? m[1] : null; };
      let m, autoR = 0, autoC = 0, lastRow = -1;
      const reRow = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
      let rm;
      while ((rm = reRow.exec(xml))) {
        const rr = attr(rm[1], 'r'); const rowIdx = rr ? +rr - 1 : lastRow + 1; lastRow = rowIdx; autoC = 0;
        const inner = rm[2] || '';
        reC.lastIndex = 0;
        while ((m = reC.exec(inner))) {
          const a = m[1], body = m[2] || '';
          const ref = attr(a, 'r');
          let pos = ref ? parseRef(ref) : { r: rowIdx, c: autoC };
          if (!pos) pos = { r: rowIdx, c: autoC };
          autoC = pos.c + 1;
          const t = attr(a, 't'), s = +(attr(a, 's') || 0);
          const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
          let v = vm ? Z.decodeEnt(vm[1]) : '';
          const fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(body);
          let f = '';
          if (fm) {
            const ft = attr(fm[1], 't'), si = attr(fm[1], 'si');
            f = fm[2] ? Z.decodeEnt(fm[2]) : '';
            if (ft === 'shared' && si != null) {
              if (f) shared[si] = { f, r: pos.r, c: pos.c };
              else if (shared[si]) f = shiftFormula(shared[si].f, pos.r - shared[si].r, pos.c - shared[si].c);
            }
          }
          if (t === 's') v = sst[+v] != null ? sst[+v] : '';
          else if (t === 'inlineStr') v = (body.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((x) => Z.decodeEnt(x.replace(/<[^>]+>/g, ''))).join('');
          else if (t === 'b') v = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : v;
          else if (t === 'str' || t === 'e') { /* そのまま */ }
          else if (v !== '') v = isDateStyle(s) ? serialToDate(v, d1904) : fmtNum(v);
          if (v === '' && !f) continue;
          cells.set(pos.r + ',' + pos.c, { v, f: f ? '=' + f : '' });
          if (pos.r + 1 > nRows) nRows = pos.r + 1; if (pos.c + 1 > nCols) nCols = pos.c + 1;
        }
      }
      return { name, hidden, cells, nRows, nCols };
    }
  };

  // CSV を1シートのブックとして読む
  Z.parseCsvBook = (u8, name) => {
    const text = Z.decodeText(u8);
    const tab = /\.tsv$/i.test(name) || (!/,/.test(text.split('\n')[0]) && /\t/.test(text.split('\n')[0]));
    const sep = tab ? '\t' : ',';
    const cells = new Map(); let r = 0, c = 0, cur = '', q = false, nCols = 0, nRows = 0;
    const put = () => { if (cur !== '') { cells.set(r + ',' + c, { v: cur, f: '' }); nRows = Math.max(nRows, r + 1); nCols = Math.max(nCols, c + 1); } cur = ''; };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
      if (ch === '"') q = true;
      else if (ch === sep) { put(); c++; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; put(); r++; c = 0; }
      else cur += ch;
    }
    put();
    return { type: 'xlsx', csv: true, sheets: [{ name: 'CSV', hidden: false, cells, nRows, nCols }] };
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

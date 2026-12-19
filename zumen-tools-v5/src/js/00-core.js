// 差分チェッカー 版5：共通の道具（画面に依らない部分）。ブラウザでも Node（確認用）でも動く。
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};

  // ---------- 文字まわり ----------
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  Z.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  Z.clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  Z.isWs = (c) => /\s/.test(c);
  // 比べるときの文字の正規化（画面には元の文字を出す）
  Z.normalizer = (o) => {
    o = o || {};
    return (s) => {
      s = String(s || '');
      if (o.width) s = s.normalize('NFKC');
      if (o.ws) s = s.replace(/[\s\u3000]+/g, '');
      else s = s.replace(/[\t\u3000 ]+/g, ' ').trim();
      if (o.caseI) s = s.toLowerCase();
      return s;
    };
  };

  // ---------- ハッシュ（画像の差し替えの見分けなど） ----------
  Z.hashBytes = (u8) => {
    let h1 = 0x811c9dc5, h2 = 0x01000193 ^ u8.length;
    for (let i = 0; i < u8.length; i++) { h1 = Math.imul(h1 ^ u8[i], 16777619); h2 = Math.imul(h2 + u8[i], 2246822519) ^ (h2 >>> 13); }
    return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 10);
  };
  Z.hashStr = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  // ---------- ZIP（Word・Excel・PowerPoint の中身） ----------
  Z.unzip = (u8) => {
    const fflate = G.fflate || (typeof require === 'function' ? require('fflate') : null);
    if (!fflate) throw new Error('ZIPを開く部品がありません');
    let files;
    try { files = fflate.unzipSync(u8); }
    catch (e) { throw Z.userError('中身を読めませんでした。ファイルが壊れているか、パスワード付きの可能性があります。'); }
    const td = new TextDecoder('utf-8');
    return {
      names: Object.keys(files),
      has: (p) => !!files[p],
      bytes: (p) => files[p] || null,
      text: (p) => (files[p] ? td.decode(files[p]) : null),
    };
  };
  Z.userError = (msg) => { const e = new Error(msg); e.user = true; return e; };

  // ---------- 小さな XML 読み取り（名前空間の接頭辞は外して扱う） ----------
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decodeEnt = (s) => s.indexOf('&') < 0 ? s : s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENT[e] != null ? ENT[e] : m;
  });
  Z.decodeEnt = decodeEnt;
  const local = (n) => { const i = n.indexOf(':'); return i < 0 ? n : n.slice(i + 1); };
  // 要素 = { n: 接頭辞なしの名前, q: 元の名前, a: 属性, c: 子（要素または文字列）, p: 親 }
  Z.parseXml = (xml) => {
    const root = { n: '#root', q: '#root', a: {}, c: [], p: null };
    let cur = root;
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    const ar = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(xml))) {
      if (m[6] != null) { if (cur !== root) cur.c.push(decodeEnt(m[6])); }
      else if (m[3]) {
        const a = {}; let am; ar.lastIndex = 0;
        if (m[4]) while ((am = ar.exec(m[4]))) a[am[1]] = decodeEnt(am[3] != null ? am[3] : am[4]);
        const el = { n: local(m[3]), q: m[3], a, c: [], p: cur };
        cur.c.push(el);
        if (!m[5]) cur = el;
      } else if (m[2]) { if (cur.p) cur = cur.p; }
      else if (m[1] != null) { if (cur !== root) cur.c.push(m[1]); }
    }
    return root;
  };
  // 子要素をたどる道具
  Z.kids = (el, name) => (el ? el.c.filter((x) => typeof x === 'object' && (!name || x.n === name)) : []);
  Z.kid = (el, name) => { if (!el) return null; for (const x of el.c) if (typeof x === 'object' && x.n === name) return x; return null; };
  Z.path = (el, ...names) => { for (const n of names) { el = Z.kid(el, n); if (!el) return null; } return el; };
  Z.all = (el, name, out) => { out = out || []; if (!el) return out; for (const x of el.c) if (typeof x === 'object') { if (x.n === name) out.push(x); Z.all(x, name, out); } return out; };
  Z.textOf = (el) => { if (!el) return ''; let s = ''; for (const x of el.c) s += typeof x === 'string' ? x : Z.textOf(x); return s; };
  // r:id のように接頭辞つきの属性（同じ名前の接頭辞なし属性より優先）
  Z.rid = (el) => { if (!el) return undefined; for (const k in el.a) if (k.indexOf(':') > 0 && local(k) === 'id') return el.a[k]; return undefined; };
  Z.attr = (el, name) => { if (!el) return undefined; if (el.a[name] != null) return el.a[name]; for (const k in el.a) if (local(k) === name) return el.a[k]; return undefined; };

  // OOXML の関係ファイル（*.rels）→ { rId: { target: 絶対パス, type } }
  Z.readRels = (zip, partPath) => {
    const dir = partPath.replace(/[^/]*$/, ''), base = partPath.slice(dir.length);
    const x = zip.text(`${dir}_rels/${base}.rels`);
    const out = {};
    if (!x) return out;
    for (const r of Z.all(Z.parseXml(x), 'Relationship')) {
      const t = r.a.Target || '';
      out[r.a.Id] = { type: (r.a.Type || '').replace(/.*\//, ''), external: r.a.TargetMode === 'External', target: r.a.TargetMode === 'External' ? t : Z.resolvePath(dir, t) };
    }
    return out;
  };
  Z.resolvePath = (dir, t) => {
    const parts = (t.startsWith('/') ? t.slice(1) : dir + t).split('/'), out = [];
    for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.' && p !== '') out.push(p); }
    return out.join('/');
  };

  // ---------- CSV ----------
  Z.csv = (rows) => '\ufeff' + rows.map((r) => r.map((v) => {
    v = v == null ? '' : String(v);
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(',')).join('\r\n');

  // 文字コードを推定して読む（CSV 用：UTF-8 でなければ Shift_JIS とみなす）
  Z.decodeText = (u8) => {
    if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return new TextDecoder('utf-8').decode(u8.subarray(3));
    if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch (e) { try { return new TextDecoder('shift_jis').decode(u8); } catch (e2) { return new TextDecoder('utf-8').decode(u8); } }
  };

  Z.fmtDate = (d) => {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  Z.baseName = (n) => String(n || '').replace(/\.[^.]+$/, '');
  Z.extOf = (n) => { const m = /\.([^.]+)$/.exec(String(n || '')); return m ? m[1].toLowerCase() : ''; };
  // 長い処理の途中で画面を止めないための一休み
  Z.yieldUi = () => new Promise((r) => setTimeout(r, 0));

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

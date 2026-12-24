// 版5.40：Wordの比較結果を「現改比較表」と「見え消し」にする（画面・Word・PDF）
//   比べ方・件数・一覧（CSV）は変えない。比べた結果（res.rows）をもとに、見せ方と書き出しだけをつくる
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const W = Z.wordOut = {};
  const esc = (s) => Z.esc(s);

  // ---------- 文字の印（足した＝ins、消した＝del、そのまま＝eq） ----------
  //   画面の比較と同じ空白・全角半角の扱いで比べる。eq は { o: 旧の文字, n: 新の文字 } を持つ（空白だけの違いは片方が空）
  //   文中の番号：かっこ付きの数字・カナ・英字、丸数字、第ｎ条・項・号・章・節（の2 も）
  W.RE_NO = /([（(](?:[0-9０-９]{1,3}|[ア-ンｱ-ﾝ]|[a-zA-Zａ-ｚＡ-Ｚ])[）)]|[①-⑳]|第[0-9０-９一二三四五六七八九十百千]+[条項号章節款編](?:の[0-9０-９一二三四五六七八九十]+)?)/;
  //   段落の先頭だけの番号：「1.」「２．」、空白が続く「ア」「イ」「2」（項の番号）
  W.RE_LEAD = /^([\s\u3000]*)([0-9０-９]{1,3}[.．]|[ア-ン](?=[\s\u3000])|[0-9０-９]{1,3}(?=[\s\u3000]))/;
  W.isNo = (t) => { const s = String(t || '').trim(); return !!s && (new RegExp('^' + W.RE_NO.source + '$').test(s) || /^([0-9０-９]{1,3}[.．]|[ア-ン]|[0-9０-９]{1,3})$/.test(s)); };
  W.marks = (oldS, newS, opt) => {
    const n = Z.normalizer(opt), tn = (t) => (/^[\s\u3000]+$/.test(t) ? (opt.ws ? '' : ' ') : n(t));
    // 画像の印と、番号（（1）、（ア）、①、第7条、先頭の「1.」など）は1つのまとまりにして、変わったときは丸ごと消して丸ごと足す
    const tok = (x) => String(x || '').split(/(［画像[^］]*］)/).flatMap((y, i) => {
      if (i % 2) return [y];
      if (!y) return [];
      const out = []; let rest = y;
      if (i === 0) { const m = W.RE_LEAD.exec(rest); if (m) { if (m[1]) out.push(...Z.tokenize(m[1])); out.push(m[2]); rest = rest.slice(m[0].length); } }
      rest.split(W.RE_NO).forEach((z, j) => { if (j % 2) out.push(z); else if (z) out.push(...Z.tokenize(z)); });
      return out;
    });
    const ta = tok(oldS), tb = tok(newS);
    const ka = ta.map(tn), kb = tb.map(tn);
    const raw = [];
    for (const [o, i, j] of Z.diffKeys(ka, kb)) {
      if (o === 'e') raw.push({ t: 'eq', o: ta[i], n: tb[j] });
      else if (o === 'd') raw.push(ka[i] === '' ? { t: 'eq', o: ta[i], n: '' } : { t: 'del', o: ta[i] });
      else raw.push(kb[j] === '' ? { t: 'eq', o: '', n: tb[j] } : { t: 'ins', n: tb[j] });
    }
    // 画面と同じに、変更にはさまれた1文字だけの一致は変更にまとめ、消した文字を先に置く
    const out = [];
    for (let k = 0; k < raw.length; k++) {
      const s = raw[k];
      if (s.t === 'eq' && s.n.length <= 1 && s.o === s.n && /\S/.test(s.n) && k > 0 && k < raw.length - 1 && raw[k - 1].t !== 'eq' && raw[k + 1].t !== 'eq') { out.push({ t: 'del', o: s.o }, { t: 'ins', n: s.n }); continue; }
      out.push(s);
    }
    const res = [];
    for (let k = 0; k < out.length; k++) {
      if (out[k].t === 'eq') { const l = res[res.length - 1]; if (l && l.t === 'eq') { l.o += out[k].o; l.n += out[k].n; } else res.push({ t: 'eq', o: out[k].o, n: out[k].n }); continue; }
      let d = '', a = '';
      while (k < out.length && out[k].t !== 'eq') { if (out[k].t === 'del') d += out[k].o; else a += out[k].n; k++; }
      k--;
      if (d) res.push({ t: 'del', o: d }); if (a) res.push({ t: 'ins', n: a });
    }
    return res;
  };
  // 改正の側の文字の並び（消した文字も入れる）：[{ s, k: ''|'ins'|'del' }]
  const IMG = /［画像[^］]*］/g;
  W.showText = (s) => s.replace(IMG, '［図］');
  const newRuns = (m) => m.map((x) => x.t === 'eq' ? { s: x.n, k: '' } : x.t === 'ins' ? { s: x.n, k: 'ins' } : { s: x.o, k: 'del' }).filter((x) => x.s);
  const plain = (s) => (s ? [{ s, k: '' }] : []);
  const all = (s, k) => (s ? [{ s, k }] : []);

  // ---------- 段落の形（字下げ・そろえ方・文字の大きさ）----------
  const tw = (v) => (v == null || v === '' ? null : +v);
  function paraForm(blk, doc) { const x = blk && blk._x; return paraFormEl(x && x.el && x.el.n === 'p' ? x.el : null, doc); }
  // 段落の要素から：字下げ・そろえ方・文字の大きさ・行の間（スタイルと文書の既定から受け継ぐ値も見る）
  function paraFormEl(el, doc) {
    const f = { left: 0, first: 0, jc: '', sz: 0, b: false, lc: null, sp: {}, snap: true, grid: doc && doc.grid };
    if (!el) { f.sz = (doc && doc.defStyle && doc.defStyle.sz) || (doc && doc.defSz) || 0; f.sp = { ...((doc && doc.defSp) || {}), ...((doc && doc.defStyle && doc.defStyle.sp) || {}) }; return f; }
    const ppr = Z.kid(el, 'pPr');
    const sid = Z.attr(Z.kid(ppr, 'pStyle'), 'val');
    const st = (doc && doc.styleInd && (doc.styleInd[sid] || doc.defStyle)) || null;
    const ind = Z.kid(ppr, 'ind') || (st && st.ind) || null;
    if (ind) {
      const g = (k) => tw(Z.attr(ind, k));
      f.left = g('left') ?? g('start') ?? 0;
      if (g('hanging') != null) f.first = -g('hanging'); else if (g('firstLine') != null) f.first = g('firstLine');
      const lc = g('leftChars') ?? g('startChars'), hc = g('hangingChars'), fc = g('firstLineChars');
      if (lc != null || hc != null || fc != null) f.lc = { left: lc, hang: hc, first: fc };
      f.indEl = ind;
    }
    const jc = Z.attr(Z.kid(ppr, 'jc'), 'val') || (st && st.jc) || '';
    f.jc = jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : '';
    // 行の間：文書の既定 → スタイル（basedOn を含む）→ 段落の直の指定
    f.sp = { ...((doc && doc.defSp) || {}), ...((st && st.sp) || {}), ...spOf(Z.kid(ppr, 'spacing')) };
    const sg = Z.kid(ppr, 'snapToGrid'); f.snap = sg ? !/^(0|false|off)$/.test(Z.attr(sg, 'val') || '') : !(st && st.snap === false);
    // 文字の大きさ：文字の直の指定 → 文字のスタイル → 段落のスタイル → 文書の既定。いちばん大きい字も覚える（行の高さに使う）
    const runSz = (r) => { const v = Z.attr(Z.path(r, 'rPr', 'sz'), 'val'); if (v) return +v / 2; const cs = Z.attr(Z.path(r, 'rPr', 'rStyle'), 'val'); const c = cs && doc && doc.styleInd && doc.styleInd[cs]; return (c && c.sz) || (st && st.sz) || (doc && doc.defSz) || 0; };
    const trs = Z.all(el, 'r').filter((r) => Z.kid(r, 't') && Z.textOf(Z.kid(r, 't')).trim());
    const r1 = trs[0];
    f.sz = r1 ? runSz(r1) : (st && st.sz) || (doc && doc.defSz) || 0;
    f.maxSz = trs.reduce((m, r) => Math.max(m, runSz(r)), f.sz); f.runSz = runSz;
    f.b = !!(r1 && Z.path(r1, 'rPr', 'b') && Z.attr(Z.path(r1, 'rPr', 'b'), 'val') !== '0') || !!(st && st.b);
    return f;
  }
  W.paraFormEl = paraFormEl;
  const spOf = (e) => { const o = {}; if (!e) return o; for (const k of ['line', 'lineRule', 'before', 'after', 'beforeLines', 'afterLines']) { const v = Z.attr(e, k); if (v != null) o[k] = k === 'lineRule' ? v : +v; } return o; };
  // 1行の高さ（pt）。size：その段落を描く字の大きさ。元の文書の行の間（倍数・固定値・最小値・行グリッド）にそう
  //   字の上下が欠けたり、行が重なったりしないよう、字の大きさの 1.1 倍より狭くはしない
  const NAT = 1.3;   // 「1行」の高さの目安（字の大きさに対して）
  W.lineH = (f, size) => {
    const sp = f.sp || {}, nat = size * NAT, rule = sp.lineRule || 'auto';
    let h;
    if (rule === 'exact' && sp.line) h = sp.line / 20;
    else if (rule === 'atLeast' && sp.line) h = Math.max(sp.line / 20, nat);
    else {
      const mult = sp.line ? sp.line / 240 : 1, g = f.grid;
      if (g && g.pitch && f.snap) h = g.pitch * mult * Math.max(1, Math.ceil(nat / g.pitch - 0.05)); else h = nat * mult;
    }
    return Math.max(h, size * 1.1);
  };
  // 段落の前と後の空き（pt）
  W.paraGap = (f, size) => {
    const sp = f.sp || {}, unit = (f.grid && f.grid.pitch) || size * NAT;
    const b = sp.beforeLines != null ? sp.beforeLines / 100 * unit : (sp.before || 0) / 20;
    const a = sp.afterLines != null ? sp.afterLines / 100 * unit : (sp.after || 0) / 20;
    return { before: Math.min(b, 72), after: Math.min(a, 72) };
  };
  // 字下げを文字の大きさ（pt）で：左・1行目（ぶら下げは負）
  W.indentPt = (f, sz) => {
    if (f.lc) {
      const left = f.lc.left != null ? f.lc.left / 100 * sz : f.left / 20;
      const first = f.lc.hang != null ? -f.lc.hang / 100 * sz : f.lc.first != null ? f.lc.first / 100 * sz : f.first / 20;
      return { left, first };
    }
    return { left: f.left / 20, first: f.first / 20 };
  };

  // ---------- 比べた結果を、並べる単位（エントリ）にする ----------
  //   { side: 'a'|'b'|'ab', t, a, b, oldRuns, newRuns, oldCells, newCells, item, row }
  const isRow = (b) => b && b.kind === 'row';
  const tableKey = (b) => { if (!b || b.kind !== 'row') return null; const m = /^(.*表\d+)・/.exec(b.loc); return m ? m[1] : b.loc; };
  function cellMarks(ca, cb, opt) {   // 表の行：列ごとに比べる。列の数が違うときは、多い分の列を足した（消した）列として後ろに並べる
    const k = Math.min(ca.length, cb.length), n = [];
    for (let i = 0; i < k; i++) n.push(newRuns(W.marks(ca[i], cb[i], opt)));
    for (let i = k; i < cb.length; i++) n.push(all(cb[i], 'ins'));
    for (let i = k; i < ca.length; i++) n.push(all(ca[i], 'del'));
    return { o: ca.map(plain), n, swap: ca.length !== cb.length };
  }
  W.entries = (res, A, B, opt) => {
    const out = [];
    for (const r of res.rows) {
      const a = r.a >= 0 ? A[r.a] : null, b = r.b >= 0 ? B[r.b] : null, it = r.item || null;
      const e = { t: r.t, a, b, item: it, row: r };
      if (r.t === 'eq' || r.t === 'seg') {
        e.oldRuns = plain(a.text); e.newRuns = plain(b.text);
        if (isRow(a) || isRow(b)) { e.oldCells = (a.cells || [a.text]).map(plain); e.newCells = (b.cells || [b.text]).map(plain); }
      } else if (r.t === 'chg') {
        e.m = W.marks(a.text, b.text, opt);
        e.oldRuns = plain(a.text); e.newRuns = newRuns(e.m);
        if (isRow(a) && isRow(b)) { const c = cellMarks(a.cells, b.cells, opt); e.oldCells = c.o; e.newCells = c.n; if (c.swap) e.mkRows = [a.cells.map((x) => all(x, 'del')), b.cells.map((x) => all(x, 'ins'))]; }
      } else if (r.t === 'ins' || (r.t === 'mov' && b)) {
        e.t = r.t === 'mov' ? 'movin' : 'ins';
        e.oldRuns = []; e.newRuns = all(b.text, 'ins');
        if (isRow(b)) { e.oldCells = b.cells.map(() => []); e.newCells = b.cells.map((c) => all(c, 'ins')); }
      } else if (r.t === 'del' || (r.t === 'mov' && a)) {
        e.t = r.t === 'mov' ? 'movout' : 'del';
        e.oldRuns = plain(a.text); e.newRuns = all(a.text, 'del');
        if (isRow(a)) { e.oldCells = a.cells.map(plain); e.newCells = a.cells.map((c) => all(c, 'del')); }
      }
      e.changed = r.t !== 'eq' && r.t !== 'seg';
      out.push(e);
    }
    return out;
  };

  // ---------- （略）のまとめ ----------
  const NUM = '[0-9０-９一二三四五六七八九十百千]+';
  const reArt = new RegExp(`^[\\s\\u3000]*(第${NUM}条(?:の${NUM})*)`), reCap = /^[\s\u3000]*[（(][^（）()]{1,40}[）)][\s\u3000]*$/, reChap = new RegExp(`^[\\s\\u3000]*(第${NUM}[編章節款]|附[\\s\\u3000]*則)`);
  const txt = (e) => (e.b || e.a || {}).text || '';
  //   条の形の文書：変わらない条は「見出し（かっこ）」と「第ｎ条　～（略）～」だけにする。条の形でない文書：変わらない段落が2つ以上続く所を「～（略）～」1行にする
  // 条の形の文書か（本文に「第ｎ条」で始まる段落が2つ以上）
  W.isArticleDoc = (ma, mb) => [mb, ma].some((m) => m && m.blocks && m.blocks.filter((b) => b.kind !== 'row' && (!b._x || b._x.part === 'word/document.xml') && reArt.test(b.text)).length >= 2);
  W.fold = (E) => {
    const isArt = (e) => reArt.test(txt(e)), arts = E.filter(isArt).length;
    const out = [];
    if (arts >= 2) {
      // 単位に分ける：章・附則、条（直前のかっこの見出しを含む）、それ以外（前の単位に付く）
      const units = []; let cur = null;
      E.forEach((e, k) => {
        const s = txt(e), next = E[k + 1];
        const startArt = isArt(e) && !(cur && cur.cap && cur.items.length === 1 && !cur.art);
        if (reChap.test(s) || (reCap.test(s) && next && isArt(next)) || startArt) { cur = { items: [], cap: reCap.test(s) && !isArt(e), art: null, chap: reChap.test(s) }; units.push(cur); }
        if (!cur) { cur = { items: [], cap: false, art: null }; units.push(cur); }
        cur.items.push(e); if (isArt(e) && !cur.art) cur.art = e;
        if (cur.chap) cur = null;
      });
      for (const u of units) {
        if (!u.art || u.items.some((e) => e.changed)) { out.push(...u.items); continue; }
        for (const e of u.items) {
          if (e === u.art) { const num = reArt.exec(txt(e))[1]; out.push({ t: 'omit', a: e.a, b: e.b, oldRuns: plain(`${num}　～（略）～`), newRuns: plain(`${num}　～（略）～`), changed: false, omitOf: u.items.length }); break; }
          out.push(e);
        }
      }
      return out;
    }
    // 変わった行のある表は、表のまとまりごと残す（見出しの行が略にならないように）
    const tk = new Set(); for (const e of E) if (e.changed && e.oldCells) { const a = tableKey(e.a), b = tableKey(e.b); if (a) tk.add('a' + a); if (b) tk.add('b' + b); }
    const keep = (e) => e.changed || (e.oldCells && (tk.has('a' + tableKey(e.a)) || tk.has('b' + tableKey(e.b))));
    for (let k = 0; k < E.length;) {
      if (keep(E[k])) { out.push(E[k]); k++; continue; }
      let e = k; while (e < E.length && !keep(E[e])) e++;
      if (e - k >= 2) out.push({ t: 'omit', oldRuns: plain('～（略）～'), newRuns: plain('～（略）～'), changed: false, omitOf: e - k });
      else out.push(...E.slice(k, e));
      k = e;
    }
    return out;
  };
  // 表の行が続く所は1つの表にまとめる
  W.group = (E) => {
    const out = [];
    for (const e of E) {
      const k = tableKey(e.b) || tableKey(e.a);
      const l = out[out.length - 1];
      if (k && e.oldCells) {
        if (l && l.t === 'table' && (tableKey(e.a) == null || tableKey(e.a) === l.ka || l.ka == null) && (tableKey(e.b) == null || tableKey(e.b) === l.kb || l.kb == null)) { l.rows.push(e); l.ka = l.ka || tableKey(e.a); l.kb = l.kb || tableKey(e.b); l.changed = l.changed || e.changed; continue; }
        out.push({ t: 'table', rows: [e], ka: tableKey(e.a), kb: tableKey(e.b), changed: e.changed });
        continue;
      }
      out.push(e);
    }
    return out;
  };

  // ---------- 画面（HTML） ----------
  const runsHtml = (runs) => runs.map((r) => { const t = esc(W.showText(r.s)); if (r.no) return `<span class="wo-no">${t}</span>`; return r.k === 'ins' ? `<span class="wo-ins">${t}</span>` : r.k === 'del' ? `<span class="wo-del">${t}</span>` : t; }).join('');
  const pStyle = (blk, doc) => {
    const f = paraForm(blk, doc), sz = f.sz || 10.5, ip = W.indentPt(f, sz);
    const pad = Math.max(0, ip.left), ti = ip.first;
    return `padding-left:${(pad / sz).toFixed(2)}em;text-indent:${(ti / sz).toFixed(2)}em;${f.jc ? `text-align:${f.jc};` : ''}${f.b ? 'font-weight:700;' : ''}`;
  };
  W.whereText = (blk) => (blk && blk._x && blk._x.box ? 'テキストボックス' : blk && blk._x && blk._x.part !== 'word/document.xml' ? (/^(フッター|ヘッダー|脚注\d*|文末脚注\d*)/.exec(blk.loc) || [blk.loc])[0] : '');
  const label = (blk) => (blk && blk._x && blk._x.part !== 'word/document.xml' && !blk._x.box ? `<span class="wo-where">${esc(/^フッター|^ヘッダー|^脚注|^文末脚注/.exec(blk.loc) ? blk.loc.replace(/の表.*$/, '') : blk.loc)}</span>` : blk && blk._x && blk._x.box ? '<span class="wo-where">テキストボックス</span>' : '');
  // side：'o' 現行、'n' 改正、'm' 見え消し（列の数が変わった行は、消した行と足した行の2行にする）
  W.cellRows = (rows, side) => rows.flatMap((e) => (side === 'o' ? [e.oldCells] : side === 'm' && e.mkRows ? e.mkRows : [e.newCells]));
  const cellTable = (rows, side) => `<table class="wo-in">${W.cellRows(rows, side).map((cs) => `<tr>${cs.map((c) => `<td>${runsHtml(c)}</td>`).join('')}</tr>`).join('')}</table>`;
  W.kaiseiHtml = (G2, P) => {
    const dA = P.models.a.docInfo, dB = P.models.b.docInfo;
    const rows = G2.map((g, i) => {
      const kj = esc((P.kiji && P.kiji[i]) || '');
      if (g.t === 'table') {
        const hasO = g.rows.some((e) => e.a), hasN = g.rows.some((e) => e.b);
        return `<tr class="${g.changed ? 'x' : ''}" data-wi="${i}"><td>${hasO ? cellTable(g.rows, 'o') : ''}</td><td>${hasN ? cellTable(g.rows, 'n') : ''}</td><td class="kj" contenteditable="true" data-kj="${i}">${kj}</td></tr>`;
      }
      const it = g.item ? ` data-item="${g.item.no}"` : '';
      return `<tr class="${g.changed ? 'x' : ''}${g.t === 'omit' ? ' omit' : ''}" data-wi="${i}"${it}><td>${g.oldRuns.length ? `${label(g.a)}<p style="${pStyle(g.a, dA)}">${runsHtml(W.withNo(g.oldRuns, g.a, dA))}</p>` : ''}</td><td>${g.newRuns.length ? `${label(g.b || g.a)}<p style="${pStyle(g.b || g.a, g.b ? dB : dA)}">${runsHtml(g.b ? W.withNo(g.newRuns, g.b, dB) : g.newRuns)}</p>` : ''}</td><td class="kj" contenteditable="true" data-kj="${i}">${kj}</td></tr>`;
    });
    return `<table class="wo-kt"><colgroup><col style="width:43%"><col style="width:43%"><col style="width:14%"></colgroup><thead><tr><th>現　行</th><th>改　正</th><th>記　事</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  };
  W.miekeshiHtml = (E, P) => {
    const dA = P.models.a.docInfo, dB = P.models.b.docInfo, out = [];
    for (const g of W.group(E)) {
      if (g.t === 'table') { out.push(cellTable(g.rows, 'm')); continue; }
      const blk = g.b || g.a;
      out.push(`${label(blk)}<p style="${pStyle(blk, g.b ? dB : dA)}" ${g.item ? `data-item="${g.item.no}"` : ''}>${runsHtml(g.b ? W.withNo(g.newRuns, g.b, dB) : g.newRuns)}</p>`);
    }
    return `<div class="wo-mk">${out.join('')}</div>`;
  };

  // ---------- XML を書く・ZIP にまとめる ----------
  const xe = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const xa = (s) => xe(s).replace(/"/g, '&quot;');
  W.ser = (el) => {
    if (typeof el === 'string') return xe(el);
    if (el.n === '#root') return el.c.map(W.ser).join('');
    const at = Object.entries(el.a).map(([k, v]) => ` ${k}="${xa(v)}"`).join('');
    return el.c.length ? `<${el.q}${at}>${el.c.map(W.ser).join('')}</${el.q}>` : `<${el.q}${at}/>`;
  };
  const XMLH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
  const mk = (q, a, c) => { const e = { n: q.replace(/^.*:/, ''), q, a: a || {}, c: [], p: null }; for (const x of c || []) add(e, x); return e; };
  const add = (p, x) => { if (typeof x === 'object' && x) x.p = p; p.c.push(x); return x; };
  const clone = (el) => { if (typeof el === 'string') return el; const e = { n: el.n, q: el.q, a: { ...el.a }, c: [], p: null }; for (const x of el.c) add(e, clone(x)); return e; };
  const enc = (s) => new TextEncoder().encode(s);
  const zipOut = (files) => { const ff = G.fflate || (typeof require === 'function' ? require('fflate') : null); const f2 = {}; for (const [k, v] of Object.entries(files)) f2[k] = v instanceof Uint8Array ? v : new Uint8Array(v); return ff.zipSync(f2, { level: 6 }); };

  // ---------- 文字の書式（赤・取り消し線） ----------
  const RED = 'FF0000', ORANGE = 'E69500';
  const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
  const setRpr = (rpr, kind) => {   // rpr：w:rPr の要素（なければつくる）に色と取り消し線を入れる
    rpr.c = rpr.c.filter((x) => typeof x !== 'object' || !['color', 'strike', 'dstrike', 'rPrChange'].includes(x.n));
    const ins = (name, attrs) => {
      const at = RPR_ORDER.indexOf(name), e = mk('w:' + name, attrs); e.p = rpr;
      const k = rpr.c.findIndex((x) => typeof x === 'object' && RPR_ORDER.indexOf(x.n) > at);
      if (k < 0) rpr.c.push(e); else rpr.c.splice(k, 0, e);
    };
    if (kind === 'del') ins('strike', {});
    ins('color', { 'w:val': kind === 'ins' ? RED : ORANGE });
    return rpr;
  };
  const rprOf = (run, kind) => { const r = run && Z.kid(run, 'rPr'); return setRpr(r ? clone(r) : mk('w:rPr'), kind); };
  const tEl = (s) => mk('w:t', { 'xml:space': 'preserve' }, [s]);
  const textRuns = (s, rpr) => {   // 文字（タブ・改行を含む）を w:r の並びに
    const out = [];
    for (const part of s.split(/(\t|\n)/)) {
      if (!part) continue;
      const r = mk('w:r', {}, [clone(rpr)]);
      add(r, part === '\t' ? mk('w:tab') : part === '\n' ? mk('w:br') : tEl(part));
      out.push(r);
    }
    return out;
  };

  // 段落の中の文字に印を付ける。toks：新の文字の並びにそった [{ t:'eq'|'ins', n } | { t:'del', o }]
  function markPara(x, toks, notes, what) {
    const rec = x.rec, segs = []; let pos = 0;
    for (const t of toks) { if (t.t === 'del') segs.push({ at: pos, del: t.o }); else { if (t.n) segs.push({ from: pos, to: pos + t.n.length, ins: t.t === 'ins' }); pos += t.n ? t.n.length : 0; } }
    const total = rec.reduce((n, p) => n + p.s.length, 0);
    if (pos !== total) { notes.push(`${what}：文字の場所を合わせられなかったので、印を付けていません`); return false; }
    // 文字の出どころ（piece）ごとの範囲
    let q = 0; const pieces = rec.map((p) => { const o = { ...p, from: q, to: q + p.s.length }; q += p.s.length; return o; });
    const insAt = (a, b) => segs.filter((s) => s.ins && s.from < b && s.to > a);
    // 1つの w:r を、中身1つずつの w:r に分け、w:t は印の境で切る
    const runs = [...new Set(pieces.map((p) => p.run).filter(Boolean))];
    const delsDone = new Set();
    const delRun = (s, run) => textRuns(W.showText(s.del).replace(/\n/g, ' '), rprOf(run, 'del'));
    for (const run of runs) {
      const parent = run.p; if (!parent) continue;
      const rpr = Z.kid(run, 'rPr');
      const outRuns = [];
      for (const ch of run.c) {
        if (typeof ch !== 'object' || ch.n === 'rPr') continue;
        const pc = pieces.find((p) => p.el === ch || (p.el.p === ch) || isIn(p.el, ch));
        const base = () => { const r = mk('w:r', {}, rpr ? [clone(rpr)] : []); return r; };
        if (!pc) { const r = base(); add(r, ch); outRuns.push(r); continue; }
        // この中身の前に置く、消した文字
        const pre = (a) => { for (const s of segs) if (s.del != null && !delsDone.has(s) && s.at === a) { delsDone.add(s); outRuns.push(...delRun(s, run)); } };
        if (pc.k === 't') {
          let cut = new Set([pc.from, pc.to]);
          for (const s of segs) { if (s.del != null && s.at > pc.from && s.at < pc.to) cut.add(s.at); if (s.ins) { if (s.from > pc.from && s.from < pc.to) cut.add(s.from); if (s.to > pc.from && s.to < pc.to) cut.add(s.to); } }
          cut = [...cut].sort((u, v) => u - v);
          for (let i = 0; i + 1 < cut.length; i++) {
            const a = cut[i], b = cut[i + 1]; pre(a);
            const r = base(); const isI = insAt(a, b).length > 0;
            if (isI) { const rp = Z.kid(r, 'rPr'); if (rp) setRpr(rp, 'ins'); else r.c.unshift(Object.assign(setRpr(mk('w:rPr'), 'ins'), { p: r })); }
            add(r, tEl(pc.s.slice(a - pc.from, b - pc.from)));
            outRuns.push(r);
          }
        } else {
          pre(pc.from);
          const r = base(); const isI = insAt(pc.from, pc.to).length > 0; if (isI) { const rp = Z.kid(r, 'rPr'); if (rp) setRpr(rp, 'ins'); else r.c.unshift(Object.assign(setRpr(mk('w:rPr'), 'ins'), { p: r })); }
          add(r, ch); if (isI) redFrame(ch); outRuns.push(r);
        }
      }
      const k = parent.c.indexOf(run);
      parent.c.splice(k, 1, ...outRuns); outRuns.forEach((r) => (r.p = parent));
    }
    // 段落の終わりに消した文字（新の文字の最後の後ろ）、または文字のない段落
    const left = segs.filter((s) => s.del != null && !delsDone.has(s));
    if (left.length) {
      const lastRun = runs[runs.length - 1];
      const p = x.el;
      for (const s of left) {
        const rr = delRun(s, lastRun);
        if (lastRun && lastRun.p) { const par = lastRun.p; let k = par.c.length; const ix = par.c.findIndex((y) => y === lastRun); k = ix >= 0 ? ix + 1 : k; par.c.splice(k, 0, ...rr); rr.forEach((r) => (r.p = par)); }
        else rr.forEach((r) => add(p, r));
      }
    }
    return true;
  }
  const isIn = (el, anc) => { for (let e = el; e; e = e.p) if (e === anc) return true; return false; };
  // 段落の文字を全部赤にする（追加された段落）
  // 足した図には赤い枠を付ける（図の色は文字の色で変わらないため）
  const LN_AFTER = ['effectLst', 'effectDag', 'scene3d', 'sp3d', 'extLst'];
  const redFrame = (el) => {
    for (const sp of Z.all(el, 'spPr')) {
      if (!sp.p || sp.p.n !== 'pic') continue;
      sp.c = sp.c.filter((y) => typeof y !== 'object' || y.n !== 'ln');
      const ln = mk('a:ln', { w: '19050' }, [mk('a:solidFill', {}, [mk('a:srgbClr', { val: RED })])]); ln.p = sp;
      const k = sp.c.findIndex((y) => typeof y === 'object' && LN_AFTER.includes(y.n));
      if (k < 0) sp.c.push(ln); else sp.c.splice(k, 0, ln);
    }
  };
  function markAll(x, kind) {
    const runs = [...new Set(x.rec.map((p) => p.run).filter(Boolean))];
    for (const run of runs) { let r = Z.kid(run, 'rPr'); if (!r) { r = mk('w:rPr'); r.p = run; run.c.unshift(r); } setRpr(r, kind); if (kind === 'ins') redFrame(run); }
  }
  // 消えた段落を、取り消し線の段落としてつくる（旧の段落の形を写す。番号の設定・区切りは外す）
  const PPR_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];
  const putIn = (parent, el, order) => { const at = order.indexOf(el.n); const k = parent.c.findIndex((y) => typeof y === 'object' && order.indexOf(y.n) > at); el.p = parent; if (k < 0) parent.c.push(el); else parent.c.splice(k, 0, el); };
  // 消えた段落を、取り消し線の段落としてつくる。旧版の字の大きさと行の間を、スタイルから受け継いだ値も含めて直に書く
  //   （新版のスタイルが旧版と違っても、周りと同じ大きさ・行の間になるように）
  function struckPara(x, info) {
    const old = x.el, p = mk('w:p');
    const f = info ? paraFormEl(old, info) : null;
    const ppr = Z.kid(old, 'pPr');
    const c = ppr ? clone(ppr) : mk('w:pPr');
    c.c = c.c.filter((y) => typeof y !== 'object' || !['numPr', 'sectPr', 'pPrChange'].includes(y.n));
    if (f && !Z.kid(c, 'spacing')) { const sp = f.sp, at = {}; for (const k of ['before', 'after', 'beforeLines', 'afterLines', 'line', 'lineRule']) if (sp[k] != null) at['w:' + k] = String(sp[k]); if (Object.keys(at).length) putIn(c, mk('w:spacing', at), PPR_ORDER); }
    if (c.c.length) add(p, c);
    for (const pc of x.rec) {
      if (!pc.s) continue;
      const rp = rprOf(pc.run, 'del');
      if (f && pc.run && !Z.kid(rp, 'sz')) { const v = String(Math.round(f.runSz(pc.run) * 2)); putIn(rp, mk('w:sz', { 'w:val': v }), RPR_ORDER); putIn(rp, mk('w:szCs', { 'w:val': v }), RPR_ORDER); }
      for (const r of textRuns(pc.k === 'img' ? '［図］' : pc.s, rp)) add(p, r);
    }
    return p;
  }
  function struckRow(x, info) {
    const tr = clone(x.el);
    const tcs = Z.kids(tr, 'tc');
    tcs.forEach((tc, i) => {
      const ci = x.cells[i];
      const keep = tc.c.filter((y) => typeof y === 'object' && y.n === 'tcPr');
      tc.c = []; keep.forEach((y) => add(tc, y));
      const paras = ci ? ci.paras : [];
      if (!paras.length) add(tc, mk('w:p'));
      for (const pp of paras) add(tc, struckPara({ el: pp.el, rec: pp.rec }, info));
      if (ci && ci.nested) { const p = mk('w:p'); for (const r of textRuns('［表の中の表］', setRpr(mk('w:rPr'), 'del'))) add(p, r); add(tc, p); }
    });
    return tr;
  }

  // 見え消しに入れられない消えた段落（Word と PDF で同じ決まりにする）
  W.cannotPlace = (a, B) => {
    if (!a || !a._x) return '';
    if (a._x.box) return 'テキストボックスの中の消えた段落は、見え消しに入れられませんでした';
    if (a._x.part !== 'word/document.xml' && !B.some((y) => y._x && y._x.part === a._x.part)) {
      const m = /ヘッダー|フッター|脚注/.exec(a.loc);   // 新版にない部品（ヘッダーなど）は本文には入れない
      return `新版にはこの${m ? m[0] : '場所'}がないので、見え消しに入れられませんでした`;
    }
    return '';
  };
  // ---------- 見え消し（改正後の .docx の写しに書き込む） ----------
  W.miekeshiDocx = (res, ma, mb, opt) => {
    const da = Z.parseDocx(ma.u8), db = Z.parseDocx(mb.u8);
    const A = da.blocks, B = db.blocks, trees = db._doc.trees, notes = [], iA = W.docInfo(da);
    if (A.length !== ma.blocks.length || B.length !== mb.blocks.length || B.some((b, i) => b.text !== mb.blocks[i].text)) throw Z.userError('Wordの文書を読み直したら中身が変わっていました。ファイルを選び直してください。');
    // 元の文書で赤・橙っぽい色や取り消し線だった文字は、印と見分けられるように色を戻し、取り消し線をはずす（数を知らせる）
    let plainN = 0;
    const reddish = (v) => { const m = /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v || ''); if (!m) return false; const [r, g, b] = [1, 2, 3].map((i) => parseInt(m[i], 16)); return r >= 0x99 && b <= 0x66 && g <= 0xc0 && r - g >= 0x30; };
    const off = (e) => { const v = Z.attr(e, 'val'); return v === '0' || v === 'false' || v === 'off'; };
    for (const tree of Object.values(trees)) for (const rpr of Z.all(tree, 'rPr')) {
      if (!rpr.p || rpr.p.n !== 'r') continue;
      const bad = rpr.c.filter((x) => typeof x === 'object' && (((x.n === 'strike' || x.n === 'dstrike') && !off(x)) || (x.n === 'color' && reddish(Z.attr(x, 'val')))));
      if (!bad.length) continue;
      rpr.c = rpr.c.filter((x) => !bad.includes(x)); plainN++;
    }
    if (plainN) notes.push(`元の新版で赤っぽい色や取り消し線だった文字（${plainN}か所）は、印と見分けられるように、色を黒に戻し取り消し線をはずしました`);
    const rows = res.rows;
    const where = (blk) => `${blk.loc}「${Z.clip(blk.text.replace(/\s+/g, ' '), 24)}」`;
    // 置き場所の目印：旧版で前にあった、新版にも残っている段落・行（同じ部品）。その後ろに入れ、ないときは旧版で後ろにあるものの前に入れる
    //   （消した文字を先、足した文字を後に置くため。続けて消えたものは旧版の順に並べる）
    const aToB = new Map();
    rows.forEach((r) => { if ((r.t === 'eq' || r.t === 'chg' || r.t === 'seg') && r.a >= 0 && r.b >= 0) aToB.set(r.a, r.b); });
    const ok = (bi, part) => bi != null && B[bi] && B[bi]._x && B[bi]._x.part === part && !B[bi]._x.box;
    const anchorOld = (ai, part) => {
      for (let j = ai - 1; j >= 0; j--) { const bi = aToB.get(j); if (ok(bi, part)) return { blk: B[bi], before: false }; }
      for (let j = ai + 1; j < A.length; j++) { const bi = aToB.get(j); if (ok(bi, part)) return { blk: B[bi], before: true }; }
      return null;
    };
    const topOf = (el) => { let e = el; while (e.p && !['body', 'hdr', 'ftr', 'footnote', 'endnote', 'tc', 'txbxContent'].includes(e.p.n)) e = e.p; return e; };
    const cursor = new Map();   // 目印ごとに、最後に入れたもの（後ろに続けて入れる）
    const put = (par, i, node) => { if (par.n === 'body') { const s2 = par.c.findIndex((y) => typeof y === 'object' && y.n === 'sectPr'); if (s2 >= 0 && i > s2) i = s2; } par.c.splice(i, 0, node); node.p = par; };
    const insertNear = (ai, node, a, isTr) => {
      const at = anchorOld(ai, a._x.part);
      if (!at) return false;
      const key = at.blk;
      const c = cursor.get(key);
      const wrap = (tr) => { const ot = a._x.tbl, t = mk('w:tbl'); for (const y of ot.c) if (typeof y === 'object' && (y.n === 'tblPr' || y.n === 'tblGrid')) add(t, clone(y)); add(t, tr); return t; };
      if (c) {   // 同じ目印に続けて入れる
        if (isTr && c.tr && c.src === a._x.tbl) { const par = c.tr.p; put(par, par.c.indexOf(c.tr) + 1, node); cursor.set(key, { tr: node, src: a._x.tbl, top: c.top }); return true; }
        const top = c.top, par = top.p, n2 = isTr ? wrap(node) : node;
        put(par, par.c.indexOf(top) + 1, n2);
        cursor.set(key, isTr ? { tr: node, src: a._x.tbl, top: n2 } : { top: n2 });
        return true;
      }
      const el = at.blk._x.el;
      if (isTr && at.blk.kind === 'row') {   // 行の目印：同じ表の中に入れる
        const par = el.p; put(par, par.c.indexOf(el) + (at.before ? 0 : 1), node);
        cursor.set(key, { tr: node, src: a._x.tbl, top: topOf(el) }); return true;
      }
      const tgt = at.blk.kind === 'row' ? el.p : topOf(el);   // 段落の目印なら、その段落（表）の前後
      const par = tgt.p, n2 = isTr ? wrap(node) : node;
      put(par, par.c.indexOf(tgt) + (at.before ? 0 : 1), n2);
      cursor.set(key, isTr ? { tr: node, src: a._x.tbl, top: n2 } : { top: n2 });
      return true;
    };
    const dels = [];
    rows.forEach((r, k) => {
      const a = r.a >= 0 ? A[r.a] : null, b = r.b >= 0 ? B[r.b] : null;
      if (r.t === 'eq' || r.t === 'seg') return;
      if (r.t === 'chg') {
        if (b.kind === 'row') {
          const x = b._x;
          if (a.cells.length !== b.cells.length) { markRowAll(x, 'ins'); const tr = struckRow(a._x, iA); const par = x.el.p; par.c.splice(par.c.indexOf(x.el), 0, tr); tr.p = par; return; }
          b.cells.forEach((c, i) => {
            const ci = x.cells[i]; if (a.cells[i] === c) return;
            if (ci.nested) { notes.push(`${where(b)}：${i + 1}列目は表の中に表があるので、細かい印を付けていません`); return; }
            const m = W.marks(a.cells[i], c, opt);
            markCell(ci, m, notes, `${where(b)} ${i + 1}列目`);
          });
        } else if (!markPara(b._x, W.marks(a.text, b.text, opt), notes, where(b))) { /* 知らせた */ }
        return;
      }
      if (r.t === 'ins' || (r.t === 'mov' && b)) { if (b.kind === 'row') markRowAll(b._x, 'ins'); else markAll(b._x, 'ins'); return; }
      if (r.t === 'del' || (r.t === 'mov' && a)) {
        const why = W.cannotPlace(a, B);
        if (why) { notes.push(`${where(a)}：${why}`); return; }
        dels.push({ ai: r.a, a });
      }
    });
    dels.sort((x, y) => x.ai - y.ai).forEach(({ ai, a }) => {
      const isTr = a.kind === 'row';
      if (!insertNear(ai, isTr ? struckRow(a._x, iA) : struckPara(a._x, iA), a, isTr)) notes.push(`${where(a)}：置き場所が見つからないので、見え消しに入れられませんでした`);
    });
    // 入れられなかった変更は、文書の最後に書いて知らせる
    if (notes.length) {
      const body = Z.path(trees['word/document.xml'], 'document', 'body');
      const s = body.c.findIndex((y) => typeof y === 'object' && y.n === 'sectPr');
      const ps = [mk('w:p', {}, [mk('w:r', {}, [mk('w:rPr', {}, [mk('w:b'), mk('w:color', { 'w:val': '595959' })]), tEl('【SABUNの注記】この見え消しについて')])])]
        .concat(notes.map((t) => mk('w:p', {}, [mk('w:r', {}, [mk('w:rPr', {}, [mk('w:color', { 'w:val': '595959' })]), tEl('・' + t)])])));
      body.c.splice(s >= 0 ? s : body.c.length, 0, ...ps); ps.forEach((p) => (p.p = body));
    }
    const files = {};
    const zip = db._doc.zip;
    for (const n of zip.names) files[n] = zip.bytes(n);
    for (const [part, tree] of Object.entries(trees)) files[part] = enc(XMLH + W.ser(tree).replace(/^<\?xml[^>]*\?>\s*/, ''));
    return { bytes: zipOut(files), notes };
  };
  function markRowAll(x, kind) { for (const ci of x.cells) for (const pp of ci.paras) markAll(pp, kind); }
  // 表のセル：セルの文字（段落を改行でつないで前後の空白を除いたもの）にそって、段落ごとに印を付ける
  function markCell(ci, m, notes, what) {
    const texts = ci.paras.map((pp) => pp.rec.map((p) => p.s).join('')), raw = texts.join('\n');
    const t = raw.trim(), lead = ci.lead, tail = raw.slice(lead + t.length);
    const toks = [{ t: 'eq', n: raw.slice(0, lead) }, ...m.map((x) => (x.t === 'del' ? x : { t: x.t, n: x.n })), { t: 'eq', n: tail }];
    const per = ci.paras.map(() => []); let pi = 0, pos = 0;   // pos：その段落の中の位置
    const push = (i, x) => { const l = per[i][per[i].length - 1]; if (l && l.t === x.t && x.t !== 'del') l.n += x.n; else per[i].push({ ...x }); };
    for (const x of toks) {
      if (x.t === 'del') { push(Math.min(pi, per.length - 1), x); continue; }
      for (const ch of x.n) {
        if (pi < per.length && pos >= texts[pi].length) { pi++; pos = 0; continue; }   // 段落の区切りの改行
        if (pi >= per.length) break;
        push(pi, { t: x.t, n: ch }); pos++;
      }
    }
    ci.paras.forEach((pp, i) => markPara(pp, per[i], notes, what));
  }

  // ---------- 現改比較表の字の大きさと行の間 ----------
  //   列が狭い（A4横の約4割）ので、元の大きさを少し縮める（見本は 10.5pt の文書を 10pt で並べている）。
  //   0.95倍を0.5pt刻みにし、読めない小ささにしないよう 8pt より小さくせず、見出しも 11pt までにする
  W.ktSize = (sz) => Math.min(11, Math.max(8, Math.round((sz || 10.5) * 0.95 * 2) / 2));
  //   行の間は、元の行の高さを字の大きさの比で縮める。表の2つの列の高さをそろえるので、狭すぎ（1.2倍）・広すぎ（1.8倍）は抑える
  W.ktLh = (f, s) => { const sz = f.sz || 10.5, orig = W.lineH(f, f.maxSz || sz); return Math.min(s * 1.8, Math.max(s * 1.2, orig * s / sz)); };
  const formOf = (g, side, dA, dB) => {   // その段落（表なら最初の行の最初のセル）の形
    const pick = (e) => (side === 'o' ? e.a : (e.b || e.a)), docOf = (e) => (side === 'o' || !e.b ? dA : dB);
    if (g.t === 'table') { const e = g.rows.find((x) => pick(x)) || g.rows[0], rb = pick(e), cp = rb && rb._x && rb._x.cells && rb._x.cells[0] && rb._x.cells[0].paras[0]; return paraFormEl(cp ? cp.el : null, docOf(e)); }
    return paraForm(pick(g), docOf(g));
  };
  // ---------- 現改比較表（新しい .docx をつくる） ----------
  const FONT = { ascii: 'Century', eastAsia: 'ＭＳ 明朝', hAnsi: 'Century' };
  const rPrX = (kind, sz, no) => `<w:rPr><w:rFonts w:ascii="${FONT.ascii}" w:eastAsia="${FONT.eastAsia}" w:hAnsi="${FONT.hAnsi}"/>${kind === 'del' ? '<w:strike/>' : ''}${no ? '<w:noProof/>' : ''}${kind ? `<w:color w:val="${kind === 'ins' ? RED : ORANGE}"/>` : ''}<w:sz w:val="${sz * 2}"/><w:szCs w:val="${sz * 2}"/></w:rPr>`;
  const runsX = (runs, sz) => runs.map((r) => W.showText(r.s).split(/(\t|\n)/).filter((x) => x).map((x) => `<w:r>${rPrX(r.k, sz, r.no)}${x === '\t' ? '<w:tab/>' : x === '\n' ? '<w:br/>' : `<w:t xml:space="preserve">${xe(x)}</w:t>`}</w:r>`).join('')).join('');
  const indX = (blk, doc) => {
    const f = paraForm(blk, doc);
    if (!f.indEl) return '';
    const at = Object.entries(f.indEl.a).filter(([k]) => /^w:(left|start|hanging|firstLine|leftChars|startChars|hangingChars|firstLineChars)$/.test(k)).map(([k, v]) => ` ${k}="${xa(v)}"`).join('');
    return at ? `<w:ind${at}/>` : '';
  };
  const paraX = (runs, blk, doc, sz, extra, lh) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.round((lh || sz * 1.3) * 20)}" w:lineRule="atLeast"/>${indX(blk, doc)}${extra || ''}</w:pPr>${runsX(runs, sz)}</w:p>`;
  const cellX = (w, inner, hdr) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${hdr ? '<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:tcBorders><w:vAlign w:val="center"/>' : ''}</w:tcPr>${inner || '<w:p/>'}</w:tc>`;
  const innerTblX = (rows, side, w, sz, lh) => {
    const n = Math.max(1, ...rows.map((e) => (side === 'o' ? e.oldCells : e.newCells).length)), cw = Math.floor((w - 200) / n);
    return `<w:tbl><w:tblPr><w:tblW w:w="${cw * n}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${'<w:gridCol w:w="' + cw + '"/>'.repeat(n)}</w:tblGrid>${rows.map((e) => { const cs = side === 'o' ? e.oldCells : e.newCells; return `<w:tr>${Array.from({ length: n }, (_, i) => cellX(cw, paraX(cs[i] || [], null, null, sz, '', lh))).join('')}</w:tr>`; }).join('')}</w:tbl><w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>`;
  };
  W.kaiseiDocx = (G2, P, title) => {
    const dA = P.models.a.docInfo, dB = P.models.b.docInfo, sz = 10;
    const PW = 16838, PH = 11906, M = 850, cw = [6520, 6520, PW - 2 * M - 13040];
    const hdr = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${['現　　行', '改　　正', '記　　事'].map((t, i) => cellX(cw[i], `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="20" w:after="20"/></w:pPr>${runsX(plain(t), sz)}</w:p>`, true)).join('')}</w:tr>`;
    const body = G2.map((g, i) => {
      const kj = (P.kiji && P.kiji[i]) || '';
      const kjX = kj ? kj.split('\n').map((l) => paraX(plain(l), null, null, 9)).join('') : '';
      const fo = formOf(g, 'o', dA, dB), fn = formOf(g, 'n', dA, dB), so = W.ktSize(fo.sz), sn = W.ktSize(fn.sz), lo = W.ktLh(fo, so), ln = W.ktLh(fn, sn);
      if (g.t === 'table') {
        return `<w:tr>${cellX(cw[0], g.rows.some((e) => e.a) ? innerTblX(g.rows, 'o', cw[0], so, lo) : '')}${cellX(cw[1], innerTblX(g.rows, 'n', cw[1], sn, ln))}${cellX(cw[2], kjX)}</w:tr>`;
      }
      const sp = '<w:spacing w:before="0" w:after="0" w:line="300" w:lineRule="auto"/>';
      const lab = (blk) => { const t = W.whereText(blk); return t ? `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="808080"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">〔${xe(t)}〕</w:t></w:r></w:p>` : ''; };
      const o = g.oldRuns.length ? lab(g.a) + paraX(W.withNo(g.oldRuns, g.a, dA), g.a, dA, so, '', lo) : '', n = g.newRuns.length ? lab(g.b || g.a) + paraX(g.b ? W.withNo(g.newRuns, g.b, dB) : g.newRuns, g.b || g.a, g.b ? dB : dA, sn, '', ln) : '';
      void sp;
      return `<w:tr>${cellX(cw[0], o)}${cellX(cw[1], n)}${cellX(cw[2], kjX)}</w:tr>`;
    }).join('');
    const doc = `${XMLH}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>`
      + `<w:p><w:pPr><w:spacing w:before="0" w:after="120"/></w:pPr>${runsX(plain(title), 11)}</w:p>`
      + `<w:tbl><w:tblPr><w:tblW w:w="${PW - 2 * M}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:left w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:bottom w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:right w:val="single" w:sz="6" w:space="0" w:color="000000"/><w:insideV w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="28" w:type="dxa"/><w:left w:w="85" w:type="dxa"/><w:bottom w:w="28" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${cw.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${hdr}${body}</w:tbl>`
      + `<w:p/><w:sectPr><w:pgSz w:w="${PW}" w:h="${PH}" w:orient="landscape"/><w:pgMar w:top="${M}" w:right="${M}" w:bottom="${M}" w:left="${M}" w:header="425" w:footer="425" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const files = {
      '[Content_Types].xml': enc(`${XMLH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`),
      '_rels/.rels': enc(`${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
      'word/_rels/document.xml.rels': enc(`${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
      'word/styles.xml': enc(`${XMLH}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT.ascii}" w:eastAsia="${FONT.eastAsia}" w:hAnsi="${FONT.hAnsi}"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US" w:eastAsia="ja-JP"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style></w:styles>`),
      'word/document.xml': enc(doc),
    };
    return zipOut(files);
  };

  // ---------- 文書ごとの形（スタイルの字下げ・用紙） ----------
  // ---------- Wordの自動の番号（1. ／（1）／ア など）を、画面・現改比較表・PDFに出すためにつくる ----------
  //   比べる中身には入れない（版5.37と同じ）。番号の変わり目には印を付けない
  const KANA = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
  const IROHA = 'イロハニホヘトチリヌルヲワカヨタレソツネナラムウヰノオクヤマケフコエテアサキユメミシヱヒモセス';
  const roman = (n) => { let r = ''; for (const [v, t] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { r += t; n -= v; } return r; };
  const kanji = (n) => { const d = '〇一二三四五六七八九'; if (n < 10) return d[n]; if (n < 20) return '十' + (n % 10 ? d[n % 10] : ''); if (n < 100) return d[Math.floor(n / 10)] + '十' + (n % 10 ? d[n % 10] : ''); return String(n).split('').map((c) => d[+c]).join(''); };
  const fw = (s) => s.replace(/[0-9]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
  const fmtNum = (n, f) => {
    switch (f) {
      case 'decimalFullWidth': case 'decimalFullWidth2': return fw(String(n));
      case 'decimalZero': return (n < 10 ? '0' : '') + n;
      case 'decimalEnclosedCircle': case 'decimalEnclosedCircleChinese': return n >= 1 && n <= 20 ? String.fromCharCode(0x245F + n) : String(n);
      case 'aiueoFullWidth': case 'aiueo': return KANA[(n - 1) % KANA.length];
      case 'irohaFullWidth': case 'iroha': return IROHA[(n - 1) % IROHA.length];
      case 'lowerLetter': return String.fromCharCode(97 + ((n - 1) % 26));
      case 'upperLetter': return String.fromCharCode(65 + ((n - 1) % 26));
      case 'lowerRoman': return roman(n);
      case 'upperRoman': return roman(n).toUpperCase();
      case 'japaneseCounting': case 'ideographTraditional': case 'chineseCounting': case 'japaneseLegal': case 'chineseCountingThousand': case 'ideographDigital': return kanji(n);
      case 'none': return '';
      default: return String(n);
    }
  };
  W.numLabels = (x) => {
    const out = new WeakMap();
    const nx = x.zip.text('word/numbering.xml'); if (!nx) return out;
    const root = Z.parseXml(nx), abs = {}, nums = {};
    for (const a of Z.all(root, 'abstractNum')) {
      const lv = {};
      for (const l of Z.kids(a, 'lvl')) lv[+Z.attr(l, 'ilvl')] = { start: +(Z.attr(Z.kid(l, 'start'), 'val') || 1), fmt: Z.attr(Z.kid(l, 'numFmt'), 'val') || 'decimal', text: Z.attr(Z.kid(l, 'lvlText'), 'val') ?? '', suff: Z.attr(Z.kid(l, 'suff'), 'val') || 'tab', lgl: !!Z.kid(l, 'isLgl') };
      abs[Z.attr(a, 'abstractNumId')] = { lv, link: Z.attr(Z.kid(a, 'numStyleLink'), 'val') };
    }
    for (const n of Z.all(root, 'num')) {
      const ov = {};
      for (const o of Z.kids(n, 'lvlOverride')) { const so = Z.attr(Z.kid(o, 'startOverride'), 'val'); if (so != null) ov[+Z.attr(o, 'ilvl')] = +so; }
      nums[Z.attr(n, 'numId')] = { abs: Z.attr(Z.kid(n, 'abstractNumId'), 'val'), ov };
    }
    // 段落の書式（スタイル）にある番号：basedOn をたどる
    const stNum = {};
    const sx = x.zip.text('word/styles.xml');
    if (sx) {
      const sts = {}; for (const st of Z.all(Z.parseXml(sx), 'style')) sts[Z.attr(st, 'styleId')] = st;
      const get = (id, depth) => {
        const st = sts[id]; if (!st || depth > 8) return null;
        const np = Z.path(st, 'pPr', 'numPr');
        if (np) { const nid = Z.attr(Z.kid(np, 'numId'), 'val'), il = Z.attr(Z.kid(np, 'ilvl'), 'val'); const up = !nid || il == null ? get(Z.attr(Z.kid(st, 'basedOn'), 'val'), depth + 1) : null; return { numId: nid || (up && up.numId), ilvl: il != null ? +il : up ? up.ilvl : 0 }; }
        return get(Z.attr(Z.kid(st, 'basedOn'), 'val'), depth + 1);
      };
      for (const id in sts) { const r = get(id, 0); if (r && r.numId) stNum[id] = r; }
    }
    const cnt = {};
    const body = Z.path(x.trees['word/document.xml'], 'document', 'body'); if (!body) return out;
    for (const p of Z.all(body, 'p')) {
      const ppr = Z.kid(p, 'pPr'), np = Z.kid(ppr, 'numPr'), sid = Z.attr(Z.kid(ppr, 'pStyle'), 'val');
      let numId = np ? Z.attr(Z.kid(np, 'numId'), 'val') : null, ilvl = np ? Z.attr(Z.kid(np, 'ilvl'), 'val') : null;
      if ((numId == null || ilvl == null) && stNum[sid]) { if (numId == null) numId = stNum[sid].numId; if (ilvl == null) ilvl = stNum[sid].ilvl; }
      if (!numId || numId === '0' || !nums[numId]) continue;
      ilvl = +(ilvl || 0);
      const nm = nums[numId], ab = abs[nm.abs]; if (!ab) continue;
      const L = ab.lv[ilvl]; if (!L) continue;
      const c = cnt[numId] = cnt[numId] || {};
      c[ilvl] = c[ilvl] == null ? (nm.ov[ilvl] ?? L.start) : c[ilvl] + 1;
      for (const k in c) if (+k > ilvl) delete c[k];
      if (L.fmt === 'bullet') { out.set(p, '・' + (L.suff === 'nothing' ? '' : ' ')); continue; }
      const lab = L.text.replace(/%(\d)/g, (m, d) => { const k = +d - 1, LL = ab.lv[k]; const v = c[k] ?? (LL ? LL.start : 1); return fmtNum(v, L.lgl ? 'decimal' : LL ? LL.fmt : 'decimal'); });
      if (lab) out.set(p, lab + (L.suff === 'nothing' ? '' : L.suff === 'space' ? ' ' : '　'));
    }
    return out;
  };
  W.withNo = (runs, blk, doc) => { const lab = runs.length && doc && doc.num && blk && blk._x && blk._x.el && doc.num.get(blk._x.el); return lab ? [{ s: lab, k: '', no: true }].concat(runs) : runs; };
  W.docInfo = (d) => {
    const info = { styleInd: {}, page: null, hasPageNo: false };
    const x = d && d._doc; if (!x) return info;
    const sx = x.zip.text('word/styles.xml');
    info.defSz = 10.5; info.defSp = {};
    if (sx) {
      const root = Z.parseXml(sx);
      const dsz = Z.attr(Z.path(root, 'styles', 'docDefaults', 'rPrDefault', 'rPr', 'sz'), 'val');
      info.defSz = dsz ? +dsz / 2 : 10;   // 既定の指定がないとき、Word は 10pt
      info.defSp = spOf(Z.path(root, 'styles', 'docDefaults', 'pPrDefault', 'pPr', 'spacing'));
      const raw = {}; let defId = null;
      for (const st of Z.all(root, 'style')) {
        const id = Z.attr(st, 'styleId'); raw[id] = st;
        if (Z.attr(st, 'type') === 'paragraph' && /^(1|true|on)$/.test(Z.attr(st, 'default') || '')) defId = id;
      }
      const res = {};
      const get = (id, depth) => {
        if (res[id]) return res[id];
        const st = raw[id]; if (!st || depth > 10) return null;
        const base = get(Z.attr(Z.kid(st, 'basedOn'), 'val'), depth + 1) || {};
        const ppr = Z.kid(st, 'pPr'), rpr = Z.kid(st, 'rPr');
        const sz = Z.attr(Z.kid(rpr, 'sz'), 'val'), b = Z.kid(rpr, 'b'), sg = Z.kid(ppr, 'snapToGrid');
        return (res[id] = {
          ind: Z.kid(ppr, 'ind') || base.ind || null,
          jc: Z.attr(Z.kid(ppr, 'jc'), 'val') || base.jc || '',
          sz: sz ? +sz / 2 : base.sz || 0,
          b: b ? Z.attr(b, 'val') !== '0' : !!base.b,
          sp: { ...(base.sp || {}), ...spOf(Z.kid(ppr, 'spacing')) },
          snap: sg ? !/^(0|false|off)$/.test(Z.attr(sg, 'val') || '') : base.snap,
        });
      };
      for (const id in raw) info.styleInd[id] = get(id, 0);
      if (defId) info.defStyle = info.styleInd[defId];
    }
    const body = Z.path(x.trees['word/document.xml'], 'document', 'body');
    const sp = body && Z.kids(body, 'sectPr').pop();
    if (sp) {
      const g = (el, k) => +(Z.attr(el, k) || 0);
      const sz = Z.kid(sp, 'pgSz'), mar = Z.kid(sp, 'pgMar');
      const dg = Z.kid(sp, 'docGrid'), gt = Z.attr(dg, 'type'), lp = +(Z.attr(dg, 'linePitch') || 0);
      info.grid = (gt === 'lines' || gt === 'linesAndChars' || gt === 'snapToChars') && lp ? { pitch: lp / 20 } : null;
      info.page = { w: g(sz, 'w') || 11906, h: g(sz, 'h') || 16838, top: g(mar, 'top') || 1985, bottom: g(mar, 'bottom') || 1701, left: g(mar, 'left') || 1701, right: g(mar, 'right') || 1701, header: g(mar, 'header') || 851, footer: g(mar, 'footer') || 992 };
    }
    try { info.num = W.numLabels(x); } catch (e) { info.num = null; }
    info.hasPageNo = Object.entries(x.trees).some(([k, t]) => /footer|header/.test(k) && /\bPAGE\b/.test(Z.all(t, 'instrText').map(Z.textOf).join(' ') + ' ' + Z.all(t, 'fldSimple').map((e) => Z.attr(e, 'instr')).join(' ')));
    return info;
  };

  // ---------- PDF（文字を選べる・探せる PDF。字は IPAex明朝を中に入れる） ----------
  let fontBytes = null;
  W.fontBytes = () => {
    if (fontBytes) return fontBytes;
    const el = G.document && G.document.getElementById('ipaexmFont');
    const b64 = el && el.textContent.trim();
    if (!b64) return null;
    const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const ff = G.fflate || require('fflate');
    fontBytes = ff.inflateSync(u8);
    return fontBytes;
  };
  async function pdfLib() {
    if (G.PDFLib && G.fontkit) return { PDFLib: G.PDFLib, fontkit: G.fontkit };
    for (const [id, name] of [['pdfLibSrc', 'PDFLib'], ['fontkitSrc', 'fontkit']]) {
      if (G[name]) continue;
      const s = G.document.getElementById(id); if (!s) throw Z.userError('PDFをつくる部品が入っていません。');
      const sc = G.document.createElement('script'); sc.textContent = s.textContent; G.document.head.appendChild(sc);
    }
    return { PDFLib: G.PDFLib, fontkit: G.fontkit };
  }
  // 1行に入る所で折る（行頭に来てはいけない文字は前の行へ）
  const NOHEAD = '、。，．・：；？！）」』】〕〉》’”ゝゞーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々';
  function layoutRuns(runs, font, size, width, firstIndent) {
    const lines = []; let cur = [], w = 0, lim = width - Math.max(0, firstIndent), x0 = firstIndent;
    const newLine = () => { lines.push({ parts: cur, x0 }); cur = []; w = 0; x0 = 0; lim = width; };
    for (const r of runs) {
      for (const ch of Array.from(W.showText(r.s))) {
        if (ch === '\n') { newLine(); continue; }
        const c = ch === '\t' ? '　' : ch;
        const cw = font.widthOfTextAtSize(c, size);
        if (w + cw > lim + 0.01 && cur.length && !NOHEAD.includes(c)) newLine();
        const l = cur[cur.length - 1];
        if (l && l.k === r.k) { l.s += c; l.w += cw; } else cur.push({ s: c, k: r.k, w: cw });
        w += cw;
      }
    }
    if (cur.length || !lines.length) newLine();
    return lines;
  }
  const COL = { ins: [1, 0, 0], del: [0.9, 0.58, 0], '': [0, 0, 0], gray: [0.5, 0.5, 0.5] };
  // 行の箱（上の端 yTop、高さ lh）の中で、字が上下のまん中に来る字の下の線の位置
  const baseY = (yTop, lh, size) => yTop - lh / 2 - size * 0.35;
  function drawLine(page, PDFLib, font, line, x, y, size) {
    let cx = x + line.x0;
    for (const p of line.parts) {
      const [r, g, b] = COL[p.k];
      page.drawText(p.s, { x: cx, y, size, font, color: PDFLib.rgb(r, g, b) });
      if (p.k === 'del') page.drawLine({ start: { x: cx, y: y + size * 0.32 }, end: { x: cx + p.w, y: y + size * 0.32 }, thickness: Math.max(0.4, Math.min(0.8, size * 0.055)), color: PDFLib.rgb(r, g, b) });
      cx += p.w;
    }
  }
  const paraLines = (runs, blk, doc, font, size, width) => {
    const f = paraForm(blk, doc), ip = W.indentPt(f, size);
    const left = Math.max(0, Math.min(ip.left, width * 0.6)), first = ip.first;
    const ls = layoutRuns(runs, font, size, width - left, first);
    return ls.map((l) => ({ ...l, x0: l.x0 + left, jc: f.jc }));
  };
  // 現改比較表の PDF：A4横、見出し行を各ページに
  W.kaiseiPdf = async (G2, P, title) => {
    const { PDFLib, fontkit } = await pdfLib(); const fb = W.fontBytes(); if (!fb) throw Z.userError('PDFに入れる字の形がありません。');
    const pdf = await PDFLib.PDFDocument.create(); pdf.registerFontkit(fontkit);
    const font = await pdf.embedFont(fb, { subset: true });
    pdf.setTitle(title); pdf.setCreator('SABUN');
    const PW = 841.89, PH = 595.28, M = 42.5, size = 9.5, lh = size * 1.55, pad = 4.25;
    const cw = [326, 326, PW - 2 * M - 652], cx = [M, M + cw[0], M + cw[0] + cw[1]];
    const dA = P.models.a.docInfo, dB = P.models.b.docInfo;
    const hdrH = lh + 6, top = PH - M - 22;
    let page, y;
    const frame = (yTop, yBot) => { // 縦の線と外の枠
      for (const x of [cx[0], cx[1], cx[2], PW - M]) page.drawLine({ start: { x, y: yTop }, end: { x, y: yBot }, thickness: 0.6 });
    };
    let segTop = 0;
    const newPage = () => {
      if (page) { frame(segTop, y); page.drawLine({ start: { x: M, y }, end: { x: PW - M, y }, thickness: 0.6 }); }
      page = pdf.addPage([PW, PH]);
      page.drawText(title, { x: M, y: PH - M - 10, size: 10.5, font });
      const t = top;
      page.drawLine({ start: { x: M, y: t }, end: { x: PW - M, y: t }, thickness: 0.6 });
      ['現　　行', '改　　正', '記　　事'].forEach((s, i) => { const w = font.widthOfTextAtSize(s, size); page.drawText(s, { x: cx[i] + (cw[i] - w) / 2, y: t - lh + 2, size, font }); });
      page.drawLine({ start: { x: M, y: t - hdrH }, end: { x: PW - M, y: t - hdrH }, thickness: 0.6 });
      segTop = t; y = t - hdrH - 2;
    };
    newPage();
    const bottom = M;
    const cellLines = (g, i, size) => {
      const w = cw[i] - 2 * pad;
      if (i === 2) { const kj = (P.kiji && P.kiji[G2.indexOf(g)]) || ''; return kj ? kj.split('\n').flatMap((l) => layoutRuns(plain(l), font, 8.5, w, 0)) : []; }
      if (g.t === 'table') {
        const rows = i === 0 ? (g.rows.some((e) => e.a) ? g.rows : []) : g.rows;
        const out = [];
        for (const e of rows) {
          const cs = i === 0 ? e.oldCells : e.newCells;
          const n = Math.max(1, cs.length), w1 = w / n;
          const per = cs.map((c) => layoutRuns(c, font, size, w1 - 4, 0));
          const h = Math.max(1, ...per.map((l) => l.length));
          for (let k = 0; k < h; k++) out.push({ grid: per.map((l) => l[k] || null), w1, first: k === 0, last: k === h - 1, n });
        }
        return out;
      }
      const runs = i === 0 ? g.oldRuns : g.newRuns, blk = i === 0 ? g.a : (g.b || g.a), doc = i === 0 ? dA : (g.b ? dB : dA);
      if (!runs.length) return [];
      const lab = W.whereText(blk);
      return (lab ? layoutRuns([{ s: `〔${lab}〕`, k: 'gray' }], font, size - 2, w, 0) : []).concat(paraLines(i === 0 ? W.withNo(runs, g.a, dA) : g.b ? W.withNo(runs, g.b, dB) : runs, blk, doc, font, size, w));
    };
    for (const g of G2) {
      // その段落の大きさと行の間（2つの列の行をそろえるので、新の側（無ければ旧の側）の形を使う）
      const fg = g.b || (g.t === 'table' && g.rows.some((e) => e.b)) ? formOf(g, 'n', dA, dB) : formOf(g, 'o', dA, dB);
      const size = W.ktSize(fg.sz), lh = W.ktLh(fg, size);
      const L = [0, 1, 2].map((i) => cellLines(g, i, size));
      const n = Math.max(1, ...L.map((l) => l.length));
      for (let k = 0; k < n; k++) {
        if (y - lh < bottom) newPage();
        for (let i = 0; i < 3; i++) {
          const l = L[i][k]; if (!l) continue;
          const bx = cx[i] + pad, by = baseY(y, lh, size);
          if (l.grid) { // 表の行
            l.grid.forEach((ln, j) => { if (ln) drawLine(page, PDFLib, font, ln, bx + j * l.w1 + 2, by, size); });
            const x0 = bx, x1 = bx + l.w1 * l.n;
            for (let j = 0; j <= l.n; j++) page.drawLine({ start: { x: x0 + j * l.w1, y: y + 1 }, end: { x: x0 + j * l.w1, y: y - lh + 1 }, thickness: 0.4 });
            if (l.first) page.drawLine({ start: { x: x0, y: y + 1 }, end: { x: x1, y: y + 1 }, thickness: 0.4 });
            if (l.last) page.drawLine({ start: { x: x0, y: y - lh + 1 }, end: { x: x1, y: y - lh + 1 }, thickness: 0.4 });
          } else drawLine(page, PDFLib, font, l, bx, i === 2 ? baseY(y, lh, 8.5) : by, i === 2 ? 8.5 : size);
        }
        y -= lh;
      }
      y -= lh * 0.25;
    }
    frame(segTop, y); page.drawLine({ start: { x: M, y }, end: { x: PW - M, y }, thickness: 0.6 });
    return await pdf.save();
  };
  // 見え消しの PDF：改正後の文書の用紙と余白で、段落を上から並べる
  W.miekeshiPdf = async (E, P, notes) => {
    const { PDFLib, fontkit } = await pdfLib(); const fb = W.fontBytes(); if (!fb) throw Z.userError('PDFに入れる字の形がありません。');
    const pdf = await PDFLib.PDFDocument.create(); pdf.registerFontkit(fontkit);
    const font = await pdf.embedFont(fb, { subset: true });
    const dB = P.models.b.docInfo, dA = P.models.a.docInfo, pg = dB.page || { w: 11906, h: 16838, top: 1985, bottom: 1701, left: 1701, right: 1701, header: 851, footer: 992 };
    const PW = pg.w / 20, PH = pg.h / 20, ML = pg.left / 20, MR = pg.right / 20, MT = pg.top / 20, MB = pg.bottom / 20, width = PW - ML - MR;
    pdf.setCreator('SABUN');
    const isHf = (blk) => blk && blk._x && /header|footer/.test(blk._x.part);
    const heads = [], foots = [];
    let page, y, no = 0;
    const deco = () => {
      // ヘッダーは上から、フッターは下の位置から、元の字の大きさと行の間で
      const hfLines = (list) => list.flatMap((g) => { const blk = g.b || g.a, doc = g.b ? dB : dA, f = paraForm(blk, doc), sz = f.sz || 9, lh = W.lineH(f, f.maxSz || sz); return paraLines(g.newRuns, blk, doc, font, sz, width).map((l) => ({ l, sz, lh })); });
      let yh = PH - pg.header / 20;
      for (const { l, sz, lh } of hfLines(heads)) { drawLine(page, PDFLib, font, l, ML + jcOff(l, width, font, sz), baseY(yh, lh, sz), sz); yh -= lh; }
      const fl = hfLines(foots); let yf = pg.footer / 20 + fl.reduce((n, x) => n + x.lh, 0);
      for (const { l, sz, lh } of fl) { drawLine(page, PDFLib, font, l, ML + jcOff(l, width, font, sz), baseY(yf, lh, sz), sz); yf -= lh; }
      if (dB.hasPageNo) { const s = String(no); const w = font.widthOfTextAtSize(s, 9); page.drawText(s, { x: (PW - w) / 2, y: Math.max(12, pg.footer / 20 - 14), size: 9, font }); }
    };
    const newPage = () => { page = pdf.addPage([PW, PH]); no++; y = PH - MT; deco(); };
    const body = [];
    const Bb = P.models.b.blocks;
    const gone = (e) => (e.t === 'del' || e.t === 'movout') && !!W.cannotPlace(e.a, Bb);
    for (const g of W.group(E.filter((e) => !gone(e)))) { const blk = g.t === 'table' ? (g.rows[0].b || g.rows[0].a) : (g.b || g.a); if (isHf(blk)) (/footer/.test(blk._x.part) ? foots : heads).push(g); else body.push(g); }
    // 図：新版の .docx から、図の中身と大きさを取り出す（PNG と JPEG だけ描ける）
    const pics = new Map();
    try {
      const d2 = Z.parseDocx(P.models.b.u8), zip = d2._doc.zip, rels = d2._doc.rels || {};
      for (const b of d2.blocks) for (const rc of (b._x && b._x.rec) || []) {
        if (rc.k !== 'img' || !rc.rid || !rels[rc.rid]) continue;
        const bytes = zip.bytes(rels[rc.rid].target); if (!bytes) continue;
        const h = Z.hashBytes(bytes).slice(0, 6); if (pics.has(h)) continue;
        const ext = rc.run && Z.all(rc.run, 'extent')[0];
        const cx = ext ? +Z.attr(ext, 'cx') / 12700 : 0, cy = ext ? +Z.attr(ext, 'cy') / 12700 : 0;
        const png = bytes[0] === 0x89 && bytes[1] === 0x50, jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
        if (png || jpg) pics.set(h, { bytes, png, cx, cy });
      }
    } catch (e) { /* 図が読めないときは［図］の文字のまま */ }
    const imgOf = async (tok) => {
      const m = /［画像 ([^］]+)］/.exec(tok); const pc = m && pics.get(m[1]); if (!pc) return null;
      if (!pc.emb) pc.emb = pc.png ? await pdf.embedPng(pc.bytes) : await pdf.embedJpg(pc.bytes);
      return pc;
    };
    newPage();
    const need = (h) => { if (y - h < MB) newPage(); };
    for (const g of body) {
      if (g.t === 'table') {
        for (const e of g.rows) for (const cs of (e.mkRows || [e.newCells])) {
          // 表の中の字：その行の最初のセルの段落の大きさと行の間
          const rb = e.b || e.a, cp = rb && rb._x && rb._x.cells && rb._x.cells[0] && rb._x.cells[0].paras[0];
          const f = paraFormEl(cp ? cp.el : null, e.b ? dB : dA), sz = f.sz || 10.5, lh = W.lineH(f, f.maxSz || sz);
          const n = Math.max(1, cs.length), w1 = width / n;
          const per = cs.map((c) => layoutRuns(c, font, sz, w1 - 8, 0)), h = Math.max(1, ...per.map((l) => l.length));
          // 行がページの残りに入らないときは次のページへ（1ページより高い行は、そのまま続けて描く）
          if (h * lh + 3 <= PH - MT - MB) need(h * lh + 3);
          const yt = y;
          per.forEach((ls, j) => ls.forEach((l, k) => drawLine(page, PDFLib, font, l, ML + j * w1 + 4, baseY(yt - 1.5 - k * lh, lh, sz), sz)));
          const yb = yt - h * lh - 3;
          for (let j = 0; j <= n; j++) page.drawLine({ start: { x: ML + j * w1, y: yt }, end: { x: ML + j * w1, y: yb }, thickness: 0.5 });
          page.drawLine({ start: { x: ML, y: yt }, end: { x: ML + width, y: yt }, thickness: 0.5 });
          page.drawLine({ start: { x: ML, y: yb }, end: { x: ML + width, y: yb }, thickness: 0.5 });
          y = yb;
        }
        y -= 6; continue;
      }
      const blk = g.b || g.a, doc = g.b ? dB : dA, f = paraForm(blk, doc), size = f.sz || dB.defSz || 10.5, lh = W.lineH(f, f.maxSz || size), gap = W.paraGap(f, size);
      if (y < PH - MT - 0.5) y -= gap.before;   // ページの頭では前の空きを入れない
      // 図のある段落は、文字と図を順に並べる（消した図は［図］の取り消し線の文字のまま）
      const parts = []; let cur = [];
      for (const r of (g.newRuns.length ? (g.b ? W.withNo(g.newRuns, g.b, dB) : g.newRuns) : plain(' '))) {
        const bits = r.k === 'del' ? [r.s] : r.s.split(/(［画像 [^］]+］)/);
        bits.forEach((t, i) => { if (!t) return; if (r.k !== 'del' && i % 2) { if (cur.length) parts.push(cur); cur = []; parts.push({ img: t, k: r.k }); } else cur.push({ s: t, k: r.k }); });
      }
      if (cur.length) parts.push(cur);
      for (const pt of parts) {
        const pc = pt.img ? await imgOf(pt.img) : null;
        if (pt.img && pc) {
          let w = pc.cx || 200, h = pc.cy || 120; const sc = Math.min(1, width / w, (PH - MT - MB) / h); w *= sc; h *= sc;
          need(h + 6);
          const x = ML + (f.jc === 'center' ? (width - w) / 2 : f.jc === 'right' ? width - w : W.indentPt(f, size).left);
          page.drawImage(pc.emb, { x, y: y - h - 2, width: w, height: h });
          if (pt.k === 'ins') page.drawRectangle({ x, y: y - h - 2, width: w, height: h, borderColor: PDFLib.rgb(1, 0, 0), borderWidth: 1.5 });
          y -= h + 6; continue;
        }
        const ls = paraLines(pt.img ? [{ s: pt.img, k: pt.k }] : pt, blk, doc, font, size, width);
        for (const l of ls) { need(lh); drawLine(page, PDFLib, font, l, ML + jcOff(l, width, font, size), baseY(y, lh, size), size); y -= lh; }
      }
      y -= gap.after;
    }
    if (notes && notes.length) {
      need(30); y -= 10;
      for (const t of ['【SABUNの注記】この見え消しについて'].concat(notes.map((s) => '・' + s))) for (const l of layoutRuns(plain(t), font, 9.5, width, 0)) { need(15); drawLine(page, PDFLib, font, { ...l, parts: l.parts.map((p) => ({ ...p, k: '' })) }, ML, y - 9.5, 9.5); y -= 15; }
    }
    return await pdf.save();
  };
  const jcOff = (l, width, font, size) => {
    if (!l.jc) return 0;
    const w = l.parts.reduce((n, p) => n + p.w, 0) + l.x0;
    return l.jc === 'center' ? Math.max(0, (width - w) / 2) : Math.max(0, width - w);
  };

  // ---------- 確かめ：赤字だけを残す／取り消し線だけを残すと、新版・旧版の文字に戻るか ----------
  W.selfCheck = (E, opt) => {
    const nrm = Z.normalizer({ ...opt, ws: true });
    let okNew = 0, okOld = 0, n = 0; const bad = [];
    for (const e of E) {
      if (!e.changed) continue; n++;
      const keep = (runs, drop) => runs.filter((r) => r.k !== drop).map((r) => r.s).join('');
      const nw = e.newCells ? e.newCells.map((c) => keep(c, 'del')).filter((x) => x).join(' ｜ ') : keep(e.newRuns, 'del');
      const od = e.newCells ? e.newCells.map((c) => keep(c, 'ins')).filter((x) => x).join(' ｜ ') : keep(e.newRuns, 'ins');
      const tx = (blk) => (blk.cells ? blk.cells.filter((x) => x).join(' ｜ ') : blk.text);
      const wantN = e.b && e.t !== 'del' && e.t !== 'movout' ? tx(e.b) : '', wantO = e.a && e.t !== 'ins' && e.t !== 'movin' ? tx(e.a) : '';
      if (nrm(nw) === nrm(wantN)) okNew++; else bad.push(['新', e]);
      if (nrm(od) === nrm(wantO)) okOld++; else bad.push(['旧', e]);
    }
    return { n, okNew, okOld, bad };
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

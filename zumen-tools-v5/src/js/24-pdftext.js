// PDF の文字（pdf.js の getTextContent の結果）から、行と段落を組み立てる
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const LATIN = /[A-Za-z0-9]$/, LATIN0 = /^[A-Za-z0-9]/;
  // 箇条書き・条文などの、段落の始まりらしい書き出し
  // （5Ch）のような記号、123.5 のような小数、2026-12 のような日付は、段落の始まりと見なさない（版5.10）
  const HEAD = /^(第\s*[0-9０-９一二三四五六七八九十百]+\s*[条章節項款]|[（(](?:[0-9０-９]{1,3}|[一二三四五六七八九十]{1,3}|[ア-ンｱ-ﾝ]|[a-zａ-ｚA-ZＡ-Ｚ])[)）]|[0-9０-９]{1,3}(?:[.．](?![0-9０-９])|[、)）])\s*|[①-⑳㉑-㉟]|[・●○■□◆◇▶▷※★☆→]\s*|[ア-ン][.．、]|[a-zａ-ｚ][.．)）](?![0-9０-９a-z]))/;
  const PAGE_NO = /^[\s\-–—－‐ー―]*(?:p(?:age)?\.?\s*)?[0-9０-９]{1,4}(?:\s*[\/／]\s*[0-9０-９]{1,4})?[\s\-–—－‐ー―]*$/i;

  // 次の行の最初の「途中で折り返せないかたまり」（123.5kHz、（5Ch）、_20261220.xlsx など）の幅のめやす（版5.10）
  const leadW = (t, h) => {
    const m = t.match(/^[（(「『【［\[〔]*[A-Za-z0-9０-９Ａ-Ｚａ-ｚ.,_\-:\/%#&+=@~．，＿－：／％]+[）)」』】］\]〕]?[。、，．]?/) || t.match(/^[（(「『【［\[〔]+.[^\s]?[）)」』】］\]〕]?[。、]?/);
    if (!m) return h * 1.2;
    let w = 0; for (const ch of m[0]) w += /[\x20-\x7e]/.test(ch) ? h * 0.55 : h; return w + h * 0.2;
  };
  // 前の行が右端まで詰まっているか：右端に届いているか、次の行の最初のかたまりが入らなかったか
  const isFull = (prev, nextText, right) => prev.x1 >= right - prev.h * 2.2 || (nextText != null && prev.x1 + leadW(nextText, prev.h) >= right - prev.h * 0.6);
  // pages: [{ no, w, h, items: [{ str, x, y(基線, 上から), w, h(文字の高さ) }] }]
  Z.pdfLines = (page) => {
    const its = page.items.filter((it) => it.str && it.str.trim() !== '' && it.h > 0);
    its.sort((p, q) => p.y - q.y || p.x - q.x);
    const lines = [];
    for (const it of its) {
      // 基線が近い（文字の高さの半分以内）既存の行に入れる
      let L = null;
      for (let k = lines.length - 1; k >= 0 && k >= lines.length - 4; k--) {
        const l = lines[k]; if (Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5) { L = l; break; }
      }
      if (!L) { L = { y: it.y, h: it.h, items: [] }; lines.push(L); }
      L.items.push(it); L.h = Math.max(L.h, it.h);
    }
    for (const l of lines) {
      l.items.sort((p, q) => p.x - q.x);
      let s = '', prev = null;
      for (const it of l.items) {
        if (prev) {
          const gap = it.x - (prev.x + prev.w);
          if (gap > l.h * 1.5) s += '  ';
          else if (gap > l.h * 0.22 && (LATIN.test(s) || LATIN0.test(it.str))) s += ' ';
        }
        s += it.str; prev = it;
      }
      l.text = s.replace(/\s+$/, '');
      // 表の列：文字の高さの 0.9 倍より広い隙間で、行を区切り（segs）に分ける（版5.10）
      l.segs = []; let sg = null, pv = null;
      for (const it of l.items) {
        if (!sg || it.x - (pv.x + pv.w) > l.h * 0.9) { sg = { text: '', x0: it.x, x1: it.x + it.w }; l.segs.push(sg); }
        else if (it.x - (pv.x + pv.w) > l.h * 0.22 && (LATIN.test(sg.text) || LATIN0.test(it.str))) sg.text += ' ';
        sg.text += it.str; sg.x1 = Math.max(sg.x1, it.x + it.w); pv = it;
      }
      for (const g of l.segs) g.text = g.text.trim();
      l.segs = l.segs.filter((g) => g.text);
      l.x0 = l.items[0].x; l.x1 = Math.max(...l.items.map((i) => i.x + i.w));
      l.top = l.y - l.h * 0.85; l.page = page.no;
    }
    return lines;
  };

  // 段落にまとめる。opt.unit === 'line' なら行のまま
  Z.pdfBlocks = (pages, opt) => {
    opt = opt || {};
    const all = pages.map((p) => Z.pdfLines(p));
    // ヘッダー・フッター：ページの最初と最後の2行で、半分以上のページに（数字を除いて）同じ文字で出るもの
    const skip = new Set();
    if (opt.skipHf !== false && pages.length >= 2) {
      const cnt = new Map(), key = (t) => t.replace(/[0-9０-９]+/g, '#').replace(/\s+/g, '');
      // ページの上下の端（高さの 9% 以内）にある行だけを候補にする
      const edge = (ls, pi) => { const h = pages[pi].h; return [...ls.slice(0, 2), ...ls.slice(-2)].filter((l) => l.y < h * 0.09 || l.top > h * 0.91); };
      all.forEach((ls, pi) => { const c = new Set(); edge(ls, pi).forEach((l) => c.add(key(l.text))); c.forEach((k) => cnt.set(k, (cnt.get(k) || 0) + 1)); });
      const need = Math.max(2, Math.ceil(pages.length * 0.5));
      all.forEach((ls, pi) => {
        edge(ls, pi).forEach((l) => { if (cnt.get(key(l.text)) >= need || PAGE_NO.test(l.text)) skip.add(l); });
      });
    }
    const blocks = [];
    let hidden = 0, carry = null; // ページをまたぐ段落（前のページの最後の段落）
    // 段落の始まりを1字下げる文書か（版5.10）：「。」で終わる短い行（段落の終わり）の次の行のうち、字下げしている行が多ければそう見なす。
    // そういう文書では、行末がちょうど「。」でも、次の行が字下げも見出しも無ければ同じ段落の続きとする
    const indentOf = (l, left) => /^[\u3000]/.test(l.text) || l.x0 >= left + l.h * 0.6;
    let nIn = 0, nStart = 0;
    all.forEach((ls) => {
      const b = ls.filter((l) => !skip.has(l) && l.segs.length <= 1); if (b.length < 3) return;
      const left = Math.min(...b.map((l) => l.x0)), rt = Math.max(...b.map((l) => l.x1));
      b.forEach((l, k) => { if (!k || HEAD.test(l.text)) return; const p = b[k - 1]; if (p.x1 < rt - p.h * 3 && /[。．]$/.test(p.text)) { nStart++; if (indentOf(l, left)) nIn++; } });
    });
    const indentDoc = nStart >= 4 && nIn >= nStart * 0.5;
    all.forEach((lines, pi) => {
      const page = pages[pi];
      const body = lines.filter((l) => { if (skip.has(l)) { hidden++; return false; } return true; });
      // 本文の右端：表や図の行は右に広いことがあるので、1つの区切りだけの長めの行の右端の 90% 点を使う（版5.10）
      const right = (() => {
        const xs = body.filter((l) => l.segs.length <= 1 && l.text.length >= 8).map((l) => l.x1).sort((p, q) => p - q);
        if (xs.length >= 3) return xs[Math.floor((xs.length - 1) * 0.9)];
        return body.length ? Math.max(...body.map((l) => l.x1)) : page.w;
      })();
      const left = body.length ? Math.min(...body.map((l) => l.x0)) : 0;
      // 表（版5.10）：区切りが2つ以上ある行が続く所を表と見なし、セルの中の折り返しを列ごとにつなぎ直して、表の1行を1つの段落にする（隣の列の文字が混ざらないように）
      const tableOf = opt.unit === 'line' ? new Map() : tableCells(body, page, right);
      // ページの頭の1区切りの行で、前のページの最後の表の行のどれかの列の位置にあるものは、その行の続き（版5.10）
      const lastB = blocks[blocks.length - 1];
      if (opt.unit !== 'line' && lastB && lastB.table && lastB.cells && lastB.page === page.no - 1) {
        let k = 0;
        while (k < body.length && !tableOf.has(body[k]) && body[k].segs.length <= 1 && body[k].x0 > lastB.cells[0].x + body[k].h * 1.5) {
          const l = body[k], g = l.segs[0] || { text: l.text, x0: l.x0, x1: l.x1 };
          if (!lastB.cells.some((c) => Math.abs(c.x - g.x0) <= l.h * 3)) break;
          const box = { page: page.no, x: g.x0, y: l.top, w: g.x1 - g.x0, h: l.h * 1.15 };
          blocks[blocks.length - 1] = mergeRow(blocks[blocks.length - 1], { cells: [{ x: g.x0, text: g.text, boxes: [box], parts: [{ t: g.text, box }] }] }, l.h);
          tableOf.set('in:' + k, true); k++;
        }
      }
      let cur = null;
      const close = () => { if (cur) { blocks.push(cur); cur = null; } };
      body.forEach((l, k) => {
        const box = { page: page.no, x: l.x0, y: l.top, w: l.x1 - l.x0, h: l.h * 1.15 };
        if (tableOf.has(l)) {   // 表の最初の行で、その表の行を全部出す。ページの頭で前のページの表の行の続きなら、その行につなぐ
          close(); carry = null;
          for (const c of tableOf.get(l)) {
            const last = blocks[blocks.length - 1];
            if (c.cont && k === 0 && last && last.table && last.cells && last.page === page.no - 1) { blocks[blocks.length - 1] = mergeRow(last, c, l.h); continue; }
            blocks.push(c);
          }
          return;
        }
        if (tableOf.has('in:' + k)) return;   // 表の中の行（セルは出し済み）
        if (opt.unit === 'line') { blocks.push({ text: l.text, page: page.no, boxes: [box], loc: `p.${page.no}` }); return; }
        // 前のページの最後の段落が文の途中で終わっていれば、このページの最初の行をつなげる
        const carryFull = carry && (carry.full || isFull(carry.last, l.text, carry.right));
        const carryEnd = carry && /[。．.!！?？:：]$/.test(carry.b.text) && !(indentDoc && carryFull && /[。．]$/.test(carry.b.text) && !indentOf(l, left));
        if (k === 0 && carry && carryFull && !carryEnd && !HEAD.test(l.text) && Math.abs(l.x0 - carry.b.x0c) <= l.h * 1.5) {
          const b = carry.b; blocks.pop(); cur = b;
          const sep = LATIN.test(cur.text) && LATIN0.test(l.text) ? ' ' : '';
          cur.text += sep + l.text; cur.boxes.push(box); cur.parts.push({ t: sep + l.text, box }); cur.lines++; cur.x0c = l.x0; carry = null; return;
        }
        if (cur) {
          const prev = body[k - 1];
          const gap = l.y - prev.y;
          const full = isFull(prev, l.text, right);                      // 前の行が右端まで詰まっている（次の行の最初のかたまりが入らなかったときも）
          // ぶら下げの字下げ（版5.10）：「(ア)」「1.」などで始まる段落の2行目は、見出しの記号の後ろの位置から始まることがある
          const hang = cur.lines === 1 && HEAD.test(cur.text) && l.x0 > cur.x0f && l.x0 <= cur.x0f + l.h * 6;
          const sameIndent = Math.abs(l.x0 - cur.x0c) <= l.h * 1.2 || (cur.lines === 1 && l.x0 < cur.x0f && l.x0 >= left - 1) || hang;
          // 行末が「。」：字下げの文書で、右端まで詰まっていて、次の行が字下げしていなければ、段落の続き
          const endPunct = /[。．.!！?？:：]$/.test(prev.text) && !(indentDoc && full && /[。．]$/.test(prev.text) && (!indentOf(l, left) || (cur.hang && Math.abs(l.x0 - cur.x0c) <= l.h * 0.5) || hang));
          const join = gap > 0 && gap < Math.max(prev.h, l.h) * 2.0 && full && !endPunct && !HEAD.test(l.text) && (sameIndent || l.x0 <= cur.x0f + l.h * 0.3);
          if (join && hang) cur.hang = true;
          if (join) {
            const sep = LATIN.test(cur.text) && LATIN0.test(l.text) ? ' ' : '';
            cur.text = cur.text.replace(/-$/, LATIN0.test(l.text) && /[a-z]-$/.test(cur.text) ? '' : '-') + sep + l.text;
            cur.boxes.push(box); cur.parts.push({ t: sep + l.text, box }); cur.lines++; cur.x0c = l.x0; return;
          }
          close();
        }
        cur = { text: l.text, page: page.no, boxes: [box], parts: [{ t: l.text, box }], lines: 1, x0f: l.x0, x0c: l.x0 };
      });
      const lastLine = body[body.length - 1];
      close();
      carry = blocks.length && lastLine && blocks[blocks.length - 1].boxes.some((x) => x.page === page.no) ? { b: blocks[blocks.length - 1], full: lastLine.x1 >= right - lastLine.h * 2.2, last: lastLine, right } : null;
    });
    for (const b of blocks) { b.loc = `p.${b.page}`; delete b.lines; delete b.x0f; delete b.x0c; delete b.hang; delete b.cells; delete b.cont; }
    return { blocks, hidden };
  };

  // 表（版5.10）。戻り値：Map（表の最初の行 → 表の行ごとの段落の並び、'in:行の番号' → 表の中の行）
  function tableCells(body, page, right) {
    const res = new Map();
    const multi = (l) => l.segs.length >= 2;
    for (let i = 0; i < body.length; i++) {
      if (!multi(body[i])) continue;
      // 区切りが2つ以上の行から始めて、間の1区切りの行（どれかの列の中に収まるもの）も含めて、続くかぎり表とする
      let j = i, cols = [];
      const addCols = (l) => { for (const g of l.segs) { if (!cols.some((c) => Math.abs(c - g.x0) <= l.h * 1.5)) cols.push(g.x0); } cols.sort((p, q) => p - q); };
      addCols(body[i]);
      while (j + 1 < body.length) {
        const n = body[j + 1], pv = body[j], gap = n.y - pv.y;
        if (gap > Math.max(n.h, pv.h) * 3.2) break;
        if (multi(n)) { addCols(n); j++; continue; }
        // 1区切りの行：列の境目をまたがない（ある列の始まりから次の列の始まりの手前まで）なら表の中
        const ci = cols.findIndex((c, q) => n.x0 >= c - n.h * 1.5 && (q + 1 >= cols.length || n.x1 <= cols[q + 1] + n.h * 0.3));
        const nextMulti = body.slice(j + 2, j + 5).some(multi);
        if (ci >= 0 && (ci > 0 || nextMulti)) { j++; continue; }
        break;
      }
      if (cols.length < 2 || j - i < 0) continue;
      const run = body.slice(i, j + 1);
      if (run.filter(multi).length < 2 && run.length < 2) continue;
      // 行（表の横の並び）の切れ目：行の間が広い所、または一番左の列に文字が出た所
      const pitch = Math.min(...run.slice(1).map((l, q) => l.y - run[q].y), run[0].h * 1.6);   // セルの中の行の間
      const colOf = (x) => { let c = 0; for (let q = 0; q < cols.length; q++) if (x >= cols[q] - run[0].h * 0.8) c = q; return c; };
      const rows = []; let row = null, prevHas0 = true;
      run.forEach((l, q) => {
        const segs = l.segs.length ? l.segs : [{ text: l.text, x0: l.x0, x1: l.x1 }];
        const has0 = segs.some((g) => colOf(g.x0) === 0);
        const gap = q ? l.y - run[q - 1].y : 0;
        if (!row || gap > pitch * 1.25 || has0) { row = new Map(); rows.push(row); }   // 一番左の列（条の番号など）に文字が出たら新しい行
        for (const g of segs) {
          const c = colOf(g.x0); let cell = row.get(c);
          if (!cell) row.set(c, cell = { text: '', page: page.no, boxes: [], parts: [], table: true });
          const sep = LATIN.test(cell.text) && LATIN0.test(g.text) ? ' ' : '';
          const box = { page: page.no, x: g.x0, y: l.top, w: g.x1 - g.x0, h: l.h * 1.15 };
          cell.text += sep + g.text; cell.boxes.push(box); cell.parts.push({ t: sep + g.text, box });
        }
        prevHas0 = has0;
      });
      // 表の1行を1つの段落にする（rowBlock）。最初の行に一番左の列の文字が無いときは、前のページから続く行（cont）
      const cells = rows.map((r, q) => { const b = rowBlock([...r.keys()].sort((p, w) => p - w).map((c) => ({ x: cols[c], ...r.get(c) })), page.no); if (!q && !r.has(0)) b.cont = true; return b; });
      res.set(run[0], cells);
      for (let q = i + 1; q <= j; q++) res.set('in:' + q, true);
      i = j;
    }
    return res;
  }

  // 表の1行の段落：セルの間は全角の空白（空白を無視して比べるときは、列の切れ目が版ごとに違っても同じと見なす）
  function rowBlock(cs, pageNo) {
    const b = { text: '', page: pageNo, boxes: [], parts: [], table: true, cells: cs };
    cs.forEach((c, q) => { const sep = q ? '\u3000' : ''; b.text += sep + c.text; b.boxes.push(...c.boxes); c.parts.forEach((p, w) => b.parts.push(w ? p : { ...p, t: sep + p.t })); });
    return b;
  }
  // ページをまたいだ表の行：次のページの続きのセルを、同じ位置の列のセルの後ろにつなぐ
  function mergeRow(prev, cont, h) {
    const cs = prev.cells.map((c) => ({ ...c, boxes: c.boxes.slice(), parts: c.parts.slice() }));
    for (const c of cont.cells) {
      let best = null, bd = Infinity; for (const p of cs) { const d = Math.abs(p.x - c.x); if (d < bd) { bd = d; best = p; } }
      if (best && bd <= h * 3) { const sep = LATIN.test(best.text) && LATIN0.test(c.text) ? ' ' : ''; best.text += sep + c.text; best.boxes.push(...c.boxes); best.parts.push(...c.parts.map((p, w) => (w ? p : { ...p, t: sep + p.t }))); }
      else cs.push({ ...c });
    }
    cs.sort((p, q) => p.x - q.x);
    return rowBlock(cs, prev.page);
  }

  // pdf.js の文書から、ページごとの文字の並びを取り出す
  Z.pdfPagesText = async (doc, onPage) => {
    const pdfjsLib = Z.env ? Z.env.pdfjsLib : G.pdfjsLib;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items) {
        if (!it.str) continue;
        const t = pdfjsLib.Util.transform(vp.transform, it.transform);
        const fh = Math.hypot(t[2], t[3]) || Math.abs(it.height) || 10;
        // 縦書き・回転した文字は、おおよその位置だけ
        const rot = Math.abs(t[1]) > Math.abs(t[0]);
        const w = rot ? fh * it.str.length : (it.width * vp.scale) || fh * it.str.length * 0.6;
        items.push({ str: it.str, x: t[4], y: t[5], w: Math.abs(w), h: fh });
      }
      pages.push({ no: i, w: vp.width, h: vp.height, items });
      page.cleanup();
      if (onPage) await onPage(i, doc.numPages);
    }
    return pages;
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

// PDF の文字（pdf.js の getTextContent の結果）から、行と段落を組み立てる
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const LATIN = /[A-Za-z0-9]$/, LATIN0 = /^[A-Za-z0-9]/;
  // 箇条書き・条文などの、段落の始まりらしい書き出し
  const HEAD = /^(第[0-9０-９一二三四五六七八九十百]+[条章節項款]|[（(][0-9０-９一二三四五六七八九十a-zａ-ｚア-ン]+[)）]|[0-9０-９]+[.．、)）]\s*|[①-⑳㉑-㉟]|[・●○■□◆◇▶▷※★☆→-]\s*|[ア-ン][.．、]|[a-zａ-ｚ][.．)）])/;
  const PAGE_NO = /^[\s\-–—－‐ー―]*(?:p(?:age)?\.?\s*)?[0-9０-９]{1,4}(?:\s*[\/／]\s*[0-9０-９]{1,4})?[\s\-–—－‐ー―]*$/i;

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
    all.forEach((lines, pi) => {
      const page = pages[pi];
      const body = lines.filter((l) => { if (skip.has(l)) { hidden++; return false; } return true; });
      const right = body.length ? Math.max(...body.map((l) => l.x1)) : page.w;
      const left = body.length ? Math.min(...body.map((l) => l.x0)) : 0;
      let cur = null;
      const close = () => { if (cur) { blocks.push(cur); cur = null; } };
      body.forEach((l, k) => {
        const box = { page: page.no, x: l.x0, y: l.top, w: l.x1 - l.x0, h: l.h * 1.15 };
        if (opt.unit === 'line') { blocks.push({ text: l.text, page: page.no, boxes: [box], loc: `p.${page.no}` }); return; }
        // 前のページの最後の段落が文の途中で終わっていれば、このページの最初の行をつなげる
        if (k === 0 && carry && carry.full && !/[。．.!！?？:：]$/.test(carry.b.text) && !HEAD.test(l.text) && Math.abs(l.x0 - carry.b.x0c) <= l.h * 1.5) {
          const b = carry.b; blocks.pop(); cur = b;
          const sep = LATIN.test(cur.text) && LATIN0.test(l.text) ? ' ' : '';
          cur.text += sep + l.text; cur.boxes.push(box); cur.lines++; cur.x0c = l.x0; carry = null; return;
        }
        if (cur) {
          const prev = body[k - 1];
          const gap = l.y - prev.y;
          const full = prev.x1 >= right - prev.h * 2.2;                 // 前の行が右端まで詰まっている
          const sameIndent = Math.abs(l.x0 - cur.x0c) <= l.h * 1.2 || (cur.lines === 1 && l.x0 < cur.x0f && l.x0 >= left - 1);
          const endPunct = /[。．.!！?？:：]$/.test(prev.text);
          const join = gap > 0 && gap < Math.max(prev.h, l.h) * 2.0 && full && !endPunct && !HEAD.test(l.text) && (sameIndent || l.x0 <= cur.x0f + l.h * 0.3);
          if (join) {
            const sep = LATIN.test(cur.text) && LATIN0.test(l.text) ? ' ' : '';
            cur.text = cur.text.replace(/-$/, LATIN0.test(l.text) && /[a-z]-$/.test(cur.text) ? '' : '-') + sep + l.text;
            cur.boxes.push(box); cur.lines++; cur.x0c = l.x0; return;
          }
          close();
        }
        cur = { text: l.text, page: page.no, boxes: [box], lines: 1, x0f: l.x0, x0c: l.x0 };
      });
      const lastLine = body[body.length - 1];
      close();
      carry = blocks.length && lastLine && blocks[blocks.length - 1].boxes.some((x) => x.page === page.no) ? { b: blocks[blocks.length - 1], full: lastLine.x1 >= right - lastLine.h * 2.2 } : null;
    });
    for (const b of blocks) { b.loc = `p.${b.page}`; delete b.lines; delete b.x0f; delete b.x0c; }
    return { blocks, hidden };
  };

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

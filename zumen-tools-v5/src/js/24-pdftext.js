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
  // 行の文字・区切り（segs）・左右の端を作る（2段組みで行を左右に分けたときにも使う）
  function finishLine(l, pageNo) {
    l.items.sort((p, q) => p.x - q.x);
    let s = '', prev = null;
    for (const it of l.items) {
      if (prev) {
        const gap = it.x - (prev.x + prev.w);
        if (gap > l.h * 1.5) s += '  ';
        else if (gap > l.h * 0.9 && !LATIN.test(s) && !LATIN0.test(it.str)) s += '　';   // 版5.18：和文どうしの間の1字分ほどの空き（用語と説明の間など）は、全角の空白1つにする（つなげて読まれないように）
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
    l.top = l.y - l.h * 0.85; l.page = pageNo;
    return l;
  }
  // 2段組み（版5.11）：ページの真ん中あたりに、どの行もまたがない縦の隙間（段の間）があり、その左右に本文が並ぶ所を見つけ、
  // 左の段を上から下まで読んでから右の段を読む順に並べ替える。段をまたぐ行（見出しなど）があれば、そこで区切って別々に並べる。
  // 表（行の頭が左右でそろう、片側に列が2つ以上ある）とは区別する
  function columnize(lines, page) {
    if (lines.length < 8) return lines;
    const xs0 = Math.min(...lines.map((l) => l.x0)), xs1 = Math.max(...lines.map((l) => l.x1)), W = xs1 - xs0;
    if (W < page.w * 0.4) return lines;
    // 段の候補の行：区切りがどれも本文の幅の 60% より狭い行
    // ページの上下の端（高さの 6% 以内）の行（ヘッダー・フッター・ページ番号）は、段の間を探すときに使わない（版5.16：真ん中のページ番号が段の間をふさがないように）
    const edge = (l) => l.y < page.h * 0.06 || l.top > page.h * 0.94;
    const cand = lines.filter((l) => !edge(l) && l.segs.length && l.segs.every((g) => g.x1 - g.x0 < W * 0.6));
    if (cand.length < 6) return lines;
    // 真ん中（本文の幅の 30〜70%）で、候補の行の区切りがどれもまたがない、いちばん広い隙間
    const lo = xs0 + W * 0.3, hi = xs0 + W * 0.7, step = 0.5;
    let best = null, run = null;
    for (let x = lo; x <= hi; x += step) {
      const free = !cand.some((l) => l.segs.some((g) => g.x0 < x && g.x1 > x));
      if (free) { if (!run) run = { a: x, b: x }; run.b = x; } else run = null;
      if (run && (!best || run.b - run.a > best.b - best.a)) best = { ...run };
    }
    const h0 = cand[0].h;
    if (!best || best.b - best.a < h0 * 0.6) return lines;
    const gx = (best.a + best.b) / 2;
    const split = (l) => {   // 段の間で、行を左と右に分ける
      const L = l.items.filter((it) => it.x + it.w / 2 < gx), R = l.items.filter((it) => it.x + it.w / 2 >= gx);
      const mk = (items, side) => finishLine({ y: l.y, h: l.h, items, side }, l.page);
      return [L.length ? mk(L, 'L') : null, R.length ? mk(R, 'R') : null];
    };
    const crosses = (l) => l.items.some((it) => it.x < gx - 1 && it.x + it.w > gx + 1);
    // 段をまたぐ行で区切った範囲ごとに
    const out = []; let reg = [];
    const flush = () => {
      if (!reg.length) return;
      const parts = reg.map(split), Ls = parts.map((p) => p[0]).filter(Boolean), Rs = parts.map((p) => p[1]).filter(Boolean);
      const ok = Ls.length >= 3 && Rs.length >= 3 && isColumns(Ls, Rs, gx);
      if (!ok) { out.push(...reg); reg = []; return; }
      const cl = (a) => { const x0 = Math.min(...a.map((l) => l.x0)); const xs = a.filter((l) => l.text.length >= 6).map((l) => l.x1).sort((p, q) => p - q); const x1 = xs.length ? xs[Math.floor((xs.length - 1) * 0.9)] : Math.max(...a.map((l) => l.x1)); a.forEach((l) => { l.L = x0; l.R = x1; }); };
      // 段ごとに、文字を行にまとめ直す（版5.16：隣の段の行と高さが近いために、隣の段の行にまとめられていた文字を、自分の段の行に戻す。段の中の小さな表のセルの高さのずれも、ここでそろう）
      const page0 = reg[0].page, its = reg.flatMap((l) => l.items);
      const L2 = groupLines(its.filter((it) => it.x + it.w / 2 < gx), page0, { side: 'L' }), R2 = groupLines(its.filter((it) => it.x + it.w / 2 >= gx), page0, { side: 'R' });
      cl(L2); cl(R2); L2.forEach((l) => (l.col = 1)); R2.forEach((l) => (l.col = 2));
      out.push(...L2, ...R2); reg = [];
    };
    // 端の行は分けない（分けると、ヘッダーとして除けなくなる）
    for (const l of lines) { if (crosses(l) || edge(l)) { flush(); out.push(l); } else reg.push(l); }
    flush();
    return out;
  }
  // 表のセルの縦の位置のずれ（版5.16）：となり合う2行の高さの差が文字の高さの 0.8 倍より小さく、左右に重ならず、片方が短い（10字まで、表の見出しの列など）なら、1行にまとめる。
  // 1列目を縦の真ん中にそろえた表で、1列目の文字が、ほかの列の行と行の間の高さに出るときのため
  function mergeOffset(lines) {
    const out = [];
    for (let k = 0; k < lines.length; k++) {
      const l = lines[k], n = lines[k + 1];
      if (n && (l.col || 0) === (n.col || 0) && l.page === n.page) {
        const dy = n.y - l.y, h = Math.max(l.h, n.h);
        const apart = n.x1 < l.x0 - h * 0.5 || n.x0 > l.x1 + h * 0.5;
        const short = (x) => x.text.replace(/\s/g, '').length <= 10;
        if (dy > 0 && dy < h * 0.8 && apart && (short(l) || short(n))) {
          const m = finishLine({ y: l.y, h, items: [...l.items, ...n.items], side: l.side }, l.page);
          if (l.col) { m.col = l.col; m.L = l.L; m.R = l.R; }
          out.push(m); k++; continue;
        }
      }
      out.push(l);
    }
    return out;
  }
  // 段か表か：片側に列の始まりが2つ以上ある、または段落（行の間が開く所）の始まりが左右でそろうなら表
  function isColumns(Ls, Rs, gx) {
    const h = Ls[0].h;
    const starts = (a) => { const x0 = Math.min(...a.map((l) => l.x0)); return a.filter((l) => l.x0 > x0 + h * 3).length / a.length; };
    if (starts(Ls) > 0.25 || starts(Rs) > 0.25) return false;   // 字下げ（1〜2字）より右から始まる行が多い＝列が2つ以上
    // 版5.18：「地上子　軌道内に…」「2　本文」のように、短い語（6字まで）の後ろを空けて本文が続く行は、表の行ではなく用語の説明・項の番号なので数えない
    const label = (l) => l.segs.length === 2 && l.segs[0].text.replace(/\s/g, '').length <= 6 && l.segs[1].text.length >= 6;
    const multi = (a) => a.filter((l) => l.segs.length >= 2 && !label(l)).length / a.length;
    // 段の中の小さな表（版5.16）：区切りが2つ以上の行が、続いた1〜2か所のかたまり（2行以上）で、ほかに1区切りの本文の行が3行以上あれば、段の中の表と見なす
    //   （セルの中で折り返した1区切りの行が2行まではさまっていても、同じかたまりとする。かたまりは3か所まで）
    const tableInCol = (a) => {
      const ks = a.map((l, k) => (l.segs.length >= 2 ? k : -1)).filter((k) => k >= 0); if (!ks.length) return false;
      const runs = [[ks[0]]];
      for (let q = 1; q < ks.length; q++) { if (ks[q] - ks[q - 1] <= 3) runs[runs.length - 1].push(ks[q]); else runs.push([ks[q]]); }
      const inTable = new Set(runs.flatMap((r) => { const o = []; for (let k = r[0]; k <= r[r.length - 1]; k++) o.push(k); return o; }));
      return runs.length <= 3 && runs.every((r) => r.length >= 2) && a.filter((l, k) => !inTable.has(k)).length >= 3;
    };
    const okSide = (a) => multi(a) <= 0.15 || tableInCol(a);
    if (!okSide(Ls) || !okSide(Rs)) return false;   // 見出しなど、たまに隙間のある行はかまわない
    // 左の段は、多くの行（表の行を除く）が段の間の近くまで詰まっている
    // （版5.18：段落の最後の行＝次の行が無い・間が開く・次の行が用語や番号から始まる行は、短くてよいので数えない。用語の説明が並ぶ段で、最後の短い行が多いため）
    const prose = Ls.filter((l, k) => l.segs.length <= 1 && Ls[k + 1] && Ls[k + 1].segs.length <= 1 && Ls[k + 1].y - l.y < h * 1.9);
    const fillL = prose.filter((l) => l.x1 >= gx - h * 3).length / Math.max(1, prose.length);
    if (fillL < 0.5) return false;
    // 段落（表ならセル）の始まり：最初の行、前の行が右端より手前で終わっている行、行の間が開いた行、全角の空白で始まる行
    const p90 = (a) => { const xs = a.map((l) => l.x1).sort((p, q) => p - q); return xs[Math.floor((xs.length - 1) * 0.9)]; };
    const pstart = (a) => { const r = p90(a); return a.filter((l, k) => !k || a[k - 1].x1 < r - h * 2.5 || l.y - a[k - 1].y > h * 1.9 || /^[\u3000]/.test(l.text)).map((l) => l.y); };
    const sl = pstart(Ls), sr = pstart(Rs);
    // 表の行は、左右のセルが同じ高さから始まる（版5.11）
    if (sr.length >= 2 && sl.length >= 2) { const al = sr.filter((y) => sl.some((v) => Math.abs(v - y) <= h * 0.3)).length; if (al / sr.length >= 0.8) return false; }   // （版5.16：0.6→0.8。段の中に表のある2段組みで、段落の始まりがたまたま6割そろって表と見なされたため）
    return true;
  }
  // pages: [{ no, w, h, items: [{ str, x, y(基線, 上から), w, h(文字の高さ) }] }]
  // 文字を行にまとめる：基線が近い（文字の高さの半分以内）既存の行に入れる
  function groupLines(items, pageNo, extra) {
    const its = items.slice().sort((p, q) => p.y - q.y || p.x - q.x);
    const lines = [];
    for (const it of its) {
      let L = null;
      for (let k = lines.length - 1; k >= 0 && k >= lines.length - 4; k--) {
        const l = lines[k]; if (Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5) { L = l; break; }
      }
      if (!L) { L = { y: it.y, h: it.h, items: [], ...(extra || {}) }; lines.push(L); }
      L.items.push(it); L.h = Math.max(L.h, it.h);
    }
    for (const l of lines) finishLine(l, pageNo);
    return lines;
  }
  Z.pdfLines = (page) => groupLines(page.items.filter((it) => it.str && it.str.trim() !== '' && it.h > 0), page.no);

  // 段落にまとめる。opt.unit === 'line' なら行のまま
  Z.pdfBlocks = (pages, opt) => {
    opt = opt || {};
    const all = pages.map((p) => (opt.unit === 'line' ? Z.pdfLines(p) : mergeOffset(columnize(Z.pdfLines(p), p))));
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
    let tblHead = null, repHead = 0;   // 版5.18：表の見出し行（ページごとに繰り返す見出し行を比べないため）
    // 段落の始まりを1字下げる文書か（版5.10）：「。」で終わる短い行（段落の終わり）の次の行のうち、字下げしている行が多ければそう見なす。
    // そういう文書では、行末がちょうど「。」でも、次の行が字下げも見出しも無ければ同じ段落の続きとする
    const indentOf = (l, left) => /^[\u3000]/.test(l.text) || l.x0 >= left + l.h * 0.6;
    let nIn = 0, nStart = 0;
    all.forEach((ls) => {
      const b = ls.filter((l) => !skip.has(l) && l.segs.length <= 1); if (b.length < 3) return;
      const left = Math.min(...b.map((l) => l.x0)), rt = Math.max(...b.map((l) => l.x1));
      b.forEach((l, k) => { if (!k || HEAD.test(l.text) || l.col !== b[k - 1].col) return; const p = b[k - 1]; if (p.x1 < (p.R || rt) - p.h * 3 && /[。．]$/.test(p.text)) { nStart++; if (indentOf(l, l.L ?? left)) nIn++; } });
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
      const lastB = blocks[blocks.length - 1];
      const prevCols = lastB && lastB.table && lastB.cells && lastB.page === page.no - 1 ? lastB.cells.map((c) => c.x) : null;
      const tableOf = opt.unit === 'line' ? new Map() : tableCells(body, page, right, prevCols);
      // ページの頭の1区切りの行で、前のページの最後の表の行のどれかの列の位置にあるものは、その行の続き（版5.10）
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
          const rows0 = tableOf.get(l), nzT = (t) => (t || '').replace(/[\s\u3000]/g, '');
          // 版5.18：ページの頭から始まる表の1行目が、前のページから続く表の見出し行と同じなら、ページごとに繰り返した見出し行なので比べない（「移動」と出ないように）
          const last0 = blocks[blocks.length - 1];
          const repeat = k <= 1 && tblHead && last0 && last0.table && last0.page === page.no - 1 && nzT(rows0[0].text) === nzT(tblHead);
          if (repeat) { repHead++; hidden++; }
          else if (!(k === 0 && last0 && last0.table && last0.page === page.no - 1)) tblHead = rows0[0].text;
          for (const c of (repeat ? rows0.slice(1) : rows0)) {
            const last = blocks[blocks.length - 1];
            if (k === 0 && !repeat && c === tableOf.get(l)[0] && (c.cont || (last && last.full0)) && last && last.table && last.cells && last.page === page.no - 1) { blocks[blocks.length - 1] = mergeRow(last, c, l.h); continue; }
            blocks.push(c);
          }
          return;
        }
        if (tableOf.has('in:' + k)) return;   // 表の中の行（セルは出し済み）
        if (opt.unit === 'line') { blocks.push({ text: l.text, page: page.no, boxes: [box], loc: `p.${page.no}` }); return; }
        // 前のページの最後の段落が文の途中で終わっていれば、このページの最初の行をつなげる
        const carryFull = carry && (carry.full || isFull(carry.last, l.text, carry.right));
        const carryEnd = carry && /[。．.!！?？:：]$/.test(carry.b.text) && !(indentDoc && carryFull && /[。．]$/.test(carry.b.text) && !indentOf(l, l.L ?? left));
        if (k === 0 && carry && carryFull && !carryEnd && !HEAD.test(l.text) && Math.abs((l.x0 - (l.L ?? left)) - (carry.b.x0c - (carry.last.L ?? carry.left))) <= l.h * 1.5) {
          const b = carry.b; blocks.pop(); cur = b;
          const sep = LATIN.test(cur.text) && LATIN0.test(l.text) ? ' ' : '';
          cur.text += sep + l.text; cur.boxes.push(box); cur.parts.push({ t: sep + l.text, box }); cur.lines++; cur.x0c = l.x0; carry = null; return;
        }
        if (cur) {
          const prev = body[k - 1];
          const gap = l.y - prev.y;
          // 2段組みで、左の段の最後の行から右の段の最初の行へ移るところ（版5.11）
          const colBreak = l.col && prev.col && l.col !== prev.col;
          const full = isFull(prev, l.text, prev.R || right);                      // 前の行が右端まで詰まっている（次の行の最初のかたまりが入らなかったときも）
          // ぶら下げの字下げ（版5.10）：「(ア)」「1.」などで始まる段落の2行目は、見出しの記号の後ろの位置から始まることがある
          // 記号の無いぶら下げ（版5.15）：1行目が右端まで詰まり「。」で終わらず、2行目が1行目より少し（3字まで）右から始まる
          const hang = !colBreak && cur.lines === 1 && l.x0 > cur.x0f && (HEAD.test(cur.text) ? l.x0 <= cur.x0f + l.h * 6 : l.x0 <= cur.x0f + l.h * 3 && !/[。．.!！?？:：]$/.test(prev.text));
          const sameIndent = colBreak ? l.x0 - l.L <= l.h * 0.5 : Math.abs(l.x0 - cur.x0c) <= l.h * 1.2 || (cur.lines === 1 && l.x0 < cur.x0f && l.x0 >= (l.L ?? left) - 1) || hang;
          // 行末が「。」：字下げの文書で、右端まで詰まっていて、次の行が字下げしていなければ、段落の続き
          const endPunct = /[。．.!！?？:：]$/.test(prev.text) && !(indentDoc && full && /[。．]$/.test(prev.text) && (!indentOf(l, l.L ?? left) || (cur.hang && Math.abs(l.x0 - cur.x0c) <= l.h * 0.5) || hang));
          const join = (colBreak || (gap > 0 && gap < Math.max(prev.h, l.h) * 2.0)) && full && !endPunct && !HEAD.test(l.text) && (sameIndent || (!colBreak && l.x0 <= cur.x0f + l.h * 0.3));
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
      carry = blocks.length && lastLine && blocks[blocks.length - 1].boxes.some((x) => x.page === page.no) ? { b: blocks[blocks.length - 1], full: lastLine.x1 >= (lastLine.R || right) - lastLine.h * 2.2, last: lastLine, right: lastLine.R || right, left } : null;
    });
    for (const b of blocks) { b.loc = `p.${b.page}`; delete b.lines; delete b.x0f; delete b.x0c; delete b.hang; delete b.cells; delete b.cont; delete b.full0; }
    return { blocks, hidden, repHead };
  };

  // 表（版5.10）。戻り値：Map（表の最初の行 → 表の行ごとの段落の並び、'in:行の番号' → 表の中の行）
  function tableCells(body, page, right, prevCols) {
    const res = new Map();
    const multi = (l) => l.segs.length >= 2;
    for (let i = 0; i < body.length; i++) {
      if (!multi(body[i])) continue;
      // 区切りが2つ以上の行から始めて、間の1区切りの行（どれかの列の中に収まるもの）も含めて、続くかぎり表とする
      let j = i, cols = [];
      // ページの頭から始まる表で、前のページの終わりも表なら、その列の位置も候補にする（版5.15：このページに、列が全部そろった行が無いとき）
      if (prevCols && i <= 4 && body.slice(0, i).every((l) => l.segs.length <= 1)) cols = prevCols.filter((x) => body[i].x1 > x + body[i].h).slice();
      // 列の始まり：区切りの始まりに加えて、表の行の中で文字の間が広く（文字の高さの 0.6 倍より）開いた所も（版5.15：列の間が狭く、隣の列とつながって1つの区切りになった行で、右の列が見落とされないように）
      const addCols = (l) => {
        const xs = l.segs.map((g) => g.x0);
        if (l.items) l.items.forEach((it, q) => { const pv = l.items[q - 1]; if (q && it.x - (pv.x + pv.w) > l.h * 0.6) xs.push(it.x); });
        for (const x of xs) { if (!cols.some((c) => Math.abs(c - x) <= l.h * 1.5)) cols.push(x); }
        cols.sort((p, q) => p - q);
      };
      addCols(body[i]);
      while (j + 1 < body.length) {
        const n = body[j + 1], pv = body[j], gap = n.y - pv.y;
        if (gap > Math.max(n.h, pv.h) * 3.2) break;
        // 2段組みの段の中の表は、その段の中だけ（版5.15）：次の行が隣の段（上へ戻る）なら、表はそこまで
        if (gap <= 0 || (n.col || 0) !== (pv.col || 0)) break;
        if (multi(n)) { addCols(n); j++; continue; }
        // 列の間が狭くて1つの区切りになった行でも、文字のかたまりが今までの列の始まり2つ以上から始まるなら、表の行（版5.16）
        if (n.items && cols.length >= 2) {
          const starts = new Set(); let pvI = null;
          // （版5.18：和文と英数字の境目の小さなすき間（LibreOffice などで書体が切り替わる所、文字の高さの 0.4 倍まで）は、列の始まりと見なさない。「第　3条」のように条文が表の行になったため）
          const sw = (a, b) => /[0-9A-Za-z０-９]$/.test(a.str) !== /^[0-9A-Za-z０-９]/.test(b.str);
          for (const it of n.items) { const c = cols.findIndex((x) => Math.abs(x - it.x) <= n.h * 0.6); const g = pvI ? it.x - (pvI.x + pvI.w) : 0; if (c >= 0 && (!pvI || (g > n.h * 0.15 && !(sw(pvI, it) && g <= n.h * 0.4)) || c === 0)) starts.add(c); pvI = it; }
          if (starts.size >= 2 && Math.abs(n.x0 - cols[[...starts].sort((p, q) => p - q)[0]]) <= n.h * 0.6) { j++; continue; }
        }
        // 1区切りの行：列の境目をまたがない（ある列の始まりから次の列の始まりの手前まで）なら表の中
        const ci = cols.findIndex((c, q) => n.x0 >= c - n.h * 1.5 && (q + 1 >= cols.length || n.x1 <= cols[q + 1] + n.h * 0.3));
        const nextMulti = body.slice(j + 2, j + 5).some(multi);
        if (ci >= 0 && (ci > 0 || nextMulti)) { j++; continue; }
        // 今までの列より左にある短い文字（縦の真ん中にそろえた番号など、4字まで）で、後ろにも表の行が続くなら、新しい列の始まり（版5.16）
        if (n.x1 <= cols[0] + n.h * 0.3 && n.text.length <= 4 && nextMulti && (n.col || 0) === (pv.col || 0)) { addCols(n); j++; continue; }
        break;
      }
      if (cols.length < 2 || j - i < 0) continue;
      const run = body.slice(i, j + 1);
      // 版5.18：表の上の「別表1　駅別工事数量」のような題の行（2区切り）は、次の表の行と列の始まりが2つ以上そろわなければ、表に入れない（次の行から表を探し直す）
      if (run.length >= 3 && run[0].segs.length === 2 && run[1].segs.length >= 3) {
        const al = run[0].segs.filter((g) => run[1].segs.some((q) => Math.abs(q.x0 - g.x0) <= run[0].h * 1.5)).length;
        if (al < 2) continue;
      }
      // 箇条書き（版5.15）：区切りが2つある行がどれも「(1)」「・」などの記号＋本文なら、表ではなく箇条書き（記号の後ろを空けてあるだけ）
      //   版5.18：「2」のように番号だけを置いて、間を空けて本文を書く項（Word の段落番号をPDFにしたもの）も、表ではない（本文が文で、2行目からは番号の下か左から始まる）
      const itemNo = (l) => l.segs.length === 2 && /^[0-9０-９]{1,3}$/.test(l.segs[0].text.trim()) && l.segs[1].text.length >= 8;
      if (run.filter(multi).every((l) => l.segs.length === 2 && l.segs[0].text.length <= 6 && HEAD.test(l.segs[0].text) && HEAD.exec(l.segs[0].text)[0].trim().length === l.segs[0].text.trim().length)) { i = j; continue; }
      if (run.filter(multi).every(itemNo) && run.some((l) => l.segs.length <= 1 && l.x0 < l.segs[0].x0 + 1 && l.x0 < run.find(itemNo).segs[1].x0 - l.h * 0.3) || run.filter(multi).every(itemNo) && run.filter(multi).every((l) => /[。．]$/.test(l.segs[1].text) || l.segs[1].x1 >= right - l.h * 2)) { i = j; continue; }
      // 版5.18：用語の説明（「地上子　軌道内に設置し…」）のように、短い語＋間を空けて説明を書き、説明の2行目が語の下から始まって説明の列の始まりを越えて続くなら、表ではない（表のセルの折り返しは、列の境目を越えない）
      {
        const ms = run.filter(multi), lab = (l) => l.segs.length === 2 && l.segs[0].text.replace(/\s/g, '').length <= 6 && l.segs[1].text.length >= 6;
        if (ms.length && ms.every(lab) && body.slice(i, j + 2).some((l, k) => k > 0 && l.segs.length <= 1 && ms.some((m) => Math.abs(l.x0 - m.segs[0].x0) <= l.h * 0.6 && l.x1 > m.segs[1].x0 + l.h * 2))) { i = j; continue; }
      }
      // 版5.18：表は、区切りが2つ以上の行のうち2行が、列の始まりを2つ以上そろえる（表題と日付のように、たまたま間の空いた行が並んだだけのものは表にしない）
      const mrows = run.filter(multi), startsOf = (l) => new Set(l.segs.map((g) => cols.findIndex((c) => Math.abs(c - g.x0) <= l.h * 1.5)));
      if (mrows.length >= 2 && mrows.length <= 3 && run.length <= 4 && !mrows.some((a, p) => mrows.some((b, q) => q > p && [...startsOf(a)].filter((x) => startsOf(b).has(x)).length >= 2))) { i = j; continue; }
      if (run.filter(multi).length < 2 && run.length < 2) continue;
      // 行（表の横の並び）の切れ目：行の間が広い所、または一番左の列に文字が出た所
      // セルの中の行の間（版5.16：文字の高さの 0.8 倍より狭い間は、セルの縦の位置のずれなので数えない）
      const pitch = Math.min(...run.slice(1).map((l, q) => l.y - run[q].y).filter((g) => g >= run[0].h * 0.8), run[0].h * 1.6);
      const colOf = (x) => { let c = 0; for (let q = 0; q < cols.length; q++) if (x >= cols[q] - run[0].h * 0.8) c = q; return c; };
      const rows = []; let row = null, prevHas0 = true, prev0Full = false;
      // 列の間が狭くて1つの区切りになった行も、文字のかたまりの位置で列に分ける（版5.11）
      const bySegCol = (l) => {
        const out = []; let cur = null, pv = null;
        for (const it of l.items) {
          const c = colOf(it.x);
          if (!cur || c !== cur.c) { cur = { c, text: '', x0: it.x, x1: it.x + it.w }; out.push(cur); }
          else if (it.x - (pv.x + pv.w) > l.h * 0.22 && (LATIN.test(cur.text) || LATIN0.test(it.str))) cur.text += ' ';
          cur.text += it.str; cur.x1 = Math.max(cur.x1, it.x + it.w); pv = it;
        }
        return out.map((g) => ({ ...g, text: g.text.trim() })).filter((g) => g.text);
      };
      const colR = cols.map((_, c) => Math.max(...run.flatMap((l) => bySegCol(l).filter((g) => g.c === c).map((g) => g.x1)), -Infinity));
      const segsOf = (l) => (l.items && l.items.length ? bySegCol(l) : [{ text: l.text, x0: l.x0, x1: l.x1 }]);
      const SG = run.map(segsOf), others = (sg) => new Set(sg.map((g) => colOf(g.x0)).filter((c) => c > 0)).size, only0 = (sg) => sg.length && sg.every((g) => colOf(g.x0) === 0);
      // 1列目を縦の真ん中にそろえた表（版5.16）：1列目（番号など）だけの行が、ほかの列の行の少し下（1行より狭い）にはさまって出る。
      // そういう表では、1列目以外の列が2つ以上そろって始まる行を表の行の始まりとし、1列目だけの行はその行に入れる
      const c0lines = SG.filter((sg) => sg.some((g) => colOf(g.x0) === 0)).length;
      const midOnly = SG.filter((sg, q) => q && only0(sg) && run[q].y - run[q - 1].y < run[q].h * 0.95 && others(SG[q - 1]) >= 1).length;
      //   ほかの列が2つ以上そろって始まるのに1列目の文字が無い行が多い表も、同じ扱い（1列目の文字が、行の途中の高さに出る）
      const starts2 = SG.filter((sg) => others(sg) >= 2), no0 = starts2.filter((sg) => !sg.some((g) => colOf(g.x0) === 0)).length;
      const c0low = SG.filter((sg) => sg.some((g) => colOf(g.x0) === 0) && others(sg) <= 1).length;   // 1列目の文字が、ほかの列のそろった始まりと別の行に出た数
      const midMode = cols.length >= 3 && ((midOnly >= Math.min(2, c0lines) && midOnly >= 1 && midOnly >= c0lines * 0.5) || (no0 >= 2 && no0 >= starts2.length * 0.3 && c0low >= c0lines * 0.3));
      // 1列目の文字が、ほかの列のそろった始まりと別の行に出ることがある表（縦の真ん中そろえなど）
      const midish = c0low >= 1 && SG.some((sg) => others(sg) >= 2 && !sg.some((g) => colOf(g.x0) === 0));
      let prevOthersFull = false; const lastSeg = new Map();
      const fullSeg = (g, c, h) => g.x1 >= colR[c] - h * 1.6 && !/[。．]$/.test(g.text);
      run.forEach((l, q) => {
        const segs = SG[q];
        const has0 = segs.some((g) => colOf(g.x0) === 0);
        const gap = q ? l.y - run[q - 1].y : 0;
        // 一番左の列（条の番号など）に文字が出たら新しい行。ただし前の行の一番左の列が列の右端まで詰まっていれば、そのセルの中の折り返し（版5.11）
        // （版5.16）折り返しと見なすのは、この行に一番左の列の文字しか無いか、前の行でほかの列も右端まで詰まって続いているときだけ（1行に収まる短いセルの表で、行がつながらないように）
        //   さらに、この行のほかの列の文字は、どれも前の行の同じ列の続き（前の行のその列が右端まで詰まっている）であること（版5.16）
        const edgeC = (c) => (c + 1 < cols.length ? cols[c + 1] - l.h * 0.5 : colR[c]);
        const contAll = segs.filter((g) => colOf(g.x0) > 0).every((g) => { const c = colOf(g.x0), pg = lastSeg.get(c); if (!pg) return false; if (c + 1 === cols.length && colR[c] - cols[c] < l.h * 8) return true; return pg.x1 >= edgeC(c) - l.h * 1.6 || pg.x1 + leadW(g.text, l.h) >= edgeC(c) - l.h * 0.6; });   // 次の行の最初のかたまりが入らなかった（「加）」のように括弧で分けられないものも）
        const wrap0 = has0 && prevHas0 && prev0Full && gap <= pitch * 1.25 && (only0(segs) || (prevOthersFull && contAll));
        // （真ん中にそろえた表）前の行で右端まで詰まっていた列に続きの文字があれば、そのセルの折り返し（新しい行ではない）
        //   （6字分より狭い列は、短い値がいつも右端まで届くので数えない）
        //   （広い列がどれも前の行の続きのときだけ。版5.16）
        const wide = segs.filter((g) => { const c = colOf(g.x0); return c > 0 && colR[c] - cols[c] >= l.h * 6; });
        const cont = wide.length > 0 && wide.every((g) => { const c = colOf(g.x0); const pg = lastSeg.get(c); return pg && fullSeg(pg, c, l.h); });
        if (midMode) { if (!row || (others(segs) >= 2 && !cont && !(only0(SG[q - 1] || []) && row.size === 1)) || gap > pitch * 1.6) { row = new Map(); rows.push(row); lastSeg.clear(); } }
        // （版5.16）今の行にまだ1列目の文字が無く、この行のほかの列が前の行の続き（または1つだけ）なら、この1列目の文字は今の行のもの（縦の真ん中にそろえた番号が、行の途中に出たとき）
        //   ほかの列が2つ以上、前の行の続きでなく始まる行も、新しい行（1列目の文字が行の途中の高さに出る表で、行の始まりに1列目の文字が無いとき）
        else if (!row || gap > pitch * 1.25 || (has0 && !wrap0 && !(row.size && !row.has(0) && (others(segs) <= 1 || cont))) || (midish && !has0 && cols.length >= 3 && others(segs) >= 2 && !cont && row.has(0))) { row = new Map(); rows.push(row); lastSeg.clear(); }
        for (const g of segs) {
          const c = colOf(g.x0); let cell = row.get(c);
          if (!cell) row.set(c, cell = { text: '', page: page.no, boxes: [], parts: [], table: true });
          const sep = LATIN.test(cell.text) && LATIN0.test(g.text) ? ' ' : '';
          const box = { page: page.no, x: g.x0, y: l.top, w: g.x1 - g.x0, h: l.h * 1.15 };
          cell.text += sep + g.text; cell.boxes.push(box); cell.parts.push({ t: sep + g.text, box });
        }
        prevHas0 = has0;
        for (const g of segs) lastSeg.set(colOf(g.x0), g);
        const g0 = segs.filter((g) => colOf(g.x0) === 0).pop();
        // 一番左の列のその行が、列の右端まで（あと1字ぶん以内）詰まっていて、「。」で終わっていない
        // （版5.15）一番左の列が狭い（4字分より狭い：番号・記号の列）ときは、ほかの列のセルも右端まで詰まって次の行へ続いているときだけ、折り返しと見なす
        // （版5.16）ほかの列の右端は、次の列の始まりの手前。最後の列は右端が分からない（いちばん長い値がいつも右端に届く）ので、8字分より広いときだけ、文字の右端の最大で見る
        const edgeOf = (c) => (c + 1 < cols.length ? cols[c + 1] - l.h * 0.5 : colR[c]);
        const othersFull = segs.some((g) => { const c = colOf(g.x0); if (c === 0 || (c + 1 === cols.length && colR[c] - cols[c] < l.h * 8)) return false; return g.x1 >= edgeOf(c) - l.h * 1.6 && !/[。．]$/.test(g.text); });
        prevOthersFull = othersFull;
        prev0Full = !!g0 && cols.length > 1 && g0.x1 >= colR[0] - l.h * 1.6 && !/[。．]$/.test(g0.text) && (colR[0] - cols[0] >= l.h * 4 || othersFull);
        row.full0 = prev0Full;   // 表の行の最後の行の一番左の列が詰まっている＝次のページへ続くかもしれない
      });
      // 表の1行を1つの段落にする（rowBlock）。最初の行に一番左の列の文字が無いときは、前のページから続く行（cont）
      const cells = rows.map((r, q) => { const b = rowBlock([...r.keys()].sort((p, w) => p - w).map((c) => ({ x: cols[c], ...r.get(c) })), page.no); if (!q && !r.has(0)) b.cont = true; b.full0 = r.full0; return b; });
      res.set(body[i], cells);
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

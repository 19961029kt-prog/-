// 変更の見せ方（版5.17）：種別（本文・見出し・箇条書き・表・図・キャプション・注記）、直前の見出し（章・節）、何が変わったかの一言。
// 表示だけに使う。検出・数え方・7割の判定・CSV の列と中身（「内容」＝summary）は変えない。
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const KINDS = ['本文', '見出し', '箇条書き', '表', '図・キャプション', '注記'];
  Z.KINDS = KINDS;
  const DIG = '0-9０-９';
  // 図の説明：「図1」「図-1」「図 1」「写真1」「Fig.1」など（版5.17 試す組の1回目で「図-1」を取りこぼしたので、つなぎの「-」も許す）
  const CAP = new RegExp(`^(図|表|写真|附図|付図|Fig\\.?|Figure|Table|Photo)\\s*[-－‐―]?\\s*[${DIG}]+`, 'i');
  // 注記：「注」「注1」「（注）」「※」「備考」など。「注」のすぐ後に本文が続く書き方も（「注意」「注文」などの言葉は除く）
  const NOTE = new RegExp(`^(注記|注釈|備考|※|＊|\\*|[（(]\\s*注|注\\s*[${DIG}]*\\s*[：:）)\\s\\u3000]|注(?![意文入目射水油ぐ視力]|$)|NOTE\\b)`, 'i');
  const BULLET = /^[・●○■□◆◇▶▷★☆◎•‐－\-–]\s*/;
  const LISTNO = new RegExp(`^([${DIG}]{1,3}[.．](?![${DIG}])|[（(]\\s*(?:[${DIG}]{1,3}|[一二三四五六七八九十]{1,3}|[ア-ン]|[a-zａ-ｚ])\\s*[)）]|[①-⑳㉑-㉟]|[${DIG}]{1,3}[)）]|[ア-ン][.．、]|[a-zａ-ｚ][.．)）])`);
  // 見出しの番号から段（1＝章、2＝節、3＝項）を決める
  const HNUM = [
    [new RegExp(`^第\\s*[${DIG}一二三四五六七八九十百]+\\s*[編部]`), 0.5],
    [new RegExp(`^第\\s*[${DIG}一二三四五六七八九十百]+\\s*章`), 1],
    [new RegExp(`^第\\s*[${DIG}一二三四五六七八九十百]+\\s*節`), 2],
    [new RegExp(`^第\\s*[${DIG}一二三四五六七八九十百]+\\s*条`), 3],
    [new RegExp(`^[${DIG}]{1,3}[.．][${DIG}]{1,3}[.．][${DIG}]{1,3}(?![${DIG}])`), 3],
    [new RegExp(`^[${DIG}]{1,3}[-－‐][${DIG}]{1,3}[-－‐][${DIG}]{1,3}(?![${DIG}])`), 3],   // 「1-1-1」（版5.17 試す組の1回目で取りこぼした書き方）
    [new RegExp(`^[${DIG}]{1,3}[-－‐][${DIG}]{1,3}(?![${DIG}-－‐])`), 2],
    [new RegExp(`^[${DIG}]{1,3}[.．][${DIG}]{1,3}(?![${DIG}.．])`), 2],
    [new RegExp(`^[${DIG}]{1,3}(?:[.．](?![${DIG}])|\\s)`), 1],
    [new RegExp(`^[A-ZＡ-Ｚ]{1,2}[.．]\\s`), 1],
  ];
  const nz = (t) => (t || '').replace(/[\s\u3000]/g, '');
  const endS = (t) => /[。．.!！?？]$/.test(nz(t).replace(/[（(][A-Z]\d{1,2}[a-z]?[)）]$/, ''));
  const hOf = (b) => (b && b.boxes && b.boxes.length ? Math.max(...b.boxes.map((x) => x.h || 0)) : 0);

  // 文書の見取り図：ブロックごとの種別と、その時点の見出しの並び（章・節）
  Z.outline = (blocks, mode) => {
    const n = blocks.length, kind = new Array(n), lev = new Array(n).fill(0);
    // 本文の文字の高さ（文字数で重みをつけた中央値。PDF だけ）
    let bodyH = 0;
    if (mode === 'pdftext') {
      const hs = []; blocks.forEach((b) => { if (!b.table) { const h = hOf(b), w = Math.min(40, nz(b.text).length); for (let i = 0; i < w; i++) hs.push(h); } });
      hs.sort((x, y) => x - y); bodyH = hs.length ? hs[Math.floor(hs.length / 2)] : 0;
    }
    const big = (b) => bodyH && hOf(b) >= bodyH * 1.08;
    const numLev = (t) => { for (const [re, l] of HNUM) if (re.test(t)) return l; return 0; };
    // 「1．」で始まる短い行が続けて並ぶ所は、見出しではなく番号つきの箇条書き
    const short1 = (b) => b && !b.table && numLev((b.text || '').trim()) === 1 && nz(b.text).length <= 40;
    const listRun = (i) => short1(blocks[i - 1]) || short1(blocks[i + 1]);
    blocks.forEach((b, i) => {
      const t = (b.text || '').trim(), L = nz(t).length;
      let k = '本文';
      // 版5.18：表に読まれた1セルだけの行でも、「第14条（提出書類）」のような条・章・節の見出しは見出しとする（表の直前の見出しが表に入ったとき）
      if ((b.table || b.kind === 'row') && mode === 'pdftext' && !/[\u3000]/.test(t) && L <= 30 && !endS(t) && numLev(t) >= 0.5 && numLev(t) <= 3 && /^第/.test(t)) { k = '見出し'; lev[i] = numLev(t); }
      else if (b.table || b.kind === 'row') k = '表';
      else if (b.kind === 'h') { k = '見出し'; lev[i] = b.level || 1; }
      else if (/^(［画像[^］]*］)+$/.test(nz(t))) k = '図・キャプション';
      else if (/caption|図表番号|キャプション/i.test(b.style || '') || (CAP.test(t) && L <= 80 && !/。.+/.test(t))) k = '図・キャプション';
      else if (NOTE.test(t)) k = '注記';
      else if (BULLET.test(t)) k = '箇条書き';
      // （版5.18：Word でも、見出しのスタイルを使わずに書いた「第3条（工期）」「1.1 測定」などの短い行は見出しとする）
      else if ((mode === 'pdftext' || (mode === 'word' && b.kind !== 'row' && !b.style)) && L <= 50 && !endS(t) && (big(b) || (numLev(t) && numLev(t) !== 1) || (numLev(t) === 1 && L <= 30 && (/^第/.test(t) || !listRun(i))))) {
        k = '見出し'; lev[i] = numLev(t) || 0;
      } else if (b.list || LISTNO.test(t)) k = '箇条書き';
      kind[i] = k;
    });
    if (mode === 'pdftext') {
      // 図の中の文字：図の説明（図1 など）のすぐ前にある、短くて文の終わりの無いブロック（同じページ）
      for (let i = 0; i < n; i++) if (kind[i] === '図・キャプション' && /^(図|写真|附図|付図|Fig)/i.test((blocks[i].text || '').trim())) {
        for (let j = i - 1; j >= 0 && j >= i - 4; j--) {
          const b = blocks[j], t = nz(b.text);
          if (b.page !== blocks[i].page || kind[j] !== '本文' || t.length > 30 || endS(b.text)) break;
          kind[j] = '図・キャプション';
        }
      }
      // 番号の無い見出しの段：番号つきの見出しの文字の高さに近いものに合わせる。文書の頭の一番大きい1つは表題（段0＝場所には出さない）
      const hs = blocks.map((b, i) => (kind[i] === '見出し' ? hOf(b) : 0));
      const ref = new Map(); blocks.forEach((b, i) => { if (kind[i] === '見出し' && lev[i] >= 1) { const h = Math.round(hs[i] * 2) / 2; if (!ref.has(h)) ref.set(h, lev[i]); } });
      const maxH = Math.max(0, ...hs);
      blocks.forEach((b, i) => {
        if (kind[i] !== '見出し' || lev[i] >= 1) return;
        if (lev[i] === 0.5) { lev[i] = 1; return; }
        if (hs[i] >= maxH - 0.01 && i <= 2 && blocks[i].page === 1 && !blocks.slice(i + 1).some((x, j) => kind[i + 1 + j] === '見出し' && hs[i + 1 + j] >= maxH - 0.01)) { lev[i] = 0; return; }
        let best = 1, d = Infinity; for (const [h, l] of ref) if (Math.abs(h - hs[i]) < d) { d = Math.abs(h - hs[i]); best = l; }
        lev[i] = ref.size ? best : 1;
      });
    }
    // 見出しの並び：その位置で効いている見出し（段の浅い順）。path[i] は、ブロック i の上の見出し（自分が見出しなら、その上の見出しまで）
    const path = new Array(n); let stack = [];
    blocks.forEach((b, i) => {
      if (kind[i] === '見出し' && lev[i] >= 1) {
        stack = stack.filter((x) => x.lev < lev[i]);
        path[i] = stack.map((x) => x.text);
        stack.push({ lev: lev[i], text: Z.clip((b.text || '').trim().replace(/[\s\u3000]+/g, '　'), 40) });
      } else path[i] = stack.map((x) => x.text);
    });
    return { kind, lev, path };
  };

  // 一言：何が変わったか
  // 数値：算用数字と漢数字（「月一回」→「月二回」も数値の変更として示す）
  const NUM = `${DIG}〇一二三四五六七八九十百千万`;
  const digits = (s) => s.match(new RegExp(`[${NUM}]+(?:[,，][${DIG}]{3})*(?:[.．][${DIG}]+)?`, 'g')) || [];
  const PUNCT = /^[\s\u3000、。，．,.・：:；;！!？?「」『』（）()［］[\]〔〕【】―ー\-－…‥"'”“’‘]+$/;
  function hunks(segs) {
    const out = []; let k = 0;
    while (k < segs.length) {
      if (segs[k].t === 'eq') { k++; continue; }
      let d = '', n = ''; const pre = segs[k - 1] ? segs[k - 1].s : '';
      while (k < segs.length && segs[k].t !== 'eq') { if (segs[k].t === 'del') d += segs[k].s; else n += segs[k].s; k++; }
      out.push({ d: d.trim(), n: n.trim(), pre, post: segs[k] ? segs[k].s : '' });
    }
    return out;
  }
  const NOUN = { 本文: ['段落', '1つ'], 見出し: ['見出し', ''], 箇条書き: ['箇条書きの項目', '1つ'], 表: ['表の行', '1行'], '図・キャプション': ['図・図の説明', ''], 注記: ['注記', ''] };
  const sentList = (t) => (nz(t).replace(/[（(][A-Z]\d{1,2}[a-z]?[)）]/g, '').match(/[^。．!！?？]+[。．!！?？]?/g) || []).filter(Boolean);
  const sentences = (t) => (nz(t).match(/[^。．!！?？]+[。．!！?？]/g) || []).length;
  Z.gistOf = (it, segs, kind, place) => {
    const [noun, one] = NOUN[kind] || NOUN.本文;
    if (it.label === '画像の差し替え') return { type: 'img', text: '画像が別のものに替わった' };
    if (it.t === 'ins') { const s = kind === '本文' ? sentences(it.neu) : 0; return { type: 'ins', text: `${noun}が${one}追加${s > 1 ? `（${s}文）` : ''}` }; }
    if (it.t === 'del') { const s = kind === '本文' ? sentences(it.old) : 0; return { type: 'del', text: `${noun}が${one}削除${s > 1 ? `（${s}文）` : ''}` }; }
    if (it.t === 'mov') return { type: 'mov', text: `${noun}が移動${place ? `（${place}）` : ''}` };
    if (it.t !== 'chg' || !segs) return { type: 'other', text: '' };
    const H = hunks(segs).filter((h) => h.d || h.n);
    if (!H.length) return { type: 'ws', text: '空白だけの違い' };
    const strip = (x) => x.replace(new RegExp(`[${NUM}.,．，]`, 'g'), '');
    const isNum = (h) => h.d && h.n && digits(h.d).length && digits(h.n).length && strip(h.d) === strip(h.n);
    // 版5.18：数字だけが変わった行は、文字数が少なくて「書き換え（大きく違う）」になっても、一言は数値の変更で示す（「合計 164 8,460 → 166 8,580」など）
    if (it.big && !H.every(isNum)) return { type: 'big', text: `大きく書き換え（同じ文字は${Math.round((it.same ?? 0) * 100)}%）` };
    // 文の数え方：旧と新を「。」で文に分け、片方の文がもう片方にそのまま全部あれば、文の追加・削除（文字の合わせ方に左右されない）
    const so = sentList(it.old), sn = sentList(it.neu);
    const extraOf = (x, y) => { const m = new Map(); y.forEach((s) => m.set(s, (m.get(s) || 0) + 1)); const rest = []; for (const s of x) { if (m.get(s)) m.set(s, m.get(s) - 1); else rest.push(s); } return [...m.values()].some((v) => v > 0) ? null : rest; };
    if (so.length && sn.length > so.length) { const add = extraOf(sn, so); if (add && add.length && add.every((s) => s.length >= 6)) return { type: 'adds', text: `文が${add.length}文追加（「${Z.clip(add[0], 20)}」）` }; }
    if (sn.length && so.length > sn.length) { const del = extraOf(so, sn); if (del && del.length && del.every((s) => s.length >= 6)) return { type: 'dels', text: `文が${del.length}文削除（「${Z.clip(del[0], 20)}」）` }; }
    if (H.every(isNum)) {
      const pairs = H.map((h) => [digits(h.d).join('・'), digits(h.n).join('・')]);
      return { type: 'num', text: pairs.length === 1 ? `数値が ${pairs[0][0]} → ${pairs[0][1]} に変更` : `数値が${pairs.length}か所変更（${pairs.slice(0, 3).map((p) => `${p[0]} → ${p[1]}`).join('、')}${pairs.length > 3 ? ' ほか' : ''}）`, pairs };
    }
    if (H.every((h) => PUNCT.test(h.d + h.n))) return { type: 'punct', text: '句読点・記号だけの変更' };
    const q = (s, m) => `「${Z.clip(s, m || 16)}」`;
    if (H.length === 1) {
      const h = H[0];
      if (!h.d) { const s = sentences(h.n); return endS(h.n) && s >= 1 && nz(h.n).length >= 8 ? { type: 'adds', text: `文が${s}文追加（${q(h.n, 20)}）` } : { type: 'addw', text: `語句の追加（${q(h.n)}）` }; }
      if (!h.n) { const s = sentences(h.d); return endS(h.d) && s >= 1 && nz(h.d).length >= 8 ? { type: 'dels', text: `文が${s}文削除（${q(h.d, 20)}）` } : { type: 'delw', text: `語句の削除（${q(h.d)}）` }; }
      return { type: 'rep', text: nz(h.d).length > 12 || nz(h.n).length > 12 ? `文の一部を書き換え（${q(h.d, 12)} → ${q(h.n, 12)}）` : `語句の置き換え（${q(h.d, 12)} → ${q(h.n, 12)}）` };
    }
    // 2か所以上：全部が追加なら追加、全部が削除なら削除、ほかは書き換え
    if (H.every((h) => !h.d)) return { type: 'addw', text: `語句の追加が${H.length}か所（${q(H[0].n)} ほか）` };
    if (H.every((h) => !h.n)) return { type: 'delw', text: `語句の削除が${H.length}か所（${q(H[0].d)} ほか）` };
    const f = H.find((h) => h.d && h.n) || H[0];
    return { type: 'rep', text: `${H.length}か所の書き換え（${f.d && f.n ? `${q(f.d, 10)} → ${q(f.n, 10)}` : q(f.d || f.n)} ほか）` };
  };

  // 結果の項目に、種別（kind）・見出しの並び（head）・一言（gist）を付ける。表示だけに使う
  Z.annotate = (res, A, B, mode) => {
    if (!res || !res.items) return res;
    const OA = Z.outline(A, mode), OB = Z.outline(B, mode);
    const place = (x) => (x ? (x.page ? `p.${x.page}` : x.loc || '') : '');
    for (const it of res.items) {
      const r = res.rows[it.row] || {};
      const useNew = it.t !== 'del' && it.b != null && it.b >= 0;
      const O = useNew ? OB : OA, i = useNew ? it.b : it.a;
      it.kind = i != null && i >= 0 && O.kind[i] ? O.kind[i] : '本文';
      // 書き換えで旧・新の種別が違うとき（見出しが本文になった など）は、新の種別で示す
      it.head = i != null && i >= 0 ? O.path[i] || [] : [];
      if (it.t === 'mov') { const ia = res.rows[it.row] && res.rows[it.row].a; it.headFrom = ia != null && ia >= 0 ? OA.path[ia] || [] : []; }
      const segs = it.t === 'chg' ? r.segs || Z.diffText(it.old, it.neu) : null;
      if (it.t === 'chg' && it.big) it.same = sameOf(segs);
      // 移動の行き先：見出しが違えば見出しで（「第1章 総則 → 第3章 雑則」）、同じならページ・場所で
      const hp = (h) => (h && h.length ? h.slice(-1)[0] : '最初の見出しより前');
      const mv = it.t === 'mov' ? (hp(it.headFrom) !== hp(it.head) ? `${Z.clip(hp(it.headFrom), 16)} → ${Z.clip(hp(it.head), 16)}` : place(A[it.a] || r.oa) !== place(B[it.b] || r.ob) ? `${place(A[it.a] || r.oa)} → ${place(B[it.b] || r.ob)}` : '') : '';
      const g = Z.gistOf(it, segs, it.kind, mv);
      it.gist = g.text; it.gistType = g.type; it.gistPairs = g.pairs || null;
    }
    return res;
  };
  // 7割の判定と同じ数え方（30-compare.js と同じ式。表示の「同じ文字は○%」用）
  function sameOf(segs) {
    if (!segs) return 0;
    const len = (f) => segs.filter(f).reduce((n, x) => n + x.s.replace(/[\s\u3000]/g, '').length, 0);
    const eq = len((x) => x.t === 'eq'), lo = len((x) => x.t !== 'ins'), ln = len((x) => x.t !== 'del');
    if (lo === eq || ln === eq || Math.min(lo, ln) < 10) return 1;
    return eq / Math.max(lo, ln);
  }

  // 変わった所の前後だけを切り出した、旧→新の対照（HTML）。消えた文字＝<del>、増えた文字＝<ins>
  Z.segsExcerpt = (segs, ctx, maxHunks) => {
    ctx = ctx || 10; maxHunks = maxHunks || 2;
    const esc = Z.esc; const out = []; let shown = 0, k = 0, total = 0;
    segs.forEach((s, i) => { if (s.t !== 'eq' && (i === 0 || segs[i - 1].t === 'eq')) total++; });
    while (k < segs.length && shown < maxHunks) {
      if (segs[k].t === 'eq') { k++; continue; }
      const pre = k > 0 ? segs[k - 1].s : ''; let h = '';
      while (k < segs.length && segs[k].t !== 'eq') { h += segs[k].t === 'del' ? `<del>${esc(Z.clip(segs[k].s, 40))}</del>` : `<ins>${esc(Z.clip(segs[k].s, 40))}</ins>`; k++; }
      const post = k < segs.length ? segs[k].s : '';
      out.push(`${pre.length > ctx ? '…' : ''}${esc(pre.slice(-ctx))}${h}${esc(post.slice(0, ctx))}${post.length > ctx ? '…' : ''}`);
      shown++;
    }
    return out.join('　') + (total > shown ? `　<span class="more">ほか${total - shown}か所</span>` : '');
  };
})(typeof window !== 'undefined' ? window : globalThis);

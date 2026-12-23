// 差分の計算（並びの比較・文字単位の比較・似ているものの組み合わせ）
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};

  // ---------- Myers の差分（数の並びどうし）。D が上限を超えたら null ----------
  function myers(a, b, a0, a1, b0, b1, maxD) {
    const N = a1 - a0, M = b1 - b0, MAX = N + M;
    if (MAX === 0) return [];
    const off = MAX + 1, v = new Int32Array(2 * MAX + 3), trace = [];
    v[off + 1] = 0;
    for (let d = 0; d <= MAX; d++) {
      if (d > maxD) return null;
      trace.push(v.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < N && y < M && a[a0 + x] === b[b0 + y]) { x++; y++; }
        v[off + k] = x;
        if (x >= N && y >= M) return backtrack(trace, d, N, M, a0, b0);
      }
    }
    return null;
  }
  function backtrack(trace, D, N, M, a0, b0) {
    const ops = []; let x = N, y = M;
    for (let d = D; d > 0; d--) {
      const vv = trace[d], get = (k) => vv[k + d + 1];
      const k = x - y;
      const prevK = (k === -d || (k !== d && get(k - 1) < get(k + 1))) ? k + 1 : k - 1;
      const px = get(prevK), py = px - prevK;
      while (x > px && y > py) { ops.push(['e', a0 + x - 1, b0 + y - 1]); x--; y--; }
      if (x === px) ops.push(['i', -1, b0 + py]); else ops.push(['d', a0 + px, -1]);
      x = px; y = py;
    }
    while (x > 0 && y > 0) { ops.push(['e', a0 + x - 1, b0 + y - 1]); x--; y--; }
    return ops.reverse();
  }

  // ---------- patience：両方に1回ずつだけ現れるものを目印にして分割（長い文書でも速く、ずれにくい） ----------
  function uniqueAnchors(a, b, a0, a1, b0, b1) {
    const ca = new Map(), cb = new Map();
    for (let i = a0; i < a1; i++) { const e = ca.get(a[i]); ca.set(a[i], e ? -1 : i + 1); }
    for (let j = b0; j < b1; j++) { const e = cb.get(b[j]); cb.set(b[j], e ? -1 : j + 1); }
    const pairs = [];
    for (let j = b0; j < b1; j++) { const pb = cb.get(b[j]); const pa = ca.get(b[j]); if (pb > 0 && pa > 0) pairs.push([pa - 1, j]); }
    // pairs は b の順。a の位置の最長増加部分列を取る
    const tails = [], prev = new Array(pairs.length);
    for (let i = 0; i < pairs.length; i++) {
      let lo = 0, hi = tails.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (pairs[tails[mid]][0] < pairs[i][0]) lo = mid + 1; else hi = mid; }
      prev[i] = lo > 0 ? tails[lo - 1] : -1; tails[lo] = i;
    }
    const out = []; let k = tails.length ? tails[tails.length - 1] : -1;
    while (k >= 0) { out.push(pairs[k]); k = prev[k]; }
    return out.reverse();
  }
  function diffRange(a, b, a0, a1, b0, b1, ops, depth) {
    // 先頭・末尾の一致を外す
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) { ops.push(['e', a0, b0]); a0++; b0++; }
    const tail = [];
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) { a1--; b1--; tail.push(['e', a1, b1]); }
    if (a0 === a1) { for (let j = b0; j < b1; j++) ops.push(['i', -1, j]); }
    else if (b0 === b1) { for (let i = a0; i < a1; i++) ops.push(['d', i, -1]); }
    else {
      const anchors = depth < 8 ? uniqueAnchors(a, b, a0, a1, b0, b1) : [];
      if (anchors.length) {
        let pa = a0, pb = b0;
        for (const [i, j] of anchors) { diffRange(a, b, pa, i, pb, j, ops, depth + 1); ops.push(['e', i, j]); pa = i + 1; pb = j + 1; }
        diffRange(a, b, pa, a1, pb, b1, ops, depth + 1);
      } else {
        const r = myers(a, b, a0, a1, b0, b1, Math.max(400, Math.min(3000, 4e7 / (a1 - a0 + b1 - b0 + 1))));
        if (r) for (const o of r) ops.push(o);
        else { for (let i = a0; i < a1; i++) ops.push(['d', i, -1]); for (let j = b0; j < b1; j++) ops.push(['i', -1, j]); }
      }
    }
    for (let t = tail.length - 1; t >= 0; t--) ops.push(tail[t]);
  }
  // keysA, keysB：比べる鍵（文字列）の並び → [['e',i,j] | ['d',i,-1] | ['i',-1,j]]
  Z.diffKeys = (keysA, keysB) => {
    const ids = new Map(); const id = (s) => { let v = ids.get(s); if (v === undefined) { v = ids.size; ids.set(s, v); } return v; };
    const a = Int32Array.from(keysA, id), b = Int32Array.from(keysB, id);
    const ops = []; diffRange(a, b, 0, a.length, 0, b.length, ops, 0);
    return ops;
  };

  // ---------- 似ている度合い（文字の2文字組の重なり、0〜1） ----------
  const bigrams = (s) => {
    const m = new Map();
    if (s.length < 2) { if (s) m.set(s, 1); return m; }
    for (let i = 0; i < s.length - 1; i++) { const g = s.substr(i, 2); m.set(g, (m.get(g) || 0) + 1); }
    return m;
  };
  Z.bigrams = bigrams;
  Z.simGrams = (ga, gb, la, lb) => {
    if (!la && !lb) return 1; if (!la || !lb) return 0;
    let inter = 0; const [s, l] = ga.size < gb.size ? [ga, gb] : [gb, ga];
    for (const [g, n] of s) { const m = l.get(g); if (m) inter += Math.min(n, m); }
    const ta = Math.max(1, la - 1), tb = Math.max(1, lb - 1);
    return (2 * inter) / (ta + tb);
  };
  Z.similarity = (a, b) => Z.simGrams(bigrams(a), bigrams(b), a.length, b.length);

  // ---------- 順番を保ったまま、似ているものどうしを組み合わせる（重みつきの最長共通部分列） ----------
  // sim(i, j) → 0〜1。thr 未満は組まない。戻り値 [[i, j], ...]
  Z.alignBySim = (n, m, sim, thr) => {
    if (!n || !m) return [];
    if (n * m > 4e6) { // 大きすぎるときは前から順に貪欲に
      const out = []; let j0 = 0;
      for (let i = 0; i < n && j0 < m; i++) {
        let best = -1, bs = thr;
        for (let j = j0; j < Math.min(m, j0 + 50); j++) { const s = sim(i, j); if (s >= bs) { bs = s; best = j; } }
        if (best >= 0) { out.push([i, best]); j0 = best + 1; }
      }
      return out;
    }
    const S = new Float32Array((n + 1) * (m + 1)), W = m + 1, ch = new Uint8Array((n + 1) * (m + 1));
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      let best = S[(i - 1) * W + j], c = 1;
      if (S[i * W + j - 1] > best) { best = S[i * W + j - 1]; c = 2; }
      const s = sim(i - 1, j - 1);
      if (s >= thr && S[(i - 1) * W + j - 1] + s > best) { best = S[(i - 1) * W + j - 1] + s; c = 3; }
      S[i * W + j] = best; ch[i * W + j] = c;
    }
    const out = []; let i = n, j = m;
    while (i > 0 && j > 0) { const c = ch[i * W + j]; if (c === 3) { out.push([i - 1, j - 1]); i--; j--; } else if (c === 1) i--; else j--; }
    return out.reverse();
  };

  const IMG = /^(［画像[^］]*］)+$/;
  // ---------- 段落などの並びの比較 ----------
  // a, b：{ key: 比べる文字列, ... } の配列 → 行の並び
  //   { t: 'eq'|'chg'|'del'|'ins'|'mov', a: 旧の番号 or -1, b: 新の番号 or -1, sim, moveTo / moveFrom }
  Z.diffBlocks = (a, b, opt) => {
    opt = opt || {};
    const thr = opt.pairThr != null ? opt.pairThr : 0.45;
    const ops = Z.diffKeys(a.map((x) => x.key), b.map((x) => x.key));
    const rows = [];
    let i = 0;
    while (i < ops.length) {
      if (ops[i][0] === 'e') { rows.push({ t: 'eq', a: ops[i][1], b: ops[i][2] }); i++; continue; }
      const dels = [], inss = [];
      while (i < ops.length && ops[i][0] !== 'e') { if (ops[i][0] === 'd') dels.push(ops[i][1]); else inss.push(ops[i][2]); i++; }
      const ga = dels.map((k) => bigrams(a[k].key)), gb = inss.map((k) => bigrams(b[k].key));
      const pairs = Z.alignBySim(dels.length, inss.length, (x, y) => {
        const ka = a[dels[x]].key, kb = b[inss[y]].key;
        // 画像だけの段落どうしは「差し替え」とみなす
        if (IMG.test(ka) && IMG.test(kb)) return 0.9;
        const sm = Z.simGrams(ga[x], gb[y], ka.length, kb.length);
        // 片方がもう片方を丸ごと含む（書き足し・削り）なら書き換えとみなす
        if (Math.min(ka.length, kb.length) >= 2 && (ka.includes(kb) || kb.includes(ka))) return Math.max(sm, 0.6);
        // 1つ消えて1つ増えただけで、少しでも似ていれば書き換え
        if (dels.length === 1 && inss.length === 1 && sm >= 0.25) return Math.max(sm, thr);
        return sm;
      }, thr);
      let pd = 0, pi = 0;
      const flush = (x, y) => {
        // 組にならなかったものは、新しく出たもの（追加）より先に消えたもの（削除）を並べる
        while (pd < x) rows.push({ t: 'del', a: dels[pd++], b: -1 });
        while (pi < y) rows.push({ t: 'ins', a: -1, b: inss[pi++] });
      };
      for (const [x, y] of pairs) {
        flush(x, y);
        rows.push({ t: 'chg', a: dels[x], b: inss[y] });
        pd = x + 1; pi = y + 1;
      }
      flush(dels.length, inss.length);
    }
    // 移動：消えた段落と同じ（またはほぼ同じ）段落が別の場所に増えていたら「移動」
    if (opt.moves !== false) {
      const insByKey = new Map();
      rows.forEach((r, k) => { if (r.t === 'ins' && b[r.b].key.length >= (opt.moveMin || 6)) { const l = insByKey.get(b[r.b].key) || []; l.push(k); insByKey.set(b[r.b].key, l); } });
      rows.forEach((r, k) => {
        if (r.t !== 'del') return;
        const l = insByKey.get(a[r.a].key); if (!l || !l.length) return;
        const k2 = l.shift(), r2 = rows[k2];
        r.t = 'mov'; r.moveTo = r2.b; r2.t = 'mov'; r2.moveFrom = r.a; r.pairRow = k2; r2.pairRow = k;
      });
    }
    return rows;
  };

  // ---------- 文字単位の比較（書き換えの中身） ----------
  // 単語（英数字のまとまり）、漢字・かな1文字、空白、記号に分ける
  Z.tokenize = (s) => s.match(/[A-Za-z0-9_\u00C0-\u024F\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]+(?:[.,][0-9]+)*|[\s\u3000]+|[\s\S]/gu) || [];
  // 戻り値：[{ t: 'eq'|'del'|'ins', s }]（旧と新の両方の並びを含む）
  Z.diffText = (oldS, newS, norm) => {
    norm = norm || ((x) => x);
    const ta = Z.tokenize(oldS), tb = Z.tokenize(newS);
    const ka = ta.map((t) => norm(t)), kb = tb.map((t) => norm(t));
    // 空白を無視する設定では、空白どうしは同じとみなす
    const ops = Z.diffKeys(ka, kb);
    const segs = [];
    const push = (t, s) => { if (!s) return; const l = segs[segs.length - 1]; if (l && l.t === t) l.s += s; else segs.push({ t, s }); };
    for (const [o, i, j] of ops) {
      if (o === 'e') push('eq', tb[j]); else if (o === 'd') { if (ka[i] === '') push('eq', ta[i]); else push('del', ta[i]); } else { if (kb[j] === '') push('eq', tb[j]); else push('ins', tb[j]); }
    }
    return cleanup(segs);
  };
  // 変更にはさまれた短い一致（1文字だけ等）は変更にまとめ、読みやすくする
  function cleanup(segs) {
    const out = [];
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      if (s.t === 'eq' && s.s.length <= 1 && /\S/.test(s.s) && k > 0 && k < segs.length - 1 && segs[k - 1].t !== 'eq' && segs[k + 1].t !== 'eq') {
        out.push({ t: 'del', s: s.s }, { t: 'ins', s: s.s }); continue;
      }
      out.push(s);
    }
    // 隣り合う同じ種類をまとめ、del と ins は del を先に
    const res = [];
    for (let k = 0; k < out.length; k++) {
      if (out[k].t === 'eq') { const l = res[res.length - 1]; if (l && l.t === 'eq') l.s += out[k].s; else res.push({ t: 'eq', s: out[k].s }); continue; }
      let d = '', n = '';
      while (k < out.length && out[k].t !== 'eq') { if (out[k].t === 'del') d += out[k].s; else n += out[k].s; k++; }
      k--;
      if (d) res.push({ t: 'del', s: d }); if (n) res.push({ t: 'ins', s: n });
    }
    return res;
  }
  // 旧の側・新の側それぞれの表示用 HTML
  Z.segsHtml = (segs, side) => segs.map((g) => {
    if (g.t === 'eq') return Z.esc(g.s);
    if (side === 'old' && g.t === 'del') return `<del>${Z.esc(g.s)}</del>`;
    if (side === 'new' && g.t === 'ins') return `<ins>${Z.esc(g.s)}</ins>`;
    return '';
  }).join('');
  // 「何が何に変わったか」の短い説明（一覧用）
  Z.segsSummary = (segs, max) => {
    max = max || 60;
    const parts = []; let k = 0;
    while (k < segs.length) {
      if (segs[k].t === 'eq') { k++; continue; }
      let d = '', n = '';
      while (k < segs.length && segs[k].t !== 'eq') { if (segs[k].t === 'del') d += segs[k].s; else n += segs[k].s; k++; }
      // 版5.18：空白だけの違い（「空白・改行の違いは無視」を外したとき）は「「」を追加」と空に見えないように、空白と書く
      const ws = (x) => x && !x.trim();
      if (ws(d) || ws(n)) { if (!d.trim() && !n.trim()) { parts.push(d && n ? '空白の違い' : d ? '空白を削除' : '空白を追加'); continue; } }
      d = d.trim(); n = n.trim();
      parts.push(d && n ? `「${Z.clip(d, 24)}」→「${Z.clip(n, 24)}」` : d ? `「${Z.clip(d, 30)}」を削除` : `「${Z.clip(n, 30)}」を追加`);
    }
    return Z.clip(parts.join('、'), max * 2);
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

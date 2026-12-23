// 種類ごとの比較（画面に依らない部分）：文章（Word・PDF）、表（Excel・CSV）、スライド（PowerPoint）
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const LABEL = { chg: '書き換え', ins: '追加', del: '削除', mov: '移動' };
  Z.LABEL = LABEL;

  const tokNorm = (opt) => { const n = Z.normalizer(opt); return (t) => (/^[\s\u3000]+$/.test(t) ? (opt.ws ? '' : ' ') : n(t)); };

  // ---------- 文章（段落の並び）----------
  // blocks: { text, loc, page?, section? }
  Z.compareBlocks = (A, B, opt) => {
    opt = opt || {};
    const norm = Z.normalizer(opt), tn = tokNorm(opt);
    const a = A.map((x) => ({ key: norm(x.text) })), b = B.map((x) => ({ key: norm(x.text) }));
    let rows = Z.diffBlocks(a, b, { moves: opt.moves !== false });
    // 版5.29：Wordの表の行を一部だけ並べ替えたときは、中身が全部同じ段落・行を先に組にし直す（Excelと同じ。表の行が動いたときだけ）
    if (opt.moves !== false && A.some((x) => x.kind === 'row')) { const pr = partialReorder(a, b); if (pr && pr.some((r) => r.t === 'mov' && r.a >= 0 && A[r.a].kind === 'row')) rows = pr; }
    // 段落の区切りの違いをまとめる（版5.15、文章のPDFだけ）：1つの変更が段落のかけらに割れたもの（分割）と、
    // 中身の同じ文章が段落の区切りの違いだけで変わったように見えたもの（区切りだけの違い）を、文字の並びで見直す
    if (opt.reseg && opt.ws) {
      // 移動の組（pairRow）は行の番号で持っているので、まとめて行の番号が変わったら付け直す（版5.16：版5.15では、移動とまとめが同じ文書にあると止まることがあった）
      rows.forEach((r) => { if (r.pairRow != null) r.pairObj = rows[r.pairRow]; });
      rows = regroup(rows, A, B, tn);
      const idx = new Map(rows.map((r, k) => [r, k]));
      rows.forEach((r) => { if (r.pairObj) { r.pairRow = idx.get(r.pairObj); delete r.pairObj; } });
    }
    const items = [];
    rows.forEach((r, k) => {
      if (r.t === 'eq' || r.t === 'seg') return;
      if (r.t === 'mov' && r.b >= 0 && r.moveFrom != null) { r.item = rows[r.pairRow].item; return; } // 移動は1件にまとめる
      const o = r.oa || (r.a >= 0 ? A[r.a] : null), n = r.ob || (r.b >= 0 ? B[r.b] : (r.moveTo != null ? B[r.moveTo] : null));
      if (r.t === 'chg' && !r.segs) r.segs = Z.diffText(o.text, n.text, tn);
      const img = r.t === 'chg' && /^(［画像[^］]*］)+$/.test(norm(o.text)) && /^(［画像[^］]*］)+$/.test(norm(n.text));
      // 書き換えのうち、旧と新で同じ文字が7割に満たないもの（版5.12）：同じ位置の削除1件と追加1件が1件にまとまったことも考えられるので、一覧でそう示す
      const same = r.t === 'chg' && !img ? sameRatio(r.segs) : 1, big = r.t === 'chg' && !img && same < BIG_SAME;
      const it = {
        no: items.length + 1, t: r.t, label: img ? '画像の差し替え' : big ? BIG_LABEL : LABEL[r.t], big, row: k, a: r.a, b: r.t === 'mov' ? r.moveTo : r.b,
        old: o ? o.text : '', neu: n ? n.text : '', oa: r.oa, ob: r.ob, parts: r.as || r.bs ? [(r.as || []).length, (r.bs || []).length] : null,
        where: whereOf(o, n, r.moved ? 'movchg' : r.t), // 版5.29：動いて中身も変わった表の行は「旧の場所 → 新の場所」
        section: (n && n.section) || (o && o.section) || '',
        summary: img ? '画像が別のものに変わりました' : big ? `旧版と新版で同じ文字は${Math.round(same * 100)}%。別の段落の削除1件と追加1件が、同じ位置なので1件にまとまっているのかもしれません。` + Z.segsSummary(r.segs) : r.t === 'chg' ? Z.segsSummary(r.segs) : Z.clip((o || n).text.replace(/\s+/g, ' '), 60),
        ok: false, memo: '',
      };
      r.item = it; items.push(it);
    });
    rows.forEach((r) => { if (r.t === 'mov' && !r.item && r.pairRow != null) r.item = rows[r.pairRow].item; });
    return { rows, items, nA: A.length, nB: B.length, regrouped: rows.regrouped || 0 };
  };
  // 変更の行が続く所（変わっていない段落・移動にはさまれた所）ごとに、旧と新の文字を並べて比べ直す（版5.15）
  //   4文字以上続けて同じ所で、旧の段落と新の段落を結び（どちらかの段落の文字の半分以上が同じときだけ。版5.16）、結ばれた段落のまとまりを1件とする。
  //   まとまりの中に違う文字が無ければ「区切りだけの違い」（変更として数えない）。
  //   同じ文字が4文字に満たない所では結ばない（「は」「、」だけが同じ、別々の段落をまとめないため）
  const LINK = 4;
  function regroup(rows, A, B, tn) {
    const out = []; let k = 0; out.regrouped = 0;
    const isCh = (r) => r.t === 'chg' || r.t === 'del' || r.t === 'ins';
    while (k < rows.length) {
      if (!isCh(rows[k])) { out.push(rows[k]); k++; continue; }
      let e = k; while (e < rows.length && isCh(rows[e])) e++;
      const run = rows.slice(k, e); k = e;
      const oi = run.filter((r) => r.a >= 0).map((r) => r.a), ni = run.filter((r) => r.b >= 0).map((r) => r.b);
      const total = oi.reduce((s, i) => s + A[i].text.length, 0) + ni.reduce((s, j) => s + B[j].text.length, 0);
      if (run.length < 2 || !oi.length || !ni.length || total > 40000) { out.push(...run); continue; }
      // 文字（空白を除く）と、その文字がどの段落のものか
      const toks = (L, idx) => { const key = [], blk = []; for (const i of idx) for (const t of Z.tokenize(L[i].text)) { const x = tn(t); if (x) { key.push(x); blk.push(i); } } return { key, blk }; };
      const TA = toks(A, oi), TB = toks(B, ni);
      const ops = Z.diffKeys(TA.key, TB.key);
      // まとまり（Union-Find）。旧の段落は 'a'+番号、新の段落は 'b'+番号
      const par = new Map(); const f = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
      oi.forEach((i) => par.set('a' + i, 'a' + i)); ni.forEach((j) => par.set('b' + j, 'b' + j));
      // 元の組（書き換え）はほどかない：まとめるだけで、分けることはしない
      run.forEach((r) => { if (r.t === 'chg') { const x = f('a' + r.a), y = f('b' + r.b); if (x !== y) par.set(x, y); } });
      const changed = new Set();
      // 旧の段落と新の段落の組ごとに、4文字以上続けて同じ所の文字数を数える
      const shared = new Map(), lenOf = new Map();
      TA.blk.forEach((i) => lenOf.set('a' + i, (lenOf.get('a' + i) || 0) + 1)); TB.blk.forEach((j) => lenOf.set('b' + j, (lenOf.get('b' + j) || 0) + 1));
      let q = 0;
      while (q < ops.length) {
        if (ops[q][0] === 'e') {
          let w = q; while (w < ops.length && ops[w][0] === 'e') w++;
          // 同じ所を、旧の段落と新の段落の組が変わらない区間に分け、4文字以上の区間だけを数える（段落の境目で、1文字だけ隣の段落の文字と重なったものは数えない）
          for (let z = q; z < w;) {
            let y = z; const pa = TA.blk[ops[z][1]], pb = TB.blk[ops[z][2]];
            while (y < w && TA.blk[ops[y][1]] === pa && TB.blk[ops[y][2]] === pb) y++;
            if (y - z >= LINK) { const k2 = pa + ',' + pb; shared.set(k2, (shared.get(k2) || 0) + (y - z)); }
            z = y;
          }
          q = w; continue;
        }
        const o = ops[q]; if (o[0] === 'd') changed.add('a' + TA.blk[o[1]]); else changed.add('b' + TB.blk[o[2]]); q++;
      }
      // 結ぶのは、どちらかの段落の文字の半分以上が、もう片方の段落と同じときだけ（版5.16：よくある言い回しが少し重なっただけの、別の段落の削除・追加をまとめないため）
      for (const [k2, n] of shared) {
        const [pa, pb] = k2.split(',');
        if (n >= lenOf.get('a' + pa) * 0.5 || n >= lenOf.get('b' + pb) * 0.5) { const x1 = f('a' + pa), y1 = f('b' + pb); if (x1 !== y1) par.set(x1, y1); }
      }
      // 段落の文字がすべて空白などで、文字の並びに出てこない段落は、それだけで変更
      oi.forEach((i) => { if (!TA.blk.includes(i)) changed.add('a' + i); }); ni.forEach((j) => { if (!TB.blk.includes(j)) changed.add('b' + j); });
      const groups = new Map();
      run.forEach((r, p) => {
        for (const [key, side, idx] of [['a' + r.a, 'a', r.a], ['b' + r.b, 'b', r.b]]) {
          if (idx < 0) continue;
          const g = f(key); if (!groups.has(g)) groups.set(g, { p, as: [], bs: [], ch: false });
          const G0 = groups.get(g); (side === 'a' ? G0.as : G0.bs).push(idx); if (changed.has(key)) G0.ch = true; G0.p = Math.min(G0.p, p);
        }
      });
      const gs = [...groups.values()].sort((x, y) => x.p - y.p);
      let before = run.length; const res = [];
      for (const g of gs) {
        g.as.sort((x, y) => x - y); g.bs.sort((x, y) => x - y);
        if (g.as.length <= 1 && g.bs.length <= 1) {   // 元の行と同じ組なら、元の行のまま
          const ga = g.as.length ? g.as[0] : -1, gb = g.bs.length ? g.bs[0] : -1;
          const orig = run.find((r) => r.a === ga && r.b === gb);
          if (orig && g.ch) { res.push(orig); continue; }
        }
        const join = (L, idx) => (idx.length ? { ...L[idx[0]], text: idx.map((i) => L[i].text).join(''), boxes: idx.flatMap((i) => L[i].boxes || []), parts: idx.flatMap((i) => L[i].parts || []) } : null);
        const oa = join(A, g.as), ob = join(B, g.bs);
        const t = !g.ch ? 'seg' : oa && ob ? 'chg' : oa ? 'del' : 'ins';
        const r = { t, a: g.as.length ? g.as[0] : -1, b: g.bs.length ? g.bs[0] : -1, as: g.as, bs: g.bs, oa: g.as.length > 1 ? oa : null, ob: g.bs.length > 1 ? ob : null };
        if (t === 'chg') r.segs = Z.diffText(oa.text, ob.text, tn);
        res.push(r);
      }
      out.regrouped += before - res.filter((r) => r.t !== 'seg').length;
      out.push(...res);
    }
    return out;
  }
  const BIG_SAME = 0.7, BIG_LABEL = '書き換え（大きく違う）';
  Z.BIG_SAME = BIG_SAME;
  // 書き換えの、旧と新で同じ文字の割合（空白は数えない）
  function sameRatio(segs) {
    const len = (f) => segs.filter(f).reduce((n, x) => n + x.s.replace(/[\s\u3000]/g, '').length, 0);
    const eq = len((x) => x.t === 'eq'), lo = len((x) => x.t !== 'ins'), ln = len((x) => x.t !== 'del');
    // 片方を丸ごと含む（書き足しだけ・削りだけ）ものや、短い文は対象にしない
    if (lo === eq || ln === eq || Math.min(lo, ln) < 10) return 1;
    return eq / Math.max(lo, ln);
  }
  function whereOf(o, n, t) {
    const p = (x) => (x && x.page ? `p.${x.page}` : '');
    if (o && n && (o.page || n.page)) return p(o) === p(n) ? p(o) : `旧${p(o)}→新${p(n)}`;
    if (o && o.page) return `旧${p(o)}`; if (n && n.page) return `新${p(n)}`;
    const l = (n || o).loc || '';
    if ((t === 'mov' || t === 'movchg') && o && n && o.loc !== n.loc) return `${o.loc} → ${n.loc}`;
    return l;
  }

  // ---------- 表（Excel・CSV）----------
  const cellKey = (r, c) => r + ',' + c;
  function colSig(sh, c) { const m = new Map(); for (let r = 0; r < sh.nRows; r++) { const x = sh.cells.get(cellKey(r, c)); if (x) m.set(x.v, (m.get(x.v) || 0) + 1); } return m; }
  const jacc = (ma, mb) => { let i = 0, u = 0; const ks = new Set([...ma.keys(), ...mb.keys()]); for (const k of ks) { const x = ma.get(k) || 0, y = mb.get(k) || 0; i += Math.min(x, y); u += Math.max(x, y); } return u ? i / u : 1; };
  // 見出しの行：先頭10行のうち、文字（数字でない）のセルが半分以上ある最初の行
  function headerRow(sh, val) {
    for (let r = 0; r < Math.min(10, sh.nRows); r++) {
      let t = 0; for (let c = 0; c < sh.nCols; c++) { const v = val(sh.cells.get(cellKey(r, c))); if (v && isNaN(Number(v))) t++; }
      if (t >= Math.max(2, sh.nCols * 0.5)) return r;
    }
    return -1;
  }
  // 列の対応：見出しが同じ列を目印にし、残りは中身（上から順の値の一致・値の顔ぶれ）の似ている列どうしを合わせる
  function alignColumns(sa, sb, val) {
    const ha = headerRow(sa, val), hb = headerRow(sb, val);
    const N = 300;
    const colVals = (sh, c, h) => { const o = []; for (let r = h + 1; r < Math.min(sh.nRows, h + 1 + N); r++) o.push(val(sh.cells.get(cellKey(r, c)))); return o; };
    const va = Array.from({ length: sa.nCols }, (_, c) => colVals(sa, c, ha)), vb = Array.from({ length: sb.nCols }, (_, c) => colVals(sb, c, hb));
    const ca = Array.from({ length: sa.nCols }, (_, c) => colSig(sa, c)), cb = Array.from({ length: sb.nCols }, (_, c) => colSig(sb, c));
    const pos = (i, j) => { const x = va[i], y = vb[j], n = Math.min(x.length, y.length); if (!n) return 0; let e = 0; for (let k = 0; k < n; k++) if (x[k] === y[k]) e++; return e / n; };
    const sim = (i, j) => 0.6 * pos(i, j) + 0.4 * jacc(ca[i], cb[j]);
    const gapPairs = (i0, i1, j0, j1, out) => { for (const [x, y] of Z.alignBySim(i1 - i0, j1 - j0, (x, y) => sim(i0 + x, j0 + y), 0.25)) out.push([i0 + x, j0 + y]); };
    const out = [];
    if (ha >= 0 && hb >= 0) {
      const key = (sh, h, c) => { const v = val(sh.cells.get(cellKey(h, c))); return v ? 'h:' + v : '#' + Math.random(); };
      const ops = Z.diffKeys(Array.from({ length: sa.nCols }, (_, c) => key(sa, ha, c)), Array.from({ length: sb.nCols }, (_, c) => key(sb, hb, c)));
      let pi = 0, pj = 0;
      for (const [o, i, j] of ops.concat([['e', sa.nCols, sb.nCols]])) {
        if (o !== 'e') continue;
        gapPairs(pi, i, pj, j, out);
        if (i < sa.nCols) out.push([i, j]);
        pi = i + 1; pj = j + 1;
      }
    } else gapPairs(0, sa.nCols, 0, sb.nCols, out);
    return out.sort((p, q) => p[0] - q[0]);
  }
  // 版5.21：列の数が同じでも、同じ表で列の追加と削除が重なると（「耐用年数」を足して「型式」を消した、など）、見出しが別の位置へずれる。
  //   旧の見出しの文字が、新では別の列にある（1つでも）なら、列の数が違うときと同じく列を合わせ直す。見出しの名前を変えただけ（位置は同じ）なら、今までどおり同じ位置どうし
  function colsShifted(sa, sb, val) {
    const ha = headerRow(sa, val), hb = headerRow(sb, val); if (ha < 0 || hb < 0) return false;
    const hdr = (sh, h) => Array.from({ length: sh.nCols }, (_, c) => val(sh.cells.get(cellKey(h, c))));
    const A = hdr(sa, ha), B = hdr(sb, hb);
    const cnt = (xs) => xs.reduce((m, x) => (x ? m.set(x, (m.get(x) || 0) + 1) : m), new Map());
    const ma = cnt(A), mb = cnt(B);
    return A.some((x, c) => x && ma.get(x) === 1 && mb.get(x) === 1 && B[c] !== x);
  }
  // 版5.22：消した列と同じ位置に新しい列が入った（列の数も、ほかの見出しの位置も同じ）ときは、同じ位置どうしでも組にしない（列の削除＋列の追加）。
  //   見分け方：見出しの文字が違い（旧の見出しは新のどこにもなく、新の見出しは旧のどこにもない）、しかも中身もほとんど違う（上から順に同じ値が半分未満、値の顔ぶれの重なりも半分未満）。
  //   見出しの名前を変えただけなら中身は同じなので、今までどおり同じ列どうし（見出しの「値の変更」1件）
  function splitReplaced(sa, sb, val, colPairs) {
    const ha = headerRow(sa, val), hb = headerRow(sb, val); if (ha < 0 || hb < 0) return colPairs;
    const hdr = (sh, h) => Array.from({ length: sh.nCols }, (_, c) => val(sh.cells.get(cellKey(h, c))));
    const A = hdr(sa, ha), B = hdr(sb, hb), setA = new Set(A.filter(Boolean)), setB = new Set(B.filter(Boolean));
    const n = Math.min(sa.nRows - ha - 1, sb.nRows - hb - 1, 300); if (n < 3) return colPairs;
    const sig = (sh, h, c) => { const m = new Map(); for (let k = 0; k < n; k++) { const v = val(sh.cells.get(cellKey(h + 1 + k, c))); if (v !== '') m.set(v, (m.get(v) || 0) + 1); } return m; };
    return colPairs.filter(([i, j]) => {
      const x = A[i], y = B[j]; if (!x || !y || x === y || setB.has(x) || setA.has(y)) return true;
      let e = 0; for (let k = 0; k < n; k++) if (val(sa.cells.get(cellKey(ha + 1 + k, i))) === val(sb.cells.get(cellKey(hb + 1 + k, j)))) e++;
      return !(e / n < 0.5 && jacc(sig(sa, ha, i), sig(sb, hb, j)) < 0.5);
    });
  }
  // 列の対応（列の数が違うときや見出しがずれたときは、見出しと中身で合わせる）
  Z.sheetColPairs = (sa, sb, opt) => {
    opt = opt || {};
    const norm = Z.normalizer({ ws: opt.ws, width: opt.width, caseI: opt.caseI });
    const val = (x) => (x ? norm(x.v) : '');
    let colPairs;
    if ((sa.nCols === sb.nCols && !colsShifted(sa, sb, val)) || !opt.alignCols) colPairs = Array.from({ length: Math.min(sa.nCols, sb.nCols) }, (_, i) => [i, i]);
    else colPairs = alignColumns(sa, sb, val);
    if (opt.alignCols) colPairs = splitReplaced(sa, sb, val, colPairs);
    return colPairs;
  };
  // 列の対応が「同じ位置どうし」でないときだけ、旧の列 → 新の列の Map（消えた列は -1）
  Z.colMapOf = (sa, sb, colPairs) => {
    if (sa.nCols === sb.nCols && colPairs.length === sa.nCols && colPairs.every(([i, j]) => i === j)) return null;
    const m = new Map(); for (let c = 0; c < sa.nCols; c++) m.set(c, -1); for (const [i, j] of colPairs) m.set(i, j); return m;
  };
  // 版5.23：行の並べ替え。順番を見ずに中身で行を組にする（1. 中身が全部同じ行どうし、同じ中身が複数なら上から順に 2. 残りは、同じ値のセルが半分以上ある行どうしを、似ている順に）。
  //   組にした行のうち、順番どおりに並ぶいちばん長い列（最長増加部分列）から外れた行が「位置が変わった行」。それが5行以上かつ組にした行の3割以上なら、並べ替えた表とみなす。
  //   そうでなければ null（今までどおり、上から順に合わせる。一部の行の移動は「行の移動」）
  function reorderRows(sa, sb, shared, val, ka, kb) {
    const nA = sa.nRows, nB = sb.nRows; if (nA < 6 || nB < 6 || !shared.length || nA > 3000 || nB > 3000) return null;
    const mA = new Int32Array(nA).fill(-1), mB = new Int32Array(nB).fill(-1);
    const byKey = new Map(); for (let i = 0; i < nA; i++) { const l = byKey.get(ka[i].key); if (l) l.push(i); else byKey.set(ka[i].key, [i]); }
    const ptr = new Map();
    for (let j = 0; j < nB; j++) { const l = byKey.get(kb[j].key); if (!l) continue; const p = ptr.get(kb[j].key) || 0; if (p < l.length) { mA[l[p]] = j; mB[j] = l[p]; ptr.set(kb[j].key, p + 1); } }
    const ua = [], ub = []; for (let i = 0; i < nA; i++) if (mA[i] < 0) ua.push(i); for (let j = 0; j < nB; j++) if (mB[j] < 0) ub.push(j);
    if (ua.length && ub.length && ua.length * ub.length <= 4e6) {
      const cellsA = ua.map((i) => shared.map((c) => val(sa.cells.get(cellKey(i, c.o))))), cellsB = ub.map((j) => shared.map((c) => val(sb.cells.get(cellKey(j, c.n)))));
      const cand = [];
      ua.forEach((i, x) => ub.forEach((j, y) => {
        let e = 0, u = 0; for (let k = 0; k < shared.length; k++) { const p = cellsA[x][k], q = cellsB[y][k]; if (p !== '' || q !== '') { u++; if (p === q) e++; } }
        if (u && e / u >= 0.5) cand.push([e / u, Math.abs(i / nA - j / nB), i, j]);
      }));
      cand.sort((p, q) => q[0] - p[0] || p[1] - q[1]);
      for (const [, , i, j] of cand) if (mA[i] < 0 && mB[j] < 0) { mA[i] = j; mB[j] = i; }
    }
    // 最長増加部分列（新の順に並べた旧の行番号）
    const seq = []; for (let j = 0; j < nB; j++) if (mB[j] >= 0) seq.push(mB[j]);
    const tails = []; for (const x of seq) { let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (tails[m] < x) lo = m + 1; else hi = m; } tails[lo] = x; }
    const matched = seq.length, moved = matched - tails.length;
    if (matched < 5 || moved < Math.max(5, matched * 0.3)) return null;
    // 行の並び：新の順。消えた行は、旧で1つ上の行が新で置かれた所のすぐ後ろ
    const rows = [], after = new Map();
    for (let i = 0; i < nA; i++) if (mA[i] < 0) { let p = i - 1; while (p >= 0 && mA[p] < 0) p--; const at = p >= 0 ? mA[p] : -1; const l = after.get(at); if (l) l.push(i); else after.set(at, [i]); }
    const putDel = (at) => { for (const i of after.get(at) || []) rows.push({ t: 'del', a: i, b: -1 }); };
    putDel(-1);
    for (let j = 0; j < nB; j++) { if (mB[j] >= 0) rows.push({ t: ka[mB[j]].key === kb[j].key ? 'eq' : 'chg', a: mB[j], b: j }); else rows.push({ t: 'ins', a: -1, b: j }); putDel(j); }
    // 並び順の決まり：見出しの下の行が、ある列の小さい順（文字は辞書の順、数字は数の順）になっているか
    const h = Math.max(headerRow(sa, val), headerRow(sb, val), 0);
    const hdrName = (sh, c) => { const v = val(sh.cells.get(cellKey(Math.max(headerRow(sh, val), 0), c))); return v || Z.colName(c) + '列'; };
    const colVals = (sh, k) => { const vs = []; for (let r = h + 1; r < sh.nRows; r++) { const v = val(sh.cells.get(cellKey(r, k))); if (v !== '') vs.push(v); } return vs; };
    const sortedCols = (sh, side, dir) => shared.filter((c) => {
      const vs = colVals(sh, side === 'o' ? c.o : c.n);
      if (vs.length < 5 || new Set(vs).size < 3) return false;
      for (let t = 1; t < vs.length; t++) if ((dir || 1) * vs[t - 1].localeCompare(vs[t], 'ja', { numeric: true }) > 0) return false; return true;
    });
    const isNumCol = (sh, k) => colVals(sh, k).every((v) => v.replace(/[,，]/g, '') !== '' && !isNaN(Number(v.replace(/[,，]/g, ''))));
    // 小さい順でなくても、ある列の同じ値どうしがひとかたまりに並んでいれば「〇〇ごと」
    const groupedCols = (sh, side) => shared.filter((c) => {
      const k = side === 'o' ? c.o : c.n; const vs = []; for (let r = h + 1; r < sh.nRows; r++) { const v = val(sh.cells.get(cellKey(r, k))); if (v !== '') vs.push(v); }
      const d = new Set(vs).size; if (vs.length < 5 || d < 2 || d > vs.length / 3) return false;
      let runs = 1; for (let t = 1; t < vs.length; t++) if (vs[t] !== vs[t - 1]) runs++; return runs === d;
    });
    const so = sortedCols(sa, 'o'), sn = sortedCols(sb, 'n');
    const sn2 = sn.filter((c) => !so.includes(c));
    const go = groupedCols(sa, 'o'), gn = groupedCols(sb, 'n').filter((c) => !go.includes(c) && !so.includes(c));
    const oldOrder = so.length ? `旧版は「${hdrName(sa, so[0].o)}」の順` : '';
    // 版5.24：大きい順・逆の順も見る。旧と新が同じ列の小さい順なら、並べ替えたあとで番号を振り直した表
    const sdO = sortedCols(sa, 'o', -1), sd = sortedCols(sb, 'n', -1).filter((c) => !sdO.includes(c));
    const renum = sn.find((c) => so.includes(c));
    const newOrder = sn2[0] ? `新版は「${hdrName(sb, sn2[0].n)}」の順` : sd[0] ? `新版は「${hdrName(sb, sd[0].n)}」の${isNumCol(sb, sd[0].n) ? '大きい順' : '逆の順'}` : gn.length ? `新版は「${hdrName(sb, gn[0].n)}」ごとにまとめた順` : '';
    const renumText = renum ? `「${hdrName(sb, renum.n)}」は、並べ替えたあとで振り直されています。` : '';
    let hdrN = 0; const hb = headerRow(sb, val); for (let j = 0; j <= hb; j++) if (mB[j] >= 0) hdrN++;
    const dataN = matched - hdrN;
    const nChg = rows.filter((r) => r.t === 'chg').length, nIns = rows.filter((r) => r.t === 'ins').length, nDel = rows.filter((r) => r.t === 'del').length;
    const order = (oldOrder && newOrder ? `${oldOrder}、${newOrder}に並んでいます。` : newOrder ? `${newOrder}に並んでいます。`
      : renum ? `旧版も新版も「${hdrName(sb, renum.n)}」の順ですが、行の中身の並びが変わっています。` : oldOrder ? `${oldOrder}でしたが、新版はその順ではありません。` : '') + (renum && newOrder ? renumText : renum ? `「${hdrName(sb, renum.n)}」は、並べ替えたあとで振り直されたようです。` : '');
    const summary = `表の行の順番が変わりました。${order}${dataN}行のうち${moved}行の位置が変わっています。中身が同じ行は一覧に出さず、中身が変わった行（${nChg}行）と、追加（${nIns}行）・削除（${nDel}行）だけを出しています。`;
    return { rows, total: dataN + nIns + nDel, moved, oldOrder, newOrder, summary };
  }
  // 版5.29：表の一部だけの並べ替え。中身が全部同じ行どうしを、順番を見ずに先に組にする（同じ中身が複数なら上から順に）。
  //   組にした行のうち、順番どおりに並ぶいちばん長い列（最長増加部分列。長さが同じなら位置のずれが小さい列）から外れた行が「行の移動」。
  //   移動した行がないときは null（今までどおり）。残りの行（中身が変わった行・追加・削除）は、背骨の行のあいだごとに、今までどおり似たものどうしで組にする
  function partialReorder(ka, kb) {
    const nA = ka.length, nB = kb.length; if (nA > 3000 || nB > 3000) return null;
    const mA = new Int32Array(nA).fill(-1), mB = new Int32Array(nB).fill(-1);
    const byKey = new Map(); for (let i = 0; i < nA; i++) { if (ka[i].key.replace(/\u0001/g, '') === '') continue; const l = byKey.get(ka[i].key); if (l) l.push(i); else byKey.set(ka[i].key, [i]); }
    const ptr = new Map();
    for (let j = 0; j < nB; j++) { const l = byKey.get(kb[j].key); if (!l) continue; const p = ptr.get(kb[j].key) || 0; if (p < l.length) { mA[l[p]] = j; mB[j] = l[p]; ptr.set(kb[j].key, p + 1); } }
    const anc = []; for (let j = 0; j < nB; j++) if (mB[j] >= 0) anc.push([mB[j], j]);
    const n = anc.length; if (n < 2 || n > 3000) return null;
    const len = new Int32Array(n), cost = new Float64Array(n), prev = new Int32Array(n).fill(-1);
    for (let x = 0; x < n; x++) {
      len[x] = 1; cost[x] = Math.abs(anc[x][0] - anc[x][1]);
      for (let y = 0; y < x; y++) if (anc[y][0] < anc[x][0]) { const l = len[y] + 1, c = cost[y] + Math.abs(anc[x][0] - anc[x][1]); if (l > len[x] || (l === len[x] && c < cost[x])) { len[x] = l; cost[x] = c; prev[x] = y; } }
    }
    let e = -1; for (let x = 0; x < n; x++) if (e < 0 || len[x] > len[e] || (len[x] === len[e] && cost[x] < cost[e])) e = x;
    const bone = new Set(); for (let x = e; x >= 0; x = prev[x]) bone.add(x);
    if (bone.size === n) return null;
    const movA = new Map(), movB = new Map(); anc.forEach(([i, j], x) => { if (!bone.has(x)) { movA.set(i, j); movB.set(j, i); } });
    const bones = anc.filter((_, x) => bone.has(x));
    const rows = []; const pts = [[-1, -1], ...bones, [nA, nB]];
    const movTo = new Map(); // 新の番号 → 移動してきた行
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a0, b0] = pts[k], [a1, b1] = pts[k + 1];
      if (k > 0) rows.push({ t: 'eq', a: a0, b: b0 });
      const ga = [], gb = [];
      for (let i = a0 + 1; i < a1; i++) { if (movA.has(i)) rows.push({ t: 'mov', a: i, b: -1, moveTo: movA.get(i) }); else if (mA[i] < 0) ga.push(i); }
      for (let j = b0 + 1; j < b1; j++) if (mB[j] < 0) gb.push(j);
      const sub = ga.length || gb.length ? Z.diffBlocks(ga.map((i) => ka[i]), gb.map((j) => kb[j]), { pairThr: 0.3, moves: false }) : [];
      // 新の側の移動してきた行は、新の順番の位置に置く
      let si = 0;
      const putMovesBefore = (jEnd) => { for (let j = b0 + 1; j < jEnd; j++) if (movB.has(j) && !movTo.has(j)) { const o = { t: 'mov', a: -1, b: j, moveFrom: movB.get(j) }; movTo.set(j, o); rows.push(o); } };
      for (; si < sub.length; si++) {
        const r = sub[si], a = r.a >= 0 ? ga[r.a] : -1, b = r.b >= 0 ? gb[r.b] : -1;
        if (b >= 0) putMovesBefore(b);
        rows.push({ t: r.t, a, b });
      }
      putMovesBefore(b1);
    }
    // 動いて中身も変わった行：残った削除と追加のうち、セル（3つ以上）の6割以上が同じで、お互いにいちばん似ている組は、1つの行の変更にする（新の位置に置く）
    const cellsOf = (key) => key.split(/\u0001|｜/).map((x) => x.trim());
    const dels = rows.filter((r) => r.t === 'del'), inss = rows.filter((r) => r.t === 'ins');
    if (dels.length && inss.length && dels.length * inss.length <= 1e6) {
      const sc = (r, q) => { const x = cellsOf(ka[r.a].key), y = cellsOf(kb[q.b].key); if (x.length < 3 || x.length !== y.length) return 0; let e = 0, u = 0; for (let t = 0; t < x.length; t++) if (x[t] !== '' || y[t] !== '') { u++; if (x[t] === y[t]) e++; } return u ? e / u : 0; };
      const S = dels.map((r) => inss.map((q) => sc(r, q)));
      const drop = new Set();
      dels.forEach((r, x) => {
        const row = S[x], best = Math.max(...row); if (best < 0.6) return;
        const y = row.indexOf(best); if (row.filter((v) => v === best).length > 1) return;
        const col = S.map((rr) => rr[y]); if (Math.max(...col) !== best || col.filter((v) => v === best).length > 1) return;
        const q = inss[y]; q.t = 'chg'; q.a = r.a; q.moved = true; drop.add(r);
      });
      if (drop.size) { const kept = rows.filter((r) => !drop.has(r)); rows.length = 0; rows.push(...kept); }
    }
    const idx = new Map(rows.map((r, k) => [r, k]));
    rows.forEach((r, k) => { if (r.t === 'mov' && r.a >= 0) { const q = movTo.get(r.moveTo); r.pairRow = idx.get(q); q.pairRow = k; } });
    return rows;
  }
  Z.compareSheet = (sa, sb, opt, pre) => {
    opt = opt || {};
    const norm = Z.normalizer({ ws: opt.ws, width: opt.width, caseI: opt.caseI });
    const val = (x) => (x ? norm(x.v) : '');
    // 1) 列の対応
    const colPairs = pre || Z.sheetColPairs(sa, sb, opt);
    // 版5.22：数式の列の参照を、列の対応で読み替えてから比べる（このシートと、ほかのシートの参照）
    const selfMap = Z.colMapOf(sa, sb, colPairs), byMap = opt.colMaps || null;
    const mapF = selfMap || (byMap && byMap.size) ? (f) => Z.mapFormulaCols(f, selfMap, byMap) : null;
    // 列の並び（両方にある列と、片方だけの列）
    const cols = []; let pi = 0, pj = 0;
    for (const [i, j] of colPairs.concat([[sa.nCols, sb.nCols]])) {
      while (pi < i) cols.push({ o: pi++, n: -1 }); while (pj < j) cols.push({ o: -1, n: pj++ });
      if (i < sa.nCols && j < sb.nCols) cols.push({ o: i, n: j });
      pi = i + 1; pj = j + 1;
    }
    const shared = cols.filter((c) => c.o >= 0 && c.n >= 0);
    // 2) 行の対応（両方にある列の値で、行の挿入・削除を合わせる）
    const rowKey = (sh, r, side) => shared.map((c) => val(sh.cells.get(cellKey(r, side === 'o' ? c.o : c.n)))).join('\u0001');
    const ka = Array.from({ length: sa.nRows }, (_, r) => ({ key: rowKey(sa, r, 'o') }));
    const kb = Array.from({ length: sb.nRows }, (_, r) => ({ key: rowKey(sb, r, 'n') }));
    let rows;
    if (opt.alignRows === false) rows = Array.from({ length: Math.max(sa.nRows, sb.nRows) }, (_, r) => ({ t: 'pair', a: r < sa.nRows ? r : -1, b: r < sb.nRows ? r : -1 })).map((x) => (x.a < 0 ? { t: 'ins', a: -1, b: x.b } : x.b < 0 ? { t: 'del', a: x.a, b: -1 } : x));
    else rows = Z.diffBlocks(ka, kb, { pairThr: 0.3, moves: true, moveMin: 3 });
    // 版5.23：行を全部（または大きく）並べ替えた表は、順番を見ずに中身で行を組にし直す（並べ替えは1行にまとめて知らせる）
    const reo = opt.alignRows === false ? null : reorderRows(sa, sb, shared, val, ka, kb);
    if (reo) rows = reo.rows;
    else if (opt.alignRows !== false) { const pr = partialReorder(ka, kb); if (pr) rows = pr; }
    // 空の行どうし（キーが空）は「同じ」
    // 3) セルの比較
    const items = []; const cellMark = new Map(); // `${行の並びの番号},${列の並びの番号}` → 印
    const A1 = (r, c) => Z.colName(c) + (r + 1);
    const at = (ra, ca, rb, cb) => {
      const x = ra >= 0 && ca >= 0 ? A1(ra, ca) : '', y = rb >= 0 && cb >= 0 ? A1(rb, cb) : '';
      return x && y ? (x === y ? x : `${x}→${y}`) : x ? `旧${x}` : `新${y}`;
    };
    // 版5.28：行の追加・削除は、行の文字を切らずに全部入れる（full）。行の移動は今までどおり初めの80文字
    const rowText = (sh, r, full) => { const out = []; for (let c = 0; c < sh.nCols; c++) { const x = sh.cells.get(cellKey(r, c)); if (x && x.v !== '') out.push(x.v); } return full ? out.join(' ｜ ') : Z.clip(out.join(' ｜ '), 80); };
    const push = (it) => { it.no = items.length + 1; it.ok = false; it.memo = ''; it.sheet = sb.name || sa.name; items.push(it); return it; };
    rows.forEach((r, ri) => {
      if (r.t === 'ins') { const it = push({ t: 'ins', label: '行の追加', where: `新 ${r.b + 1}行目`, old: '', neu: rowText(sb, r.b, true), ri, ci: -1, full: true }); r.item = it; return; }
      if (r.t === 'del') { const it = push({ t: 'del', label: '行の削除', where: `旧 ${r.a + 1}行目`, old: rowText(sa, r.a, true), neu: '', ri, ci: -1, full: true }); r.item = it; return; }
      if (r.t === 'mov') {
        if (r.a >= 0) { const it = push({ t: 'mov', label: '行の移動', where: `旧 ${r.a + 1}行目 → 新 ${r.moveTo + 1}行目`, old: rowText(sa, r.a), neu: rowText(sb, r.moveTo), ri, ci: -1 }); r.item = it; }
        return;
      }
      // 版5.29：動いて中身も変わった行は、「行の移動」を1行出してから、変わったセルを出す
      if (r.t === 'chg' && r.moved) push({ t: 'mov', label: '行の移動', where: `旧 ${r.a + 1}行目 → 新 ${r.b + 1}行目`, old: rowText(sa, r.a, true), neu: rowText(sb, r.b, true), ri, ci: -1, full: true });
      // eq・chg：同じ行どうしをセルごとに
      cols.forEach((c, ci) => {
        const x = c.o >= 0 ? sa.cells.get(cellKey(r.a, c.o)) : null, y = c.n >= 0 ? sb.cells.get(cellKey(r.b, c.n)) : null;
        if (c.o < 0 || c.n < 0) return; // 片方だけの列は列としてまとめて出す
        const vx = val(x), vy = val(y), fx = x ? x.f : '', fy = y ? y.f : '';
        // 数式は「自分のセルから見た相対位置」で比べる（行の挿入でずれただけなら同じ）
        const fDiff = opt.formulas !== false && (mapF ? Z.relFormula(mapF(norm(fx)), r.a, c.n) : Z.relFormula(norm(fx), r.a, c.o)) !== Z.relFormula(norm(fy), r.b, c.n);
        if (vx === vy && !fDiff) return;
        let label = '値の変更';
        if (fDiff && vx === vy) label = '数式の変更';
        else if (fDiff) label = '数式と値の変更';
        else if (fx && fy) label = '計算結果の変化';
        const ex = !x || (x.v === '' && !x.f), ey = !y || (y.v === '' && !y.f);
        if (ex) label = '入力（空欄→値）'; else if (ey) label = '消去（値→空欄）';
        const sum = /数式/.test(label) ? `${fx || '（数式なし）'} → ${fy || '（数式なし）'}` : `${x && x.v !== '' ? x.v : '（空欄）'} → ${y && y.v !== '' ? y.v : '（空欄）'}`;
        const it = push({ t: 'chg', label, where: at(r.a, c.o, r.b, c.n), old: x ? x.v : '', neu: y ? y.v : '', fOld: fx, fNew: fy, summary: Z.clip(sum, 120), ri, ci });
        cellMark.set(ri + ',' + ci, it);
      });
    });
    cols.forEach((c, ci) => {
      if (c.o >= 0 && c.n >= 0) return;
      const sh = c.o >= 0 ? sa : sb, k = c.o >= 0 ? c.o : c.n;
      // 版5.21：1行目が空（表題の下に見出しがある表）なら、見出しの行の文字を出す
      let hdr = sh.cells.get(cellKey(0, k));
      if (!hdr || hdr.v === '') { const h = headerRow(sh, val); if (h > 0) hdr = sh.cells.get(cellKey(h, k)) || hdr; }
      push({ t: c.o >= 0 ? 'del' : 'ins', label: c.o >= 0 ? '列の削除' : '列の追加', where: `${c.o >= 0 ? '旧' : '新'} ${Z.colName(k)}列`, old: c.o >= 0 ? (hdr ? hdr.v : '') : '', neu: c.n >= 0 ? (hdr ? hdr.v : '') : '', ri: -1, ci });
    });
    if (reo) push({ t: 'mov', label: '行の並べ替え', where: `表全体（見出しの下の${reo.total}行）`, old: reo.oldOrder, neu: reo.newOrder, summary: reo.summary, ri: 0, ci: -1, reorder: true });
    items.sort((p, q) => (p.ri < 0 ? 1e9 : p.ri) - (q.ri < 0 ? 1e9 : q.ri) || p.ci - q.ci); items.forEach((it, i) => (it.no = i + 1));
    return { cols, rows, items, cellMark };
  };
  Z.compareBooks = (A, B, opt) => {
    // シートは名前で合わせる。名前が変わったものは中身の似ている順に
    const used = new Set(), pairs = [];
    for (const sa of A.sheets) { const sb = B.sheets.find((s) => s.name === sa.name && !used.has(s)); if (sb) used.add(sb); pairs.push({ a: sa, b: sb || null }); }
    const restB = B.sheets.filter((s) => !used.has(s));
    // 版5.34：名前が変わったシートの見つけ方は、版5.31と同じ（行の数が近く、中身の文字の似かたが0.5より大きい、いちばん似たシート）。
    //   そのうえで、別の表だとはっきりわかる組（clearlyOther）だけを外し、次に似たシートを見る。迷うときは名前の変更とみる
    for (const p of pairs) if (!p.b && restB.length) {
      let best = -1, bs = 0.5;
      restB.forEach((s, k) => { if (Math.abs(s.nRows - p.a.nRows) > Math.max(5, p.a.nRows * 0.5)) return; const sm = Z.similarity(sheetText(p.a), sheetText(s)); if (sm > bs && !clearlyOther(p.a, s)) { bs = sm; best = k; } });
      if (best >= 0) { p.b = restB.splice(best, 1)[0]; p.renamed = true; }
    }
    for (const s of restB) pairs.push({ a: null, b: s });
    // 新しいブックの順番に並べる（消えたシートは元の位置の近くに）
    const order = (p) => (p.b ? B.sheets.indexOf(p.b) : A.sheets.indexOf(p.a) - 0.5);
    pairs.sort((x, y) => order(x) - order(y));
    // 版5.22：先に全部のシートの列の対応を出し、列の対応が同じ位置どうしでないシートは、ほかのシートの数式から参照されたときにも読み替える
    const pre = new Map(), colMaps = new Map();
    for (const p of pairs) if (p.a && p.b) { const cp = Z.sheetColPairs(p.a, p.b, opt); pre.set(p, cp); const m = Z.colMapOf(p.a, p.b, cp); if (m && !p.renamed) colMaps.set(norm0(opt)(p.a.name), m); }
    const opt2 = colMaps.size ? { ...opt, colMaps } : opt;
    const sheets = pairs.map((p) => {
      if (p.a && p.b) {
        const r = Z.compareSheet(p.a, p.b, opt2, pre.get(p));
        // 版5.32：シートの名前だけを変えたときも、一覧とCSVに1行出す（今までは見出しの札だけだった）
        if (p.renamed) { r.items.unshift({ t: 'chg', label: 'シート名の変更', where: `シート「${p.a.name}」→「${p.b.name}」`, old: p.a.name, neu: p.b.name, ri: -1, ci: -1, ok: false, memo: '' }); r.items.forEach((it, i) => (it.no = i + 1)); }
        return { name: p.b.name, oldName: p.a.name, renamed: !!p.renamed, a: p.a, b: p.b, ...r, status: r.items.length > (p.renamed ? 1 : 0) ? 'changed' : (p.renamed ? 'renamed' : 'same') };
      }
      const s = p.a || p.b;
      // 版5.32：消えた・増えたシートの中身は、切らずに全部入れる（行ごとにセルを ｜ でつなぎ、行と行は ／ でつなぐ）。
      //   一覧は長いときたたむ（「全文を見る」）。CSVとレポートは全文。ExcelでCSVを開いたときの1つのセルの上限（32,767文字）を超えないよう、
      //   3万文字を超えるシートだけ、行の切れ目で「（続き）」の行に分ける
      const lab = p.a ? 'シートの削除' : 'シートの追加', parts = sheetChunks(s, 30000), size = `${s.nRows}行×${s.nCols}列`;
      const items = parts.map((t, k) => ({ no: k + 1, t: p.a ? 'del' : 'ins', label: k ? `${lab}（続き${k + 1}/${parts.length}）` : lab, where: `シート「${s.name}」（${size}）`, old: p.a ? t : '', neu: p.b ? t : '', ri: -1, ci: -1, ok: false, memo: '', sheet: s.name, full: true }));
      return { name: s.name, a: p.a, b: p.b, status: p.a ? 'removed' : 'added', items, cols: [], rows: [] };
    });
    let no = 0; for (const s of sheets) for (const it of s.items) { it.gno = ++no; it.sheet = s.name; }
    return { sheets, items: sheets.flatMap((s) => s.items) };
  };
  const norm0 = (opt) => Z.normalizer({ ws: (opt || {}).ws, width: (opt || {}).width, caseI: (opt || {}).caseI });
  // 版5.34：別の表だとはっきりわかるか。次のどちらかのときだけ true（どちらでもなければ、名前の変更とみてよい）
  //   1) 見出しの行（初めの5行のうち、文字の入ったセルがいちばん多い行）の文字が半分以上違い、全部のセルの値も半分近く以上違う（どちらも3行以上のシート）
  //   2) 1回しか出てこない値（番号・品名・数・日付など）が3つ以上ある列が3つ以上あるのに、相手にもその半分以上がある列は1つ以下で、
  //      1回しか出てこない値で相手にもあるものが、少ないほうの数の45%に届かない（番号の付け方だけ同じ、ひな形の行がいくつかだけ同じ、など）
  //   値の少ない小さい表、同じ値がくり返す表、1列だけ残ってほかが全部変わった表は、どちらにも当たらないので外さない
  function cellsOf(sh) { const out = []; for (const [k, x] of sh.cells) { const t = String(x.v == null ? '' : x.v).trim(); if (t) { const q = k.split(','); out.push([+q[0], +q[1], t]); } } return out; }
  function headerSet(sh, cs) { const n = Math.min(5, sh.nRows), cnt = new Array(n).fill(0); for (const [r] of cs) if (r < n) cnt[r]++; let h = 0; for (let r = 1; r < n; r++) if (cnt[r] > cnt[h]) h = r; return new Set(cs.filter((c) => c[0] === h).map((c) => c[2])); }
  function clearlyOther(a, b) {
    const ca = cellsOf(a), cb = cellsOf(b);
    const ma = new Map(), mb = new Map(); for (const c of ca) ma.set(c[2], (ma.get(c[2]) || 0) + 1); for (const c of cb) mb.set(c[2], (mb.get(c[2]) || 0) + 1);
    let same = 0; for (const [t, v] of ma) same += Math.min(v, mb.get(t) || 0);
    const ms = same / Math.max(ca.length, cb.length, 1);
    if (a.nRows >= 3 && b.nRows >= 3) {
      const ha = headerSet(a, ca), hb = headerSet(b, cb); let hs = 0; for (const t of ha) if (hb.has(t)) hs++;
      const hov = ha.size || hb.size ? hs / Math.max(ha.size, hb.size) : 1;
      if (hov <= 0.5 && ms <= 0.55) return true;
    }
    const ua = new Map(); for (const c of ca) if (ma.get(c[2]) === 1) ua.set(c[2], c[1]);
    const ub = new Set(); for (const [t, v] of mb) if (v === 1) ub.add(t);
    if (!ua.size || !ub.size) return false;
    let inter = 0; const per = new Map();
    for (const [t, c] of ua) { const q = per.get(c) || [0, 0]; q[0]++; if (ub.has(t)) { inter++; q[1]++; } per.set(c, q); }
    const info = [...per.values()].filter((q) => q[0] >= 3), good = info.filter((q) => q[1] / q[0] >= 0.5);
    return info.length >= 3 && good.length <= 1 && inter / Math.min(ua.size, ub.size) < 0.45;
  }
  // 版5.32：シートの全部のセルの文字（行の順。空の行は飛ばす）。max 文字を超えるときは、行の切れ目で分ける
  function sheetChunks(sh, max) {
    const rows = [];
    for (let r = 0; r < sh.nRows; r++) { const v = []; for (let c = 0; c < sh.nCols; c++) { const x = sh.cells.get(r + ',' + c); if (x && x.v !== '') v.push(x.v); else if (x && x.f) v.push(x.f); } if (v.length) rows.push(v.join(' ｜ ')); }
    if (!rows.length) return ['（セルはありません）'];
    const out = []; let cur = '';
    for (const t of rows) { if (cur && cur.length + t.length + 3 > max) { out.push(cur); cur = ''; } cur = cur ? cur + ' ／ ' + t : t; }
    out.push(cur); return out;
  }
  function sheetText(sh, max) { const v = []; for (const x of sh.cells.values()) { v.push(x.v); if (v.length > 400) break; } const s = v.join(' '); return max ? Z.clip(s, max) : s; }

  // ---------- スライド（PowerPoint）----------
  const slideKey = (s, norm) => norm(s.title + '\n' + s.title + '\n' + s.text);
  // スライドの組み合わせ：順番どおりに似たものを合わせ、残りから並べ替えを見つける
  // 版5.24：スライドのPDFの組み合わせ。先に「まず同じスライド」と言える組（文字が全部同じ、または似ている度合いが0.8以上でお互いにいちばん似ている）を、順番を見ずに決める（目印）。
  //   目印のうち、旧と新で順番どおりに並ぶいちばん長い列を背骨にし、外れた目印は「順番の入れ替え」。背骨の目印のあいだにある残りのスライドだけを、今までどおり順番どおりに似たものどうしで組にする。
  //   追加と入れ替えが重なっても、目印が先に決まるので、違うスライドどうしを組にしない
  //   版5.25：文字が同じスライドが資料の中に2枚以上ある（絵だけのスライドで、残る文字がフッターだけ、など）ときは、文字では見分けられないので、そのスライドどうしは見た目（vis）だけで比べる
  // 版5.30：同じ位置で別のスライドに差し替えた組を分ける（スライドのPDF）
  Z.splitReplacedSlides = (pairs, PA, PB, norm, ka, kb, pic) => {
    const cnt = (pg) => { const m = new Map(); pg.forEach((p) => new Set(p.lines.map(norm)).forEach((l) => m.set(l, (m.get(l) || 0) + 1))); return m; };
    const cA = cnt(PA), cB = cnt(PB);
    const boiler = (m, n) => (l) => (m.get(l) || 0) >= Math.max(2, n * 0.4) || /^[\d\s\/\-]*$/.test(l);
    const bA = boiler(cA, PA.length), bB = boiler(cB, PB.length);
    const out = [];
    for (const p of pairs) {
      if (p.a < 0 || p.b < 0 || ka[p.a] === kb[p.b]) { out.push(p); continue; }
      const la = PA[p.a].lines.map(norm).filter((l) => l && !bA(l)), lb = PB[p.b].lines.map(norm).filter((l) => l && !bB(l));
      if (!la.length || !lb.length) { out.push(p); continue; }
      const sb = new Set(lb);
      if (la.some((l) => sb.has(l))) { out.push(p); continue; }
      const gb = lb.map(Z.bigrams);
      const ls = la.map((l) => { const g = Z.bigrams(l); return Math.max(0, ...lb.map((m, k) => Z.simGrams(g, gb[k], l.length, m.length))); });
      const lmean = ls.reduce((x, y) => x + y, 0) / ls.length;
      const ja = la.join(''), jb = lb.join(''), t = Z.simGrams(Z.bigrams(ja), Z.bigrams(jb), ja.length, jb.length);
      const pv = pic ? pic(p.a, p.b) : null;
      const f = { a: p.a, b: p.b, na: la.length, nb: lb.length, ca: ja.length, cb: jb.length, lmean, t, pv };
      const split = Z.splitDecide(f);
      if (Z._splitLog) Z._splitLog.push({ ...f, split });
      if (split) { out.push({ a: p.a, b: -1 }); out.push({ a: -1, b: p.b, split: true }); } else out.push(p);
    }
    return out;
  };
  // 版5.31：文字だけで決めない。文字の違いが大きくても、
  //   1) 絵・写真・図（資料のどのページにもある背景・ロゴと、文字のマスを除いた所）がどちらかにあって、その色がほとんど違う（絵のあるマスの半分より多くが違い、違うマスがページの3%以上）→ 分ける
  //   2) 同じ絵がページの15%以上を占める（写真・図はそのままで、見出しや短い文だけ替えた）→ 分けない。ただし、どちらの文字も30文字以上あって全部違うときは分ける
  //   3) 絵では決められない（絵がない、または表の枠・小さな図形だけが同じ）→ 文字が3行以上（旧と新の合計）あり、多いほうが10文字以上のときだけ分ける（見出しだけ・数字1つだけ・短い1行だけのスライドは分けない）
  Z.splitDecide = (f) => {
    if (!(f.lmean < 0.14 && f.t < 0.14)) return false;
    const pv = f.pv, uSame = pv ? pv.u * pv.same : 0, uDiff = pv ? pv.u * (1 - pv.same) : 0;
    if (pv && pv.same < 0.5 && uDiff >= 0.03) return true;
    if (uSame >= 0.15) return Math.min(f.ca, f.cb) >= 30;
    return f.na + f.nb >= 3 && Math.max(f.ca, f.cb) >= 10;
  };
  Z.matchSlidesAnchored = (nA, nB, sim, thr, keyA, keyB, vis, titleA, titleB, picSame) => {
    thr = thr == null ? 0.3 : thr;
    if (!nA || !nB) return Z.matchSlides(nA, nB, sim, thr);
    const cA = new Map(), cB = new Map(); keyA.forEach((k) => cA.set(k, (cA.get(k) || 0) + 1)); keyB.forEach((k) => cB.set(k, (cB.get(k) || 0) + 1));
    const shared = (i, j) => keyA[i] === keyB[j] && ((cA.get(keyA[i]) || 0) > 1 || (cB.get(keyB[j]) || 0) > 1);
    const S = Array.from({ length: nA }, (_, i) => Array.from({ length: nB }, (_, j) => (vis && shared(i, j) ? vis(i, j) : sim(i, j))));
    const mA = new Int32Array(nA).fill(-1), mB = new Int32Array(nB).fill(-1);
    // 1) 文字が全部同じスライド（その文字のスライドが旧にも新にも1枚だけのとき。2枚以上あるときは 2) で見た目も見る）
    const byKey = new Map(); for (let i = 0; i < nA; i++) if (keyA[i] && (vis ? cA.get(keyA[i]) === 1 && cB.get(keyA[i]) === 1 : true)) { const l = byKey.get(keyA[i]); if (l) l.push(i); else byKey.set(keyA[i], [i]); }
    for (let j = 0; j < nB; j++) { const l = keyB[j] && byKey.get(keyB[j]); if (l && l.length) { const i = l.shift(); mA[i] = j; mB[j] = i; } }
    // 2) よく似ていて、お互いにいちばん似ている組
    const cand = []; for (let i = 0; i < nA; i++) if (mA[i] < 0) for (let j = 0; j < nB; j++) if (mB[j] < 0 && S[i][j] >= 0.8) cand.push([S[i][j], i, j]);
    cand.sort((p, q) => q[0] - p[0]);
    for (const [v, i, j] of cand) {
      if (mA[i] >= 0 || mB[j] >= 0) continue;
      // 版5.25：組になったスライドも含めた全部の中で、2番目より0.02以上似ているときだけ（同じひな形のスライドばかりの資料で、別のスライドを目印にしない）
      let best = true; for (let k = 0; k < nB && best; k++) if (k !== j && S[i][k] > v - (vis ? 0.02 : 0) && (vis || mB[k] < 0)) best = false;
      for (let k = 0; k < nA && best; k++) if (k !== i && S[k][j] > v - (vis ? 0.02 : 0) && (vis || mA[k] < 0)) best = false;
      if (best) { mA[i] = j; mB[j] = i; }
    }
    // 3) 背骨：目印を旧の順に並べ、新の番号が増えていくいちばん長い列
    const anc = []; for (let i = 0; i < nA; i++) if (mA[i] >= 0) anc.push([i, mA[i]]);
    //   同じ長さの列がいくつかあるときは、旧と新の位置のずれ（|旧の番号−新の番号|の合計）が小さい列（入れ替えた2枚だけを外し、動いていないスライドを残す）
    const n = anc.length, len = new Int32Array(n), cost = new Float64Array(n), prev = new Int32Array(n).fill(-1);
    for (let x = 0; x < n; x++) {
      len[x] = 1; cost[x] = Math.abs(anc[x][0] - anc[x][1]);
      for (let y = 0; y < x; y++) if (anc[y][1] < anc[x][1]) { const l = len[y] + 1, c = cost[y] + Math.abs(anc[x][0] - anc[x][1]); if (l > len[x] || (l === len[x] && c < cost[x])) { len[x] = l; cost[x] = c; prev[x] = y; } }
    }
    let e = -1; for (let x = 0; x < n; x++) if (e < 0 || len[x] > len[e] || (len[x] === len[e] && cost[x] < cost[e])) e = x;
    const bone = new Set(); for (let x = e; x >= 0; x = prev[x]) bone.add(x);
    const pairs = [], movedPairs = [];
    anc.forEach((p, x) => (bone.has(x) ? pairs : movedPairs).push(p));
    const usedA = new Set(anc.map((p) => p[0])), usedB = new Set(anc.map((p) => p[1]));
    // 4) 背骨のあいだの残りを、順番どおりに似たものどうしで。版5.25：ただし、お互いが（組になったスライドも含めた全部の中で）いちばん似ている組だけ。
    //    同じ位置で1枚消して別の1枚を足したとき、同じひな形どうしの似ている度合いだけで「書き換え」と組にしないため
    //    組にしてよいのは、a) 見出し（1行目）が同じ（中身を全部書き直しても同じスライド）、b) どちらも文字では見分けられないスライド（絵だけ、など。位置で組む）、
    //    c) お互いが全部の中でいちばん似ていて、2番目より0.02以上似ている（同じひな形のスライドばかりで、どれとも同じくらい似ているときは組にしない）
    const rowMax = S.map((r) => Math.max(...r)), colMax = Array.from({ length: nB }, (_, j) => Math.max(...S.map((r) => r[j])));
    const second = (vals, k) => Math.max(-1, ...vals.filter((_, x) => x !== k));
    const mutual = (i, j) => S[i][j] >= rowMax[i] && S[i][j] >= colMax[j] && S[i][j] - second(S[i], j) >= 0.02 && S[i][j] - second(S.map((r) => r[j]), i) >= 0.02;
    //    版5.31：d) 文字を除いた絵・写真・図がほとんど同じで、ページの1割以上を占める（見出しだけを替えた写真や図のスライド）
    const gapOk = (i, j) => (titleA && titleA[i] && titleA[i] === titleB[j]) || shared(i, j) || mutual(i, j) || (picSame ? picSame(i, j) : false);
    const pts = [[-1, -1], ...pairs].sort((p, q) => p[0] - q[0]); pts.push([nA, nB]);
    for (let k = 0; k + 1 < pts.length; k++) {
      const ia = [], jb = [];
      for (let i = pts[k][0] + 1; i < pts[k + 1][0]; i++) if (!usedA.has(i)) ia.push(i);
      for (let j = pts[k][1] + 1; j < pts[k + 1][1]; j++) if (!usedB.has(j)) jb.push(j);
      const ok = (x, y) => gapOk(ia[x], jb[y]);
      for (const [x, y] of Z.alignBySim(ia.length, jb.length, (x, y) => (vis && !ok(x, y) ? 0 : S[ia[x]][jb[y]]), thr)) { pairs.push([ia[x], jb[y]]); usedA.add(ia[x]); usedB.add(jb[y]); }
      //    版5.26：d) 文字がまったく同じ（絵だけ、など）で、見た目では組にならずに残った旧と新は、順番どおりに組にする（写真を大きく動かした・小さくした同じスライド。版5.24と同じ）
      if (vis) {
        const ra = ia.filter((i) => !usedA.has(i)), rb = jb.filter((j) => !usedB.has(j));
        if (ra.length === rb.length) ra.forEach((i, t) => { if (shared(i, rb[t])) { pairs.push([i, rb[t]]); usedA.add(i); usedB.add(rb[t]); } });
      }
    }
    // 5) 残りは、別の場所にとても似たスライドがあれば入れ替え。ただし、お互いが（組になったスライドも含めた全部の中で）いちばん似ているときだけ。
    //    同じひな形のスライドが並ぶ資料で、消したスライドと足したスライドを「入れ替え」と取り違えないため
    for (let i = 0; i < nA; i++) {
      if (usedA.has(i)) continue;
      let best = -1, bs = 0.6;
      for (let j = 0; j < nB; j++) { if (usedB.has(j)) continue; if (S[i][j] > bs) { bs = S[i][j]; best = j; } }
      if (best >= 0 && bs >= rowMax[i] && bs >= colMax[best]) {
        // 版5.26：前後の組と順番が食い違わないなら、動いていないので「入れ替え」にせず、ふつうの組（書き換え）にする
        const before = pairs.filter((p) => p[0] < i), after = pairs.filter((p) => p[0] > i);
        const inOrder = before.every((p) => p[1] < best) && after.every((p) => p[1] > best);
        (inOrder ? pairs : movedPairs).push([i, best]); usedA.add(i); usedB.add(best);
      }
    }
    const list = [];
    for (const [i, j] of pairs) list.push({ a: i, b: j, moved: false });
    for (const [i, j] of movedPairs) list.push({ a: i, b: j, moved: true });
    for (let i = 0; i < nA; i++) if (!usedA.has(i)) list.push({ a: i, b: -1 });
    for (let j = 0; j < nB; j++) if (!usedB.has(j)) list.push({ a: -1, b: j });
    const posOfA = new Map(list.filter((x) => x.b >= 0 && x.a >= 0).map((x) => [x.a, x.b]));
    const ord = (x) => { if (x.b >= 0) return x.b; let k = x.a - 1; while (k >= 0 && !posOfA.has(k)) k--; return (k >= 0 ? posOfA.get(k) : -1) + 0.5 + x.a / 1e4; };
    return list.sort((p, q) => ord(p) - ord(q));
  };
  Z.matchSlides = (nA, nB, sim, thr) => {
    const pairs = Z.alignBySim(nA, nB, sim, thr == null ? 0.3 : thr);
    const usedA = new Set(pairs.map((p) => p[0])), usedB = new Set(pairs.map((p) => p[1]));
    const moved = [];
    for (let i = 0; i < nA; i++) {
      if (usedA.has(i)) continue;
      let best = -1, bs = 0.6;
      for (let j = 0; j < nB; j++) { if (usedB.has(j)) continue; const s = sim(i, j); if (s > bs) { bs = s; best = j; } }
      if (best >= 0) { moved.push([i, best]); usedA.add(i); usedB.add(best); }
    }
    // 並び：新しい方の順番で。消えたスライドは前のスライドの後ろへ
    const list = [];
    for (const [i, j] of pairs) list.push({ a: i, b: j, moved: false });
    for (const [i, j] of moved) list.push({ a: i, b: j, moved: true });
    for (let i = 0; i < nA; i++) if (!usedA.has(i)) list.push({ a: i, b: -1 });
    for (let j = 0; j < nB; j++) if (!usedB.has(j)) list.push({ a: -1, b: j });
    const posOfA = new Map(list.filter((x) => x.b >= 0 && x.a >= 0).map((x) => [x.a, x.b]));
    const ord = (x) => { if (x.b >= 0) return x.b; let k = x.a - 1; while (k >= 0 && !posOfA.has(k)) k--; return (k >= 0 ? posOfA.get(k) : -1) + 0.5 + x.a / 1e4; };
    return list.sort((p, q) => ord(p) - ord(q));
  };
  Z.comparePptx = (A, B, opt) => {
    opt = opt || {};
    const norm = Z.normalizer(opt), tn = tokNorm(opt);
    const ka = A.slides.map((s) => slideKey(s, norm)), kb = B.slides.map((s) => slideKey(s, norm));
    const ga = ka.map(Z.bigrams), gb = kb.map(Z.bigrams);
    const pairs = Z.matchSlides(A.slides.length, B.slides.length, (i, j) => (ka[i] === kb[j] ? 1 : Z.simGrams(ga[i], gb[j], ka[i].length, kb[j].length)), 0.3);
    const items = []; let omitted = 0;
    const slides = pairs.map((p, pi) => {
      const sa = p.a >= 0 ? A.slides[p.a] : null, sb = p.b >= 0 ? B.slides[p.b] : null;
      const its = [];
      const add = (it) => { it.ok = false; it.memo = ''; it.pi = pi; its.push(it); };
      const sname = (s) => `スライド${s.no}`;
      // 版5.28：消えた・増えたスライドは、見出しだけでなく、比べている文字（図形・表・ノート）を全部入れる（一覧は長いときたたむ。CSVとレポートは全文）
      const allText = (s) => [s.text.replace(/\n/g, ' '), s.notes && s.notes.length ? `ノート：${s.notes.join(' ')}` : ''].filter(Boolean).join(' ') || s.title;
      if (!sa) add({ t: 'ins', label: 'スライドの追加', where: `新 ${sname(sb)}`, old: '', neu: allText(sb), full: true });
      else if (!sb) add({ t: 'del', label: 'スライドの削除', where: `旧 ${sname(sa)}`, old: allText(sa), neu: '', full: true });
      else {
        if (p.moved) add({ t: 'mov', label: '順番の入れ替え', where: `旧 ${sname(sa)} → 新 ${sname(sb)}`, old: sa.title, neu: sb.title });
        if (sa.hidden !== sb.hidden) add({ t: 'chg', label: sb.hidden ? '非表示に変更' : '表示に変更', where: sname(sb), old: '', neu: '' });
        const shs = compareShapes(sa, sb, norm, tn, A, B); omitted += shs.omitted || 0;
        for (const it of shs) add(it);
        const nd = Z.compareBlocks(sa.notes.map((t) => ({ text: t })), sb.notes.map((t) => ({ text: t })), opt);
        for (const it of nd.items) add({ t: it.t, label: `ノートの${it.label}`, where: `${sname(sb)}・ノート`, old: it.old, neu: it.neu, summary: it.summary });
      }
      const where = sa && sb ? (sa.no === sb.no ? `${sa.no}` : `旧${sa.no}→新${sb.no}`) : sa ? `旧${sa.no}` : `新${sb.no}`;
      for (const it of its) { it.no = items.length + 1; items.push(it); }
      return { a: sa, b: sb, moved: !!p.moved, label: where, items: its, status: !sa ? 'added' : !sb ? 'removed' : its.length ? 'changed' : 'same' };
    });
    return { slides, items, W: B.W, H: B.H, WA: A.W, HA: A.H, omittedNum: omitted };
  };
  function compareShapes(sa, sb, norm, tn) {
    const out = [];
    const A = sa.shapes, B = sb.shapes;
    const txt = (s) => norm(s.text.join('\n'));
    const usedA = new Set(), usedB = new Set(), pairs = [];
    const tryPair = (f) => { A.forEach((x, i) => { if (usedA.has(i)) return; const j = B.findIndex((y, k) => !usedB.has(k) && f(x, y)); if (j >= 0) { usedA.add(i); usedB.add(j); pairs.push([i, j]); } }); };
    tryPair((x, y) => x.name === y.name && x.id === y.id && x.kind === y.kind);
    tryPair((x, y) => x.ph && x.ph === y.ph && x.kind === y.kind);
    tryPair((x, y) => x.kind === y.kind && txt(x) && txt(x) === txt(y));
    tryPair((x, y) => x.kind === y.kind && txt(x) && Z.similarity(txt(x), txt(y)) > 0.5);
    tryPair((x, y) => x.kind === y.kind && x.img && y.img && x.img.hash === y.img.hash);
    tryPair((x, y) => x.name === y.name && x.kind === y.kind);
    const PH = { title: 'タイトル', ctrTitle: 'タイトル', subTitle: 'サブタイトル', body: '本文の枠', obj: '本文の枠', tbl: '表の枠', chart: 'グラフの枠', pic: '画像の枠', dt: '日付', ftr: 'フッター', sldNum: 'スライド番号' };
    const nm = (s) => (s.ph ? PH[s.ph] || '枠' : KIND[s.kind] || '図形') + (s.name && !s.ph ? `「${s.name}」` : '');
    const where = (s) => `スライド${sb.no}・${nm(s)}`;
    out.omitted = 0;
    for (const [i, j] of pairs) {
      const x = A[i], y = B[j];
      // 版5.18：スライド番号の枠で、番号がスライドの位置（旧の何枚目・新の何枚目）どおりに変わっただけなら、変更として数えない（数えなかった件数は画面に出す）
      if (x.ph === 'sldNum' && y.ph === 'sldNum' && /^\s*\d{1,3}\s*$/.test(x.text.join('')) && /^\s*\d{1,3}\s*$/.test(y.text.join('')) && +x.text.join('') === sa.no && +y.text.join('') === sb.no) {
        if (sa.no !== sb.no) out.omitted++;
        continue;
      }
      // 版5.18：文字が1段落どうしの図形（「342」→「356」など）は、削除と追加に分けずに書き換え1件にする
      if (x.text.length === 1 && y.text.length === 1 && norm(x.text[0]) !== norm(y.text[0]) && norm(x.text[0]) && norm(y.text[0])) {
        const segs = Z.diffText(x.text[0], y.text[0], tn);
        const same = sameRatio(segs), big = same < BIG_SAME;   // 7割の判定と内容の書き方は文章と同じ
        out.push({ t: 'chg', label: `文字の${big ? BIG_LABEL : '書き換え'}`, big, where: where(y), old: x.text[0], neu: y.text[0], summary: (big ? `旧版と新版で同じ文字は${Math.round(same * 100)}%。別の段落の削除1件と追加1件が、同じ位置なので1件にまとまっているのかもしれません。` : '') + Z.segsSummary(segs), shA: i, shB: j, segs });
      } else if (x.text.length || y.text.length) {
        const r = Z.compareBlocks(x.text.map((t) => ({ text: t })), y.text.map((t) => ({ text: t })), { ws: true, width: false });
        for (const it of r.items) out.push({ t: it.t, label: `文字の${it.label}`, where: where(y), old: it.old, neu: it.neu, summary: it.summary, shA: i, shB: j, segs: it.t === 'chg' ? Z.diffText(it.old, it.neu, tn) : null });
      }
      if (x.img && y.img && x.img.hash !== y.img.hash) out.push({ t: 'chg', label: '画像の差し替え', where: where(y), old: '', neu: '', summary: '画像が別のものに変わりました', geo: true, shA: i, shB: j });
      if (x.box && y.box) {
        const d = ['x', 'y', 'w', 'h'].map((k) => Z.emuToCm(y.box[k] - x.box[k]));
        const moved = Math.abs(d[0]) >= 0.1 || Math.abs(d[1]) >= 0.1, sized = Math.abs(d[2]) >= 0.1 || Math.abs(d[3]) >= 0.1;
        if (moved || sized) {
          const parts = [];
          if (moved) parts.push(`位置 ${fmtD(d[0], '右', '左')}${d[0] && d[1] ? '、' : ''}${fmtD(d[1], '下', '上')}`);
          if (sized) parts.push(`大きさ 幅${sg(d[2])}cm・高さ${sg(d[3])}cm`);
          out.push({ t: 'chg', label: moved && sized ? '位置と大きさ' : moved ? '位置の変更' : '大きさの変更', where: where(y), old: '', neu: '', summary: parts.join('／'), shA: i, shB: j, geo: true });
        }
      }
    }
    // 版5.28：図形の追加・削除は、図形の文字を切らずに全部入れる
    A.forEach((x, i) => { if (!usedA.has(i)) out.push({ t: 'del', label: `${KIND[x.kind] || '図形'}の削除`, where: `スライド${sb.no}`, old: x.text.join(' ') || x.name, neu: '', shA: i, full: true }); });
    B.forEach((y, j) => { if (!usedB.has(j)) out.push({ t: 'ins', label: `${KIND[y.kind] || '図形'}の追加`, where: `スライド${sb.no}`, old: '', neu: y.text.join(' ') || y.name, shB: j, full: true }); });
    return out;
  }
  const KIND = { sp: '図形', pic: '画像', table: '表', chart: 'グラフ', line: '線', object: '埋め込み' };
  const sg = (v) => (v > 0 ? '+' : '') + v;
  const fmtD = (v, p, m) => (!v ? '' : `${v > 0 ? p : m}へ${Math.abs(v)}cm`);

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

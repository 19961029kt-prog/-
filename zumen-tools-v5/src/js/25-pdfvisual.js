// PDF をブラウザで開く・描く・見た目の違いを探す（文章のPDF・スライドのPDFで使う）
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};

  Z.pdfOpen = async (u8) => {
    const env = Z.env;
    // pdf.js は渡したデータを手放すので、写しを渡す
    const doc = await env.pdfjsLib.getDocument({ data: u8.slice(), ...env.docOptions, isEvalSupported: false }).promise;
    return doc;
  };
  // ページを幅 width [px] で描いた canvas を返す
  Z.pdfRender = async (doc, no, width, opt) => {
    const page = await doc.getPage(no);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = width / vp1.width;
    const vp = page.getViewport({ scale });
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
    const ctx = cv.getContext('2d', { willReadFrequently: !!(opt && opt.read) });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp, annotationMode: 0 }).promise;
    page.cleanup();
    cv.pw = vp1.width; cv.ph = vp1.height;
    return cv;
  };
  // 小さな濃淡の並び（ページどうしの似ている度合いを見る用）
  Z.thumbVec = (cv, w, h) => {
    w = w || 32; h = h || 24;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, v = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) v[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
    return v;
  };
  // 版5.31：絵・写真・図・表の枠などを見るための、文字を除いたマス目（48マス幅、色つき）。文字の入ったマスは見ない
  Z.picGrid = (cv, pg, W0) => {
    const W = W0 || 48, H = Math.max(1, Math.round(W * cv.height / cv.width));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, rgb = new Float32Array(W * H * 3), txt = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) { rgb[i * 3] = d[i * 4] / 255; rgb[i * 3 + 1] = d[i * 4 + 1] / 255; rgb[i * 3 + 2] = d[i * 4 + 2] / 255; }
    if (pg && pg.items) for (const it of pg.items) {
      if (!it.str || !it.str.trim()) continue;
      const x0 = Math.floor((it.x - it.h * 0.2) / pg.w * W), x1 = Math.ceil((it.x + it.w + it.h * 0.2) / pg.w * W);
      const y0 = Math.floor((it.y - it.h * 1.1) / pg.h * H), y1 = Math.ceil((it.y + it.h * 0.35) / pg.h * H);
      for (let yy = Math.max(0, y0); yy < Math.min(H, y1); yy++) for (let xx = Math.max(0, x0); xx < Math.min(W, x1); xx++) txt[yy * W + xx] = 1;
    }
    // 版5.37：色の対応が場所ごとにそろっているかを見るための、2倍細かいマス目
    return W0 ? { W, H, rgb, txt } : { W, H, rgb, txt, fine: Z.picGrid(cv, pg, 96) };
  };
  // 版5.31：2枚の絵が同じかどうか。資料のどのページにもある背景・ロゴ（全部のページの真ん中の色）と文字のマスを除いて、絵のあるマスのうち色が同じマスの割合。
  //   絵のあるマスがどちらにもほとんどないときは null（絵では決められない）
  Z.picCompare = (ga, gb, med) => {
    if (!ga || !gb || ga.W !== gb.W || ga.H !== gb.H) return null;
    const n = ga.W * ga.H; let u = 0, same = 0, ca = 0, cb = 0, free = 0;
    const dif = (A, i, B, j) => Math.max(Math.abs(A[i] - B[j]), Math.abs(A[i + 1] - B[j + 1]), Math.abs(A[i + 2] - B[j + 2]));
    for (let k = 0; k < n; k++) {
      if (ga.txt[k] || gb.txt[k]) continue;
      free++;
      const i = k * 3, ia = dif(ga.rgb, i, med, i) > 0.12, ib = dif(gb.rgb, i, med, i) > 0.12;
      ca += ia; cb += ib;
      if (!ia && !ib) continue;
      u++; if (dif(ga.rgb, i, gb.rgb, i) <= 0.12) same++;
    }
    return { u: u / n, fa: ca / n, fb: cb / n, same: u ? same / u : 1, free: free / n };
  };
  // 版5.36：2枚の絵の形（明るさの並び）がどれだけ同じか。色・明るさを変えた、白黒やセピアにした、左右・上下に返した、
  //   逆さにした、まん中を大きくした写真でも、同じ写真なら形は合う。文字のマスと、どのページにもある背景は見ない。
  //   絵のある範囲（両方を合わせた四角）の中で、相手の絵を返したり大きくしたりして、明るさの相関のいちばん高い値を返す。絵が小さいときは null
  // 版5.37：形が合い（0.8以上）、色の対応が場所ごとにそろっている（合わないマスが3%未満）ときだけ、加工した同じ写真とみる
  Z.picSameShape = (ps, rb) => ps != null && ps >= 0.8 && rb != null && rb < 0.03;
  Z.picShape = (ga, gb, med, withResid) => {
    if (!ga || !gb || !med || ga.W !== gb.W || ga.H !== gb.H) return null;
    const W = ga.W, H = ga.H, n = W * H;
    // 絵のマス：文字のマスでなく、そのページの地の色（いちばん多い色）と違うマス。ただし、2枚とも、どのページにもある背景・ロゴ
    //   （全部のページの真ん中の色）と同じマスは見ない
    const dif = (A, i, B, j) => Math.max(Math.abs(A[i] - B[j]), Math.abs(A[i + 1] - B[j + 1]), Math.abs(A[i + 2] - B[j + 2]));
    const bgOf = (g) => {
      const cnt = new Map(); for (let k = 0; k < n; k++) { const q = ((g.rgb[k * 3] * 8) | 0) * 81 + ((g.rgb[k * 3 + 1] * 8) | 0) * 9 + ((g.rgb[k * 3 + 2] * 8) | 0); cnt.set(q, (cnt.get(q) || 0) + 1); }
      let best = -1, bk = 0; for (const [q, c] of cnt) if (c > best) { best = c; bk = q; }
      return [((bk / 81) | 0) / 8 + 1 / 16, (((bk / 9) | 0) % 9) / 8 + 1 / 16, (bk % 9) / 8 + 1 / 16];
    };
    const ba = bgOf(ga), bb = bgOf(gb);
    const tmpl = (k) => dif(ga.rgb, k * 3, med, k * 3) <= 0.12 && dif(gb.rgb, k * 3, med, k * 3) <= 0.12;
    const mk = (g, bg) => { const m = new Uint8Array(n); let c = 0; for (let k = 0; k < n; k++) if (!g.txt[k] && dif(g.rgb, k * 3, bg, 0) > 0.12 && !tmpl(k)) { m[k] = 1; c++; } return { m, c }; };
    const pa = mk(ga, ba), pb = mk(gb, bb);
    if (pa.c < 0.05 * n || pb.c < 0.05 * n) return null;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let k = 0; k < n; k++) if (pa.m[k] || pb.m[k]) { const x = k % W, y = (k / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const lum = (g) => { const L = new Float32Array(n); for (let k = 0; k < n; k++) L[k] = g.rgb[k * 3] * 0.3 + g.rgb[k * 3 + 1] * 0.59 + g.rgb[k * 3 + 2] * 0.11; return L; };
    const LA = lum(ga), LB = lum(gb);
    const corr = (map) => {
      let m = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const kb = y * W + x; if (!pb.m[kb]) continue;
        const q = map(x, y), xa = Math.round(q[0]), ya = Math.round(q[1]); if (xa < 0 || xa >= W || ya < 0 || ya >= H) continue;
        const ka = ya * W + xa; if (!pa.m[ka]) continue;
        const a = LA[ka], b = LB[kb]; m++; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
      }
      if (m < 30 || m < 0.7 * Math.max(pa.c, pb.c)) return -1;
      const va = saa - sa * sa / m, vb = sbb - sb * sb / m; if (va <= 1e-6 || vb <= 1e-6) return -1;
      return (sab - sa * sb / m) / Math.sqrt(va * vb);
    };
    const maps = [(x, y) => [x, y], (x, y) => [x0 + x1 - x, y], (x, y) => [x, y0 + y1 - y], (x, y) => [x0 + x1 - x, y0 + y1 - y]];
    for (const s of [1.2, 1.4, 1.7]) maps.push((x, y) => [cx + (x - cx) / s, cy + (y - cy) / s]);
    const cl = maps.map(corr), ps = Math.max(...cl);
    if (!withResid) return ps;
    if (!(ps >= 0.8)) return { ps, rb: null };   // 形が合わなければ同じ写真ではないので、色は見なくてよい
    // 版5.37：色の対応が場所ごとにそろっているか。同じ写真に色・明るさ・白黒・セピアなどの加工をしただけなら、相手の色は
    //   自分の色の1次式（3色の重みと足す数）でどの場所もほぼ表せる。似た構図の別の写真は、形が合っても所々で色の対応がずれる。
    //   2倍細かいマス目で、その1次式から色が0.12より離れるマス（1マスのずれは許す。白とび・黒つぶれのマスは見ない）の割合を返す
    const fa = ga.fine, fb = gb.fine; if (!fa || !fb || fa.W !== fb.W || fa.H !== fb.H) return { ps, rb: null };
    const FW = fa.W, FH = fa.H, sx = W / FW, sy = H / FH;
    const inA = (x, y) => { const k = Math.min(H - 1, (y * sy) | 0) * W + Math.min(W - 1, (x * sx) | 0); return pa.m[k] && !fa.txt[y * FW + x]; };
    const inB = (x, y) => { const k = Math.min(H - 1, (y * sy) | 0) * W + Math.min(W - 1, (x * sx) | 0); return pb.m[k] && !fb.txt[y * FW + x]; };
    const X0 = Math.floor(x0 / sx), X1 = Math.ceil((x1 + 1) / sx) - 1, Y0 = Math.floor(y0 / sy), Y1 = Math.ceil((y1 + 1) / sy) - 1, CX = (X0 + X1) / 2, CY = (Y0 + Y1) / 2;
    const maps2 = [(x, y) => [x, y], (x, y) => [X0 + X1 - x, y], (x, y) => [x, Y0 + Y1 - y], (x, y) => [X0 + X1 - x, Y0 + Y1 - y]];
    for (const s3 of [1.2, 1.4, 1.7]) maps2.push((x, y) => [CX + (x - CX) / s3, CY + (y - CY) / s3]);
    const map = maps2[cl.indexOf(ps)];   // 形がいちばん合った向き・大きさで見る
    const solve4 = (A, bv) => { const M = A.map((r, i) => [...r, bv[i]]); for (let c = 0; c < 4; c++) { let p2 = c; for (let r = c + 1; r < 4; r++) if (Math.abs(M[r][c]) > Math.abs(M[p2][c])) p2 = r; [M[c], M[p2]] = [M[p2], M[c]]; if (Math.abs(M[c][c]) < 1e-9) return null; for (let r = 0; r < 4; r++) if (r !== c) { const f2 = M[r][c] / M[c][c]; for (let k = c; k <= 4; k++) M[r][k] -= f2 * M[c][k]; } } return M.map((r, i) => r[4] / r[i]); };
    const col = (g, k) => [g.rgb[k * 3], g.rgb[k * 3 + 1], g.rgb[k * 3 + 2]];
    const pts = [];
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      if (!inB(x, y)) continue; const q = map(x, y), xa = Math.round(q[0]), ya = Math.round(q[1]); if (xa < 0 || xa >= FW || ya < 0 || ya >= FH || !inA(xa, ya)) continue;
      pts.push([ya * FW + xa, y * FW + x, xa, ya]);
    }
    if (pts.length < 60) return { ps, rb: null };
    const resid = (X) => {   // X の側の色から、相手の色を1次式で
      const XtX = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], XtY = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
      for (const [ka, kb] of pts) { const xs = [...col(X === 'a' ? fa : fb, X === 'a' ? ka : kb), 1], ys = col(X === 'a' ? fb : fa, X === 'a' ? kb : ka); for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) XtX[i][j] += xs[i] * xs[j]; for (let c = 0; c < 3; c++) XtY[c][i] += xs[i] * ys[c]; } }
      for (let i = 0; i < 3; i++) XtX[i][i] += 1e-4;
      const W3 = [0, 1, 2].map((c) => solve4(XtX, XtY[c])); if (W3.some((w) => !w)) return 1;
      let bad = 0, cnt = 0;
      for (const [ka, kb, xa, ya] of pts) {
        const ca0 = col(fa, ka), cb0 = col(fb, kb);
        if (Math.max(...ca0, ...cb0) > 0.97 || Math.min(...ca0) < 0.03 && Math.min(...cb0) < 0.03) continue;   // 白とび・黒つぶれは見ない
        cnt++; let e = 9;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {   // 古い側で1マスのずれは許す
          const xx = xa + dx, yy = ya + dy; if (xx < 0 || yy < 0 || xx >= FW || yy >= FH) continue;
          const ck = col(fa, yy * FW + xx), xs = X === 'a' ? [...ck, 1] : [...cb0, 1], ys = X === 'a' ? cb0 : ck;
          let ee = 0; for (let c = 0; c < 3; c++) { const w = W3[c]; ee = Math.max(ee, Math.abs(ys[c] - (w[0] * xs[0] + w[1] * xs[1] + w[2] * xs[2] + w[3]))); } if (ee < e) e = ee;
        }
        if (e > 0.12) bad++;
      }
      return cnt ? bad / cnt : 1;
    };
    return { ps, rb: Math.min(resid('a'), resid('b')) };
  };
  Z.picMedian = (grids) => {
    const g0 = grids.find(Boolean); if (!g0) return null;
    const L = g0.W * g0.H * 3, med = new Float32Array(L).fill(1), gs = grids.filter((g) => g && g.W === g0.W && g.H === g0.H);
    if (gs.length < 3) return med;
    const v = new Float32Array(gs.length);
    for (let i = 0; i < L; i++) { let m = 0; for (const g of gs) if (!g.txt[(i / 3) | 0]) v[m++] = g.rgb[i]; if (m >= 3) { const s = Array.from(v.subarray(0, m)).sort((p, q) => p - q); med[i] = s[m >> 1]; } }
    return med;
  };
  Z.vecSim = (a, b) => {
    if (!a || !b) return 0;
    let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    const md = s / a.length;                // 0（同じ）〜 1
    return Math.max(0, 1 - md * 6);        // 少しの違いで大きく下がるように
  };
  // 2つの canvas（同じ大きさに描いたもの）の違う所を、まとまり（箱）にして返す。座標は 0〜1
  Z.visualDiff = (ca, cb) => {
    const W = ca.width, H = ca.height;
    let db = cb;
    if (cb.width !== W || cb.height !== H) { db = document.createElement('canvas'); db.width = W; db.height = H; const x = db.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(cb, 0, 0, W, H); }
    const A = ca.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const B = db.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const C = 8, gw = Math.ceil(W / C), gh = Math.ceil(H / C), grid = new Uint16Array(gw * gh);
    let changed = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
      if (d > 48) { grid[((y / C) | 0) * gw + ((x / C) | 0)]++; changed++; }
    }
    // 3画素より多く変わったマスをつなげて箱にする（隣り合う・1マス空きまでは同じ箱）
    const on = (gx, gy) => gx >= 0 && gy >= 0 && gx < gw && gy < gh && grid[gy * gw + gx] > 3;
    const seen = new Uint8Array(gw * gh), boxes = [];
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      if (!on(gx, gy) || seen[gy * gw + gx]) continue;
      let x0 = gx, x1 = gx, y0 = gy, y1 = gy, n = 0; const st = [[gx, gy]]; seen[gy * gw + gx] = 1;
      while (st.length) {
        const [x, y] = st.pop(); n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx, ny = y + dy; if (on(nx, ny) && !seen[ny * gw + nx]) { seen[ny * gw + nx] = 1; st.push([nx, ny]); }
        }
      }
      if (n < 2 && grid[gy * gw + gx] < 12) continue;   // 1マスだけの小さな違いは無視
      boxes.push({ x: x0 * C / W, y: y0 * C / H, w: (x1 - x0 + 1) * C / W, h: (y1 - y0 + 1) * C / H });
    }
    return { boxes, ratio: changed / (W * H) };
  };
  // 重ねた画像：両方にある所はうすい灰色、旧版だけ＝赤、新版だけ＝青
  Z.overlayCanvas = (ca, cb) => {
    const W = ca.width, H = ca.height;
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const db = document.createElement('canvas'); db.width = W; db.height = H; const dx = db.getContext('2d'); dx.fillStyle = '#fff'; dx.fillRect(0, 0, W, H); dx.drawImage(cb, 0, 0, W, H);
    const A = ca.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const B = dx.getImageData(0, 0, W, H).data;
    const o = out.getContext('2d'), img = o.createImageData(W, H), D = img.data;
    for (let i = 0; i < A.length; i += 4) {
      const la = A[i] * 0.3 + A[i + 1] * 0.59 + A[i + 2] * 0.11, lb = B[i] * 0.3 + B[i + 1] * 0.59 + B[i + 2] * 0.11;
      const diff = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
      if (diff <= 48) { const g = 255 - (255 - Math.min(la, lb)) * 0.35; D[i] = D[i + 1] = D[i + 2] = g; }
      else if (la < lb) { const k = (255 - la) / 255; D[i] = 230; D[i + 1] = 255 - 255 * k; D[i + 2] = 255 - 255 * k; }   // 旧版だけ濃い
      else { const k = (255 - lb) / 255; D[i] = 255 - 255 * k; D[i + 1] = 255 - 165 * k; D[i + 2] = 230; }            // 新版だけ濃い
      D[i + 3] = 255;
    }
    o.putImageData(img, 0, 0);
    return out;
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

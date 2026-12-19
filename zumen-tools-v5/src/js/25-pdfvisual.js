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

  // ---------- DXF（CAD の図面データ）を読む（版5.5） ----------
  // DXF を読み、モデル空間の図形を「図面のPDF」に描き直して、今までの図面の比較にそのまま流す。
  // 旧版・新版がどちらも DXF のときは、2つを合わせた範囲と同じ縮尺で描くので、同じ図形は同じ位置に来る。
  // 文字は PDF の文字として書く（日本語は Adobe-Japan1 の文字の対応表を使い、フォントは埋め込まない）
  const DXF = (() => {
    const isDwg = (b) => b.length > 6 && b[0] === 0x41 && b[1] === 0x43 && b[2] === 0x31 && b[3] >= 0x30 && b[3] <= 0x39;   // "AC1018" など
    const head = (b, n) => { let s = ''; for (let i = 0; i < Math.min(n, b.length); i++) s += String.fromCharCode(b[i]); return s; };
    function sniff(bytes, name) {
      const ext = ((name || '').match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
      if (isDwg(bytes) || ext === 'dwg') return 'dwg';
      if (ext === 'dxf') return 'dxf';
      const h = head(bytes, 4096);
      if (/^%PDF/.test(h.trimStart())) return 'pdf';
      if (/^\s*0\s*\r?\n\s*SECTION/.test(h) || /^AutoCAD Binary DXF/.test(h)) return 'dxf';
      return 'pdf';
    }
    // 文字コード：AutoCAD 2007 以降（AC1021〜）は UTF-8。それより前は $DWGCODEPAGE（日本語は ANSI_932＝Shift_JIS）
    const CP = { ANSI_932: 'shift_jis', ANSI_936: 'gbk', ANSI_949: 'euc-kr', ANSI_950: 'big5', ANSI_1252: 'windows-1252', ANSI_1250: 'windows-1250', ANSI_1251: 'windows-1251' };
    function decode(bytes) {
      const h = head(bytes, 65536);
      if (/^AutoCAD Binary DXF/.test(h)) throw new Error('binary');
      const ver = (h.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*(AC\d{4})/) || [])[1] || '';
      const cpn = ((h.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*([A-Za-z0-9_]+)/) || [])[1] || '').toUpperCase();
      let enc = ver >= 'AC1021' ? 'utf-8' : (CP[cpn] || '');
      let text = null;
      if (!enc) { try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); enc = 'utf-8'; } catch (e) { enc = 'shift_jis'; } }
      if (text === null) { try { text = new TextDecoder(enc).decode(bytes); } catch (e) { text = new TextDecoder('utf-8').decode(bytes); enc = 'utf-8'; } }
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
      text = text.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, x) => String.fromCharCode(parseInt(x, 16)));
      return { text, ver, enc };
    }
    // 組（グループコード, 値）の並びに分ける
    function pairs(text) {
      const L = text.split(/\r\n|\n|\r/), out = [];
      for (let i = 0; i + 1 < L.length; i += 2) {
        const c = parseInt(L[i].trim(), 10); if (!Number.isFinite(c)) { i--; continue; }
        out.push([c, L[i + 1]]);
      }
      return out;
    }
    const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
    // 図形 1 つ＝コード 0 から次のコード 0 まで
    function entities(P, i, endTag) {
      const list = [];
      while (i < P.length) {
        const [c, v] = P[i]; if (c !== 0) { i++; continue; }
        const type = v.trim(); if (type === endTag || type === 'ENDSEC') return { list, i };
        const g = []; i++;
        while (i < P.length && P[i][0] !== 0) g.push(P[i++]);
        list.push({ type, g });
      }
      return { list, i };
    }
    const get = (e, c, d) => { for (const [k, v] of e.g) if (k === c) return v; return d; };
    const getN = (e, c, d) => { const v = get(e, c); return v === undefined ? d : num(v); };
    // POLYLINE＋VERTEX＋SEQEND、INSERT＋ATTRIB＋SEQEND を1つにまとめる
    function group(list) {
      const out = [];
      for (let k = 0; k < list.length; k++) {
        const e = list[k];
        if (e.type === 'POLYLINE' || (e.type === 'INSERT' && get(e, 66) && num(get(e, 66)) === 1)) {
          e.sub = [];
          while (k + 1 < list.length && list[k + 1].type !== 'SEQEND' && (list[k + 1].type === 'VERTEX' || list[k + 1].type === 'ATTRIB')) e.sub.push(list[++k]);
          if (k + 1 < list.length && list[k + 1].type === 'SEQEND') k++;
        }
        out.push(e);
      }
      return out;
    }
    function parse(bytes, opt) {
      const { text, ver, enc } = decode(bytes);
      const P = pairs(text);
      // DWG から変換した DXF（LibreDWG）は、日本語などを &#12354; の形で書くことがあるので文字に戻す
      if (opt && opt.ent) for (const p of P) if (typeof p[1] === 'string' && p[1].includes('&#')) p[1] = p[1].replace(/&#(\d{2,7});/g, (m, d) => { const c = +d; return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m; });
      const H = {}, layers = new Map(), ltypes = new Map(), styles = new Map(), blocks = new Map(), layouts = [];
      let ents = [], nSec = 0;
      for (let i = 0; i < P.length; i++) {
        if (P[i][0] !== 0 || P[i][1].trim() !== 'SECTION' || !P[i + 1] || P[i + 1][0] !== 2) continue;
        const name = P[i + 1][1].trim(); i += 2; nSec++;
        if (name === 'HEADER') {
          let cur = null;
          for (; i < P.length && !(P[i][0] === 0 && P[i][1].trim() === 'ENDSEC'); i++) {
            if (P[i][0] === 9) { cur = P[i][1].trim(); H[cur] = []; } else if (cur) H[cur].push(P[i]);
          }
        } else if (name === 'TABLES') {
          const r = entities(P, i, 'ENDSEC'); i = r.i;
          for (const e of r.list) {
            const nm = (get(e, 2, '') || '').trim();
            if (e.type === 'LAYER') layers.set(nm.toUpperCase(), { h: (get(e, 5, '') || '').trim().toUpperCase(), name: nm, color: getN(e, 62, 7), flags: getN(e, 70, 0), lt: (get(e, 6, 'CONTINUOUS') || '').trim(), lw: getN(e, 370, -3), tc: get(e, 420) });
            else if (e.type === 'LTYPE') ltypes.set(nm.toUpperCase(), e.g.filter(([c]) => c === 49).map(([, v]) => num(v)));
            else if (e.type === 'STYLE') styles.set(nm.toUpperCase(), { wf: getN(e, 41, 1) || 1, h: getN(e, 40, 0) });
          }
        } else if (name === 'BLOCKS') {
          const r = entities(P, i, 'ENDSEC'); i = r.i;
          let cur = null;
          for (const e of r.list) {
            if (e.type === 'BLOCK') { cur = { name: (get(e, 2, '') || '').trim(), owner: (get(e, 330, '') || '').trim().toUpperCase(), bx: getN(e, 10, 0), by: getN(e, 20, 0), ents: [] }; blocks.set(cur.name.toUpperCase(), cur); }
            else if (e.type === 'ENDBLK') cur = null;
            else if (cur) cur.ents.push(e);
          }
          for (const b of blocks.values()) b.ents = group(b.ents);
        } else if (name === 'ENTITIES') {
          const r = entities(P, i, 'ENDSEC'); i = r.i; ents = group(r.list);
        } else if (name === 'OBJECTS') {   // レイアウト（版5.7）：名前・タブの順番・中身を持つブロックの表の番号
          const r = entities(P, i, 'ENDSEC'); i = r.i;
          for (const e of r.list) {
            if (e.type !== 'LAYOUT') continue;
            const k = e.g.findIndex(([c, v]) => c === 100 && v.trim() === 'AcDbLayout'); if (k < 0) continue;
            const L = { name: '', tab: 0, brec: '' };
            for (const [c, v] of e.g.slice(k + 1)) { if (c === 1 && !L.name) L.name = v.trim(); else if (c === 71) L.tab = num(v); else if (c === 330 && !L.brec) L.brec = v.trim().toUpperCase(); }
            layouts.push(L);
          }
        }
      }
      if (!nSec) throw new Error('notdxf');
      const hv = (k, c, d) => { const a = H[k]; if (!a) return d; for (const [cc, v] of a) if (cc === c) return v; return d; };
      return { ver, enc, H, hv, layers, ltypes, styles, blocks, ents, layouts, fromDwg: !!(opt && opt.ent) };
    }
    // ---- 色 ----
    function aci(i) {
      const T = { 1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255], 5: [0, 0, 255], 6: [255, 0, 255], 7: [0, 0, 0], 8: [128, 128, 128], 9: [192, 192, 192] };
      if (T[i]) return T[i];
      if (i >= 250 && i <= 255) { const g = [51, 91, 132, 173, 214, 255][i - 250]; return [g, g, g]; }
      if (i >= 10 && i <= 249) {
        const hue = Math.floor((i - 10) / 10) * 15, k = i % 10, val = [1, 1, 0.8, 0.8, 0.6, 0.6, 0.5, 0.5, 0.3, 0.3][k], sat = k % 2 ? 0.5 : 1;
        const C = val * sat, X = C * (1 - Math.abs((hue / 60) % 2 - 1)), m = val - C;
        const [r, g, b] = hue < 60 ? [C, X, 0] : hue < 120 ? [X, C, 0] : hue < 180 ? [0, C, X] : hue < 240 ? [0, X, C] : hue < 300 ? [X, 0, C] : [C, 0, X];
        return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
      }
      return [0, 0, 0];
    }
    // 白い紙に見えるように：白・ごく薄い色は黒に、黄色は濃い黄色にする（CAD の黒い画面の白・黄色を紙に出したとき）
    const paper = (c) => {
      const [r, g, b] = c, mn = Math.min(r, g, b), mx = Math.max(r, g, b);
      if (mn > 235) return [0, 0, 0];
      if (mx > 200 && r > 200 && g > 200 && b < 120) return [190, 160, 0];
      if (mn > 200) return [Math.round(r * 0.7), Math.round(g * 0.7), Math.round(b * 0.7)];
      return c;
    };
    const tcol = (v) => { const n = parseInt(v, 10); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    // ---- 行列（x' = a x + c y + e, y' = b x + d y + f） ----
    const mm = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
    const ap = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
    // 円弧を点の並びに（角度はラジアン、左回り）。曲がり具合 0.01mm 以下になるよう分ける
    function arcPts(cx, cy, r, a0, a1, scl) {
      let sweep = a1 - a0; while (sweep <= 0) sweep += 2 * Math.PI;
      const R = Math.max(r * scl, 1e-6), step = 2 * Math.acos(Math.max(-1, 1 - 0.01 / R));
      const n = Math.max(2, Math.min(720, Math.ceil(sweep / (step || 0.1))));
      const out = []; for (let j = 0; j <= n; j++) { const a = a0 + sweep * j / n; out.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
      return out;
    }
    function bulgePts(x0, y0, x1, y1, b, scl) {
      if (!b) return [x1, y1];
      const th = 4 * Math.atan(b), d = Math.hypot(x1 - x0, y1 - y0); if (!d) return [x1, y1];
      const r = d / (2 * Math.sin(Math.abs(th) / 2)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const h = Math.sqrt(Math.max(0, r * r - d * d / 4)) * (Math.abs(th) > Math.PI ? -1 : 1);
      const ux = -(y1 - y0) / d, uy = (x1 - x0) / d, sg = b > 0 ? 1 : -1;
      const cx = mx + ux * h * sg, cy = my + uy * h * sg;
      let a0 = Math.atan2(y0 - cy, x0 - cx), a1 = Math.atan2(y1 - cy, x1 - cx);
      if (b > 0) { const p = arcPts(cx, cy, r, a0, a1, scl); p.splice(0, 2); return p; }
      const p = arcPts(cx, cy, r, a1, a0, scl); const q = []; for (let j = p.length - 2; j >= 0; j -= 2) q.push(p[j], p[j + 1]); q.splice(0, 2); return q;
    }
    // B スプライン（制御点・ノット）を点の並びに
    function splinePts(e) {
      const deg = getN(e, 71, 3), knots = [], cp = [], fit = []; let cx = null;
      for (const [c, v] of e.g) {
        if (c === 40) knots.push(num(v));
        else if (c === 10) cx = num(v); else if (c === 20 && cx !== null) { cp.push([cx, num(v)]); cx = null; }
        else if (c === 11) cx = 'f' + v; else if (c === 21 && typeof cx === 'string') { fit.push([num(cx.slice(1)), num(v)]); cx = null; }
      }
      if (cp.length >= deg + 1 && knots.length === cp.length + deg + 1) {
        const out = [], n = Math.min(2000, cp.length * 24), t0 = knots[deg], t1 = knots[cp.length];
        for (let j = 0; j <= n; j++) {
          const t = Math.min(t1 - 1e-12, t0 + (t1 - t0) * j / n);
          let k = deg; while (k < cp.length - 1 && t >= knots[k + 1]) k++;
          const d = []; for (let q = 0; q <= deg; q++) d.push(cp[k - deg + q].slice());
          for (let r = 1; r <= deg; r++) for (let q = deg; q >= r; q--) {
            const i = k - deg + q, den = knots[i + deg + 1 - r] - knots[i], al = den ? (t - knots[i]) / den : 0;
            d[q][0] = (1 - al) * d[q - 1][0] + al * d[q][0]; d[q][1] = (1 - al) * d[q - 1][1] + al * d[q][1];
          }
          out.push(d[deg][0], d[deg][1]);
        }
        return out;
      }
      if (fit.length >= 3) {   // 通る点だけのスプライン：点を滑らかに結ぶ（Catmull-Rom）
        const out = [fit[0][0], fit[0][1]], P = (k) => fit[Math.max(0, Math.min(fit.length - 1, k))];
        for (let k = 0; k + 1 < fit.length; k++) {
          const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2), n = 24;
          for (let j = 1; j <= n; j++) {
            const t = j / n, t2 = t * t, t3 = t2 * t;
            out.push(...[0, 1].map((d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)));
          }
        }
        return out;
      }
      return (fit.length ? fit : cp).flat();
    }
    // MTEXT の書式を外して行に分ける
    function mtextLines(s) {
      s = s.replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\\\/g, '\u0001')
        .replace(/\\S([^;]*?)[#^/]([^;]*);/g, '$1/$2').replace(/\\[ACcFfHhQqTtWwp][^;\\]*;/g, '').replace(/\\[LlOoKkNX]/g, '').replace(/[{}]/g, '').replace(/\u0001/g, '\\');
      return s.split('\n');
    }
    const cleanText = (s) => s.replace(/%%[cC]/g, 'Φ').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%').replace(/%%[uUoO]/g, '');
    const half = (ch) => { const c = ch.codePointAt(0); return c < 0x100 || (c >= 0xFF61 && c <= 0xFF9F); };
    const textW = (s, h, wf) => { let w = 0; for (const ch of s) w += half(ch) ? 0.5 : 1; return w * h * wf; };

    // ビューポートの値（R2000 以降は図形のコード、R12 は拡張データ ACAD / MVIEW）
    function vpOf(v, r12, fromDwg) {
      const id = getN(v, 69, 0), st = getN(v, 68, 1); if (id === 1) return null;   // 1 は紙全体のビューポート
      // DWG から変換した DXF は 68（表示の順番）を 0 と書くことがあるので、表示・非表示は 90 の「切ってある」印（131072）で見る
      if (fromDwg ? (getN(v, 90, 0) & 131072) : st === 0) return null;
      const w = getN(v, 40, 0), h = getN(v, 41, 0), cx = getN(v, 10, 0), cy = getN(v, 20, 0);
      if (!(w > 0 && h > 0)) return null;
      const i0 = v.g.findIndex(([c, x]) => c === 1000 && String(x).trim().toUpperCase() === 'MVIEW');
      if (i0 >= 0) {   // R12
        const xd = v.g.slice(i0 + 1), P3 = [], F = [], I = [], fr = new Set();
        for (let j = 0; j < xd.length; j++) {
          const [c, x] = xd[j];
          if (c === 1001) break;
          if (c === 1010) P3.push([num(x), xd[j + 1] && xd[j + 1][0] === 1020 ? num(xd[j + 1][1]) : 0, xd[j + 2] && xd[j + 2][0] === 1030 ? num(xd[j + 2][1]) : 0]);
          else if (c === 1040) F.push(num(x)); else if (c === 1070) I.push(num(x)); else if (c === 1003) fr.add(String(x).trim().toUpperCase());
        }
        if (P3.length < 2 || F.length < 4) return null;
        const dir = P3[1];
        return { w, h, cx, cy, target: P3[0], dir, twist: F[0], vh: F[1], vcx: F[2], vcy: F[3], persp: (I[1] | 0) & 1, frozen: fr, clipH: null, tw3d: !isTop(dir) };
      }
      if (r12) return null;
      const vh = getN(v, 45, 0); if (!(vh > 0)) return null;
      const byL = v._byLayer, frozen = new Set(v.g.filter(([c]) => c === 341).map(([, x]) => byL && byL.get(x.trim().toUpperCase())).filter(Boolean));
      const dir = [getN(v, 16, 0), getN(v, 26, 0), getN(v, 36, 1)], c340 = (get(v, 340, '') || '').trim().toUpperCase();
      return { noId: get(v, 69) === undefined, w, h, cx, cy, vh, vcx: getN(v, 12, 0), vcy: getN(v, 22, 0), target: [getN(v, 17, 0), getN(v, 27, 0), getN(v, 37, 0)], dir, twist: getN(v, 51, 0),
        persp: getN(v, 90, 0) & 1, frozen, clipH: c340 && c340 !== '0' ? c340 : null, tw3d: !isTop(dir) };
    }
    const isTop = (d) => { const n = Math.hypot(d[0], d[1], d[2]) || 1; return Math.abs(d[0] / n) < 1e-9 && Math.abs(d[1] / n) < 1e-9 && d[2] > 0; };
    // 見る向き（DCS）の横と縦の向き：任意軸のきまり（AutoCAD の OCS と同じ求め方）
    function dcsAxes(d) {
      const n0 = Math.hypot(d[0], d[1], d[2]) || 1, N = [d[0] / n0, d[1] / n0, d[2] / n0];
      const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const nz = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
      const Ax = nz(Math.abs(N[0]) < 1 / 64 && Math.abs(N[1]) < 1 / 64 ? cr([0, 1, 0], N) : cr([0, 0, 1], N));
      return [Ax, nz(cr(N, Ax))];
    }
    function inPoly(P, x, y) {
      let inside = false;
      for (let i = 0, j = P.length - 2; i + 1 < P.length; j = i, i += 2) {
        const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
    // 折れ線を多角形の中の部分だけに切る（交わる点で分け、真ん中が中にある部分を残す）
    function clipLine(pts, P) {
      const res = []; let cur = null;
      const flush = () => { if (cur && cur.length >= 4) res.push(cur); cur = null; };
      if (pts.length === 2) return inPoly(P, pts[0], pts[1]) ? [pts] : [];
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const x1 = pts[i], y1 = pts[i + 1], x2 = pts[i + 2], y2 = pts[i + 3], dx = x2 - x1, dy = y2 - y1, ts = [0, 1];
        for (let j = 0; j + 3 < P.length; j += 2) {
          const ex = P[j + 2] - P[j], ey = P[j + 3] - P[j + 1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue;
          const t = ((P[j] - x1) * ey - (P[j + 1] - y1) * ex) / den, u = ((P[j] - x1) * dy - (P[j + 1] - y1) * dx) / den;
          if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
        }
        ts.sort((a, b) => a - b);
        for (let q = 0; q + 1 < ts.length; q++) {
          const a = ts[q], b = ts[q + 1]; if (b - a < 1e-9) continue;
          const mx = x1 + dx * (a + b) / 2, my = y1 + dy * (a + b) / 2;
          if (inPoly(P, mx, my)) {
            const ax = x1 + dx * a, ay = y1 + dy * a, bx = x1 + dx * b, by = y1 + dy * b;
            if (cur && Math.abs(cur[cur.length - 2] - ax) < 1e-9 && Math.abs(cur[cur.length - 1] - ay) < 1e-9) cur.push(bx, by);
            else { flush(); cur = [ax, ay, bx, by]; }
          } else flush();
        }
      }
      flush();
      return res;
    }
    // ---- 図形を描くもの（図面の mm）に展開する ----
    // out：{ L: 線 [{pts, col, lw, dash, layer}], F: 塗り [{paths, col, layer}], T: 文字 [{x, y, h, rot, wf, s, col, layer}] }
    function build(D) {
      const unit = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 0: 1 }[D.hv('$INSUNITS', 70, 0) | 0] || 1;
      let ins = unit;   // 図面の単位 → mm（ペーパー空間とビューポートの中は 1：紙の mm）
      const LTS = num(D.hv('$LTSCALE', 40, 1)) || 1;
      const skipped = new Map(), mk = () => ({ L: [], F: [], T: [], layersUsed: new Set(), vps: [] });
      let out = mk();
      const skip = (t) => skipped.set(t, (skipped.get(t) || 0) + 1), noted = new Map(), note = (t) => noted.set(t, (noted.get(t) || 0) + 1);
      const layerOf = (nm) => D.layers.get((nm || '0').toUpperCase());
      function walk(list, M, inh, depth, opt) {
        if (depth > 16) return;
        for (const e of list) {
          const anyVis = opt && opt.any;   // ビューポートの切り抜きの形を取り出すとき（見えない層でも使う）
          if (!anyVis && getN(e, 60, 0) === 1) continue;                 // 見えない図形
          if (depth === 0 && !(opt && opt.paper) && getN(e, 67, 0) === 1) continue;  // ペーパー空間（モデル空間を描くとき）
          let lay = (get(e, 8, '0') || '0').trim(); if (lay === '0' && inh) lay = inh.layer;
          if (opt && opt.frozen && opt.frozen.has(lay.toUpperCase())) continue;   // そのビューポートで凍結したレイヤ
          const L = layerOf(lay);
          if (!anyVis && L && (L.color < 0 || (L.flags & 1))) continue;  // 非表示・凍結のレイヤ
          // 色
          let col; const c62 = get(e, 62), c420 = get(e, 420);
          if (c420 !== undefined) col = tcol(c420);
          else if (c62 === undefined || num(c62) === 256) col = L ? (L.tc !== undefined ? tcol(L.tc) : aci(Math.abs(L.color))) : [0, 0, 0];
          else if (num(c62) === 0) col = inh ? inh.col : [0, 0, 0];
          else col = aci(Math.abs(num(c62)));
          col = paper(col);
          // 線の太さ（mm、紙の上の太さ）・線種
          let lw = getN(e, 370, -1); if (lw === -1) lw = L ? L.lw : -3; if (lw === -2) lw = inh ? inh.lw : 25; if (lw < 0) lw = 25;
          lw = lw / 100;
          let lt = (get(e, 6, 'BYLAYER') || 'BYLAYER').trim().toUpperCase();
          if (lt === 'BYLAYER') lt = L ? L.lt.toUpperCase() : 'CONTINUOUS'; else if (lt === 'BYBLOCK') lt = inh ? inh.lt : 'CONTINUOUS';
          const pat = D.ltypes.get(lt), elts = getN(e, 48, 1) * (inh ? inh.lts : 1);
          const dash = pat && pat.length >= 2 && pat.some((v) => v < 0) ? pat.map((v) => Math.abs(v) * LTS * elts * ins) : null;
          const P = { col, lw, dash, layer: lay, lt };
          const mir = getN(e, 230, 1) < 0;   // 押し出し方向が -Z（鏡に映した円弧など）
          const Mo = mir ? mm(M, [-1, 0, 0, 1, 0, 0]) : M;
          const sc = Math.sqrt(Math.abs(Mo[0] * Mo[3] - Mo[1] * Mo[2])) * ins;
          const line = (pts, closed) => {
            const q = []; for (let k = 0; k + 1 < pts.length; k += 2) { const p = ap(Mo, pts[k], pts[k + 1]); q.push(p[0] * ins, p[1] * ins); }
            if (closed && q.length >= 4) q.push(q[0], q[1]);
            if (q.length >= 2) { out.L.push({ pts: q, ...P }); out.layersUsed.add(lay); }
          };
          const fill = (paths) => {
            const ps = paths.map((pts) => { const q = []; for (let k = 0; k + 1 < pts.length; k += 2) { const p = ap(Mo, pts[k], pts[k + 1]); q.push(p[0] * ins, p[1] * ins); } return q; }).filter((q) => q.length >= 6);
            if (ps.length) { out.F.push({ paths: ps, ...P }); out.layersUsed.add(lay); }
          };
          const text = (s, x, y, h, rot, wf, ha, va, ax, ay) => {
            s = cleanText(s); if (!s.trim() || !(h > 0)) return;
            let px = x, py = y;
            if (ha || va) {   // 揃え方：揃える点（11,21）から左下を求める
              const w = textW(s, h, wf), dx = ha === 1 || ha === 4 ? -w / 2 : ha === 2 ? -w : 0;
              const dy = va === 1 ? 0 : va === 2 || ha === 4 ? -h / 2 : va === 3 ? -h : 0;
              const bx = ha === 3 || ha === 5 ? x : ax, by = ha === 3 || ha === 5 ? y : ay;
              px = bx + dx * Math.cos(rot) - dy * Math.sin(rot); py = by + dx * Math.sin(rot) + dy * Math.cos(rot);
              if (ha === 3 || ha === 5) { px = x; py = y; }
            }
            const p = ap(Mo, px, py), ux = ap(Mo, px + Math.cos(rot), py + Math.sin(rot)), uy = ap(Mo, px - Math.sin(rot), py + Math.cos(rot));
            const vx = [ux[0] - p[0], ux[1] - p[1]], vy = [uy[0] - p[0], uy[1] - p[1]], sy = Math.hypot(vy[0], vy[1]) || 1, sx = Math.hypot(vx[0], vx[1]) || 1;
            out.T.push({ x: p[0] * ins, y: p[1] * ins, h: h * sy * ins, rot: Math.atan2(vx[1], vx[0]), wf: wf * sx / sy, s, ...P });
            out.layersUsed.add(lay);
          };
          const T = e.type;
          if (T === 'LINE') line([getN(e, 10, 0), getN(e, 20, 0), getN(e, 11, 0), getN(e, 21, 0)]);
          else if (T === 'CIRCLE') { const cx = getN(e, 10, 0), cy = getN(e, 20, 0), r = getN(e, 40, 0); line(arcPts(cx, cy, r, 0, 2 * Math.PI, sc)); }
          else if (T === 'ARC') { const cx = getN(e, 10, 0), cy = getN(e, 20, 0), r = getN(e, 40, 0); line(arcPts(cx, cy, r, getN(e, 50, 0) * Math.PI / 180, getN(e, 51, 360) * Math.PI / 180, sc)); }
          else if (T === 'ELLIPSE') {
            const cx = getN(e, 10, 0), cy = getN(e, 20, 0), mx = getN(e, 11, 1), my = getN(e, 21, 0), ra = getN(e, 40, 1), t0 = getN(e, 41, 0);
            let t1 = getN(e, 42, 2 * Math.PI); if (t1 <= t0) t1 += 2 * Math.PI;
            const a = Math.hypot(mx, my), n = Math.max(16, Math.min(720, Math.ceil((t1 - t0) * a * sc / 0.5))), pts = [];
            for (let j = 0; j <= n; j++) { const t = t0 + (t1 - t0) * j / n, u = Math.cos(t), v = Math.sin(t) * ra; pts.push(cx + mx * u - my * v, cy + my * u + mx * v); }
            line(pts);
          } else if (T === 'LWPOLYLINE') {
            const closed = getN(e, 70, 0) & 1, V = []; let cx = null;
            for (const [c, v] of e.g) { if (c === 10) cx = num(v); else if (c === 20 && cx !== null) { V.push([cx, num(v), 0]); cx = null; } else if (c === 42 && V.length) V[V.length - 1][2] = num(v); }
            const cw = getN(e, 43, 0), pts = V.length ? [V[0][0], V[0][1]] : [];
            for (let k = 0; k + 1 < V.length + (closed ? 1 : 0); k++) { const a = V[k], b = V[(k + 1) % V.length]; pts.push(...bulgePts(a[0], a[1], b[0], b[1], a[2], sc)); }
            if (cw > 0 && !closed) { const s = { ...P }; P.lw = cw * sc; line(pts); Object.assign(P, s); } else line(pts);
          } else if (T === 'POLYLINE') {
            const fl = getN(e, 70, 0); if (fl & (16 | 64)) { skip('3D の面'); continue; }
            const V = (e.sub || []).filter((v) => v.type === 'VERTEX').map((v) => [getN(v, 10, 0), getN(v, 20, 0), getN(v, 42, 0)]);
            const closed = fl & 1, pts = V.length ? [V[0][0], V[0][1]] : [];
            for (let k = 0; k + 1 < V.length + (closed ? 1 : 0); k++) { const a = V[k], b = V[(k + 1) % V.length]; pts.push(...bulgePts(a[0], a[1], b[0], b[1], a[2], sc)); }
            line(pts);
          } else if (T === 'SPLINE') line(splinePts(e), getN(e, 70, 0) & 1);
          else if (T === 'SOLID' || T === 'TRACE') {
            const q = [[10, 20], [11, 21], [13, 23], [12, 22]].map(([a, b]) => [getN(e, a, 0), getN(e, b, 0)]);
            fill([q.flat()]);
          } else if (T === 'POINT') { const x = getN(e, 10, 0), y = getN(e, 20, 0); line([x, y, x, y]); }
          else if (T === 'LEADER') { const pts = []; let cx = null; for (const [c, v] of e.g) { if (c === 10) cx = num(v); else if (c === 20 && cx !== null) { pts.push(cx, num(v)); cx = null; } } line(pts); }
          else if (T === 'TEXT' || T === 'ATTRIB' || (T === 'ATTDEF' && depth === 0)) {
            const st = D.styles.get((get(e, 7, 'STANDARD') || '').trim().toUpperCase());
            const h = getN(e, 40, st && st.h ? st.h : 2.5), wf = getN(e, 41, st ? st.wf : 1) || 1;
            if (T === 'ATTRIB' && (getN(e, 70, 0) & 1)) continue;   // 見えない属性
            text(get(e, 1, ''), getN(e, 10, 0), getN(e, 20, 0), h, getN(e, 50, 0) * Math.PI / 180, wf, getN(e, 72, 0), getN(e, T === 'TEXT' ? 73 : 74, 0), getN(e, 11, 0), getN(e, 21, 0));
          } else if (T === 'MTEXT') {
            let s = ''; for (const [c, v] of e.g) if (c === 3) s += v; s += get(e, 1, '');
            const h = getN(e, 40, 2.5), at = getN(e, 71, 1), dx = getN(e, 11, NaN), dy = getN(e, 21, NaN);
            const rot = Number.isFinite(dx) ? Math.atan2(dy, dx) : getN(e, 50, 0) * Math.PI / 180;
            const lines = mtextLines(s), ls = h * 5 / 3 * (getN(e, 44, 1) || 1), n = lines.length;
            const col = (at - 1) % 3, row = Math.floor((at - 1) / 3);   // 0 上 1 中 2 下
            const x0 = getN(e, 10, 0), y0 = getN(e, 20, 0), tot = h + (n - 1) * ls;
            const top = row === 0 ? 0 : row === 1 ? tot / 2 : tot;
            lines.forEach((t, j) => {
              const w = textW(cleanText(t), h, 1), ox = col === 0 ? 0 : col === 1 ? -w / 2 : -w, oy = top - h - j * ls;
              text(t, x0 + ox * Math.cos(rot) - oy * Math.sin(rot), y0 + ox * Math.sin(rot) + oy * Math.cos(rot), h, rot, 1, 0, 0);
            });
          } else if (T === 'INSERT' || T === 'DIMENSION') {
            const B = D.blocks.get((get(e, 2, '') || '').trim().toUpperCase()); if (!B) { skip(T === 'DIMENSION' ? '寸法（形の無いもの）' : 'ブロック（定義の無いもの）'); continue; }
            const sub = { layer: lay, col, lw: lw * 100, lt, lts: elts };
            if (T === 'DIMENSION') { walk(B.ents, M, sub, depth + 1, opt); continue; }
            const sx = getN(e, 41, 1), sy = getN(e, 42, 1), rot = getN(e, 50, 0) * Math.PI / 180;
            const nc = Math.max(1, getN(e, 70, 1)), nr = Math.max(1, getN(e, 71, 1)), csp = getN(e, 44, 0), rsp = getN(e, 45, 0);
            for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
              const ox = getN(e, 10, 0) + (c * csp) * Math.cos(rot) - (r * rsp) * Math.sin(rot), oy = getN(e, 20, 0) + (c * csp) * Math.sin(rot) + (r * rsp) * Math.cos(rot);
              const Mi = mm(Mo, mm([Math.cos(rot), Math.sin(rot), -Math.sin(rot), Math.cos(rot), ox, oy], [sx, 0, 0, sy, -B.bx * sx, -B.by * sy]));
              walk(B.ents, Mi, sub, depth + 1, opt);
            }
            if (e.sub) walk(e.sub.filter((a) => a.type === 'ATTRIB'), Mo, sub, depth + 1, opt);
          } else if (T === 'HATCH') hatch(e, line, fill, P, sc);
          else if (['VIEWPORT', 'SEQEND', 'ATTDEF', 'VERTEX', 'XLINE', 'RAY'].includes(T)) { /* 描かない */ }
          else skip(T);
        }
      }
      // モデル空間
      const I = [1, 0, 0, 1, 0, 0], owner = (e) => (get(e, 330, '') || '').trim().toUpperCase();
      const LAY = D.layouts.filter((l) => l.name && l.name.toUpperCase() !== 'MODEL' && l.brec).sort((a, b) => a.tab - b.tab);
      const paperRecs = new Set(LAY.map((l) => l.brec));
      const modelEnts = D.ents.filter((e) => !paperRecs.has(owner(e)) && getN(e, 67, 0) !== 1);
      const model = out; ins = unit; walk(modelEnts, I, null, 0, null);
      // ペーパー空間（レイアウト）：レイアウトごとに、紙の上の図形（図枠・表題欄など）と、ビューポートから見たモデル空間を描く
      const byLayer = new Map([...D.layers.values()].map((L) => [L.h, L.name.toUpperCase()]));
      for (const e of D.ents) if (e.type === 'VIEWPORT') e._byLayer = byLayer;
      for (const b of D.blocks.values()) for (const e of b.ents) if (e.type === 'VIEWPORT') e._byLayer = byLayer;
      const lays = [];
      const paperOf = (L) => {
        const blk = [...D.blocks.values()].find((b) => b.owner === L.brec);
        let ents = D.ents.filter((e) => owner(e) === L.brec);
        if (!ents.length && blk) ents = blk.ents;
        return ents;
      };
      const plan = LAY.length ? LAY.map((L) => ({ name: L.name, tab: L.tab, ents: paperOf(L) }))
        : (D.ents.some((e) => getN(e, 67, 0) === 1) ? [{ name: 'ペーパー空間', tab: 1, ents: D.ents.filter((e) => getN(e, 67, 0) === 1), r12: true }] : []);
      for (const P of plan) {
        if (!P.ents.length) continue;
        out = mk(); ins = 1;
        walk(P.ents.filter((e) => e.type !== 'VIEWPORT'), I, null, 0, { paper: true });
        for (const v of P.ents.filter((e) => e.type === 'VIEWPORT')) {
          const V = vpOf(v, P.r12, D.fromDwg); if (!V) continue;
          // 番号（69）の無いビューポートが、紙の上の図形の範囲をほとんど覆うときは、紙全体のビューポートと見なして描かない
          if (V.noId && D.fromDwg) {
            const pe = extents(out);
            if (pe && V.w >= (pe[2] - pe[0]) * 0.95 && V.h >= (pe[3] - pe[1]) * 0.95) { note('番号の無いビューポート（紙全体のものと見なして描かない）'); continue; }
          }
          if (V.persp) { skip('透視（遠近法）のビューポート'); continue; }
          // 図面の座標 → 紙の座標：見る向き（DCS）に投影 → ねじれ角で回す → 縮尺 → ビューポートの中心へ
          const k = V.h / V.vh, [Ax, Ay] = dcsAxes(V.dir), t = V.target;
          const Dm = [Ax[0], Ay[0], Ax[1], Ay[1], -(t[0] * Ax[0] + t[1] * Ax[1] + t[2] * Ax[2]), -(t[0] * Ay[0] + t[1] * Ay[1] + t[2] * Ay[2])];
          const tw = V.twist * Math.PI / 180, R = [Math.cos(tw), Math.sin(tw), -Math.sin(tw), Math.cos(tw), 0, 0];
          const M = mm([k, 0, 0, k, V.cx - k * V.vcx, V.cy - k * V.vcy], mm(R, Dm));
          if (V.tw3d) note('3Dの向きのビューポート（高さ0の平面として平行に投影）');
          if (V.twist) note('回転したビューポート（ねじれ角どおりに回して描く）');
          const clip = [V.cx - V.w / 2, V.cy - V.h / 2, V.cx + V.w / 2, V.cy + V.h / 2];
          // 四角以外の切り抜き：切り抜きに使っている図形（ポリライン・円など）の形で切り抜く
          let poly = null;
          if (V.clipH) {
            const ce = P.ents.find((e) => (get(e, 5, '') || '').trim().toUpperCase() === V.clipH) || D.ents.find((e) => (get(e, 5, '') || '').trim().toUpperCase() === V.clipH);
            if (ce) { const keep0 = out; out = mk(); walk([ce], I, null, 0, { paper: true, any: true }); const cand = out.L.map((l) => l.pts).sort((a, b) => b.length - a.length)[0]; out = keep0; if (cand && cand.length >= 6) poly = cand; }
            if (poly) note('四角以外の切り抜きのビューポート（その形で切り抜く）'); else skip('四角以外の切り抜きのビューポート（形が読めず四角で切り抜く）');
          }
          const keep = out;
          out = mk(); walk(modelEnts, M, null, 0, { frozen: V.frozen });
          const inC = poly ? (x, y) => inPoly(poly, x, y) : (x, y) => x >= clip[0] && x <= clip[2] && y >= clip[1] && y <= clip[3];
          // 文字は切り抜きの中に左下があるものだけ（PDF の文字は切り抜いても文字の一覧には出るため）
          out.T = out.T.filter((t) => inC(t.x, t.y));
          if (poly) {   // 線は切り抜きの形で切る（比べるときに、見えない部分の線を拾わないように）
            out.L = out.L.flatMap((l) => clipLine(l.pts, poly).map((pts) => ({ ...l, pts })));
            out.F = out.F.filter((fl) => fl.paths.some((q) => { for (let j = 0; j + 1 < q.length; j += 2) if (inPoly(poly, q[j], q[j + 1])) return true; return false; }));
            const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (let j = 0; j + 1 < poly.length; j += 2) { bb[0] = Math.min(bb[0], poly[j]); bb[1] = Math.min(bb[1], poly[j + 1]); bb[2] = Math.max(bb[2], poly[j]); bb[3] = Math.max(bb[3], poly[j + 1]); }
            clip[0] = Math.max(clip[0], bb[0]); clip[1] = Math.max(clip[1], bb[1]); clip[2] = Math.min(clip[2], bb[2]); clip[3] = Math.min(clip[3], bb[3]);
          }
          keep.vps.push({ clip, poly, m: out, scale: k, twist: V.twist }); for (const x of out.layersUsed) keep.layersUsed.add(x);
          out = keep;
        }
        lays.push({ name: P.name, m: out });
      }
      ins = unit;
      return { ...model, skipped, noted, unit, layouts: lays };
    }
    // ハッチング：境界（線と円弧・楕円・スプラインの辺、またはポリライン）を求め、塗りつぶしは塗り、模様は平行線を境界で切って描く
    function hatch(e, line, fill, P, sc) {
      const g = e.g; let i = g.findIndex(([c]) => c === 91); if (i < 0) return;
      const nPath = num(g[i][1]); i++;
      const paths = [];
      const at = (c) => (i < g.length && g[i][0] === c ? num(g[i++][1]) : (i++, 0));
      for (let p = 0; p < nPath && i < g.length; p++) {
        while (i < g.length && g[i][0] !== 92) i++;
        const type = num(g[i][1]); i++;
        const pts = [];
        if (type & 2) {   // ポリライン
          const hasB = at(72), closed = at(73), n = at(93), V = [];
          for (let k = 0; k < n; k++) { const x = at(10), y = at(20); let b = 0; if (hasB && g[i] && g[i][0] === 42) b = at(42); V.push([x, y, b]); }
          if (V.length) pts.push(V[0][0], V[0][1]);
          for (let k = 0; k < V.length; k++) { const a = V[k], b = V[(k + 1) % V.length]; pts.push(...bulgePts(a[0], a[1], b[0], b[1], a[2], sc)); }   // 境界はいつも閉じる
        } else {
          const ne = at(93);
          for (let k = 0; k < ne; k++) {
            const et = at(72);
            if (et === 1) { const x0 = at(10), y0 = at(20), x1 = at(11), y1 = at(21); if (!pts.length) pts.push(x0, y0); pts.push(x1, y1); }
            else if (et === 2) {
              const cx = at(10), cy = at(20), r = at(40), a0 = at(50) * Math.PI / 180, a1 = at(51) * Math.PI / 180, ccw = at(73);
              let q = ccw ? arcPts(cx, cy, r, a0, a1, sc) : arcPts(cx, cy, r, -a0, -a1, sc).map((v, j) => (j % 2 ? cy - (v - cy) : v));
              pts.push(...q);
            } else if (et === 3) {
              const cx = at(10), cy = at(20), mx = at(11), my = at(21), ra = at(40), t0 = at(50) * Math.PI / 180, t1v = at(51) * Math.PI / 180, ccw = at(73);
              let t1 = t1v; if (t1 <= t0) t1 += 2 * Math.PI; const n = 64;
              for (let j = 0; j <= n; j++) { let t = t0 + (t1 - t0) * j / n; if (!ccw) t = -t; const u = Math.cos(t), v = Math.sin(t) * ra; pts.push(cx + mx * u - my * v, cy + my * u + mx * v); }
            } else if (et === 4) {   // スプラインの辺：制御点を結ぶ（近似）
              at(94); const rat = at(73); at(74); const nk = at(95), nc = at(96);
              for (let k = 0; k < nk; k++) at(40);
              for (let k = 0; k < nc; k++) { pts.push(at(10), at(20)); if (rat && g[i] && g[i][0] === 42) at(42); }
              while (i < g.length && [97, 11, 21, 12, 22, 13, 23].includes(g[i][0]) && g[i][0] !== 97) i++;
            } else break;
          }
        }
        while (i < g.length && g[i][0] !== 97) i++;
        if (i < g.length) { const ns = num(g[i][1]); i++; for (let k = 0; k < ns; k++) if (g[i] && g[i][0] === 330) i++; }
        if (pts.length >= 6) paths.push(pts);
      }
      if (!paths.length) return;
      const solid = getN(e, 70, 0) === 1;
      if (solid) { fill(paths); return; }
      // 模様の線（53 角度・43,44 基点・45,46 間隔）。点線・破線の区切りは描かず、線として描く
      const fam = []; for (let k = i; k < g.length; k++) if (g[k][0] === 53) {
        const f = { ang: num(g[k][1]) * Math.PI / 180, bx: 0, by: 0, ox: 0, oy: 0 };
        for (let q = k + 1; q < Math.min(g.length, k + 6); q++) { const [c, v] = g[q]; if (c === 43) f.bx = num(v); else if (c === 44) f.by = num(v); else if (c === 45) f.ox = num(v); else if (c === 46) f.oy = num(v); }
        fam.push(f);
      }
      const edges = []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of paths) for (let k = 0; k + 3 < p.length; k += 2) { edges.push(p[k], p[k + 1], p[k + 2], p[k + 3]); x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); y0 = Math.min(y0, p[k + 1]); y1 = Math.max(y1, p[k + 1]); }
      for (const f of fam) {
        const ux = Math.cos(f.ang), uy = Math.sin(f.ang), nx = -uy, ny = ux, sp = Math.abs(f.ox * nx + f.oy * ny); if (!(sp > 1e-9)) continue;
        const ds = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => (x - f.bx) * nx + (y - f.by) * ny);
        const d0 = Math.min(...ds), d1 = Math.max(...ds); if ((d1 - d0) / sp > 5000) continue;
        for (let d = Math.ceil(d0 / sp) * sp; d <= d1; d += sp) {
          const px = f.bx + nx * d, py = f.by + ny * d, ts = [];
          for (let k = 0; k < edges.length; k += 4) {
            const ax = edges[k], ay = edges[k + 1], bx = edges[k + 2], by = edges[k + 3];
            const sa = (ax - px) * nx + (ay - py) * ny, sb = (bx - px) * nx + (by - py) * ny;
            if ((sa < 0) === (sb < 0) || sa === sb) continue;
            const t = sa / (sa - sb), ix = ax + (bx - ax) * t, iy = ay + (by - ay) * t;
            ts.push((ix - px) * ux + (iy - py) * uy);
          }
          ts.sort((a, b) => a - b);
          for (let k = 0; k + 1 < ts.length; k += 2) line([px + ux * ts[k], py + uy * ts[k], px + ux * ts[k + 1], py + uy * ts[k + 1]]);
        }
      }
      // 境界も描く（CAD の画面では境界の線は別の図形のことが多いが、模様だけのハッチの位置を示すため細く描く）
    }
    // 範囲（mm）
    function extents(m) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
      for (const l of m.L) for (let k = 0; k + 1 < l.pts.length; k += 2) add(l.pts[k], l.pts[k + 1]);
      for (const f of m.F) for (const p of f.paths) for (let k = 0; k + 1 < p.length; k += 2) add(p[k], p[k + 1]);
      for (const t of m.T) { const w = textW(t.s, t.h, t.wf); add(t.x, t.y); add(t.x + w * Math.cos(t.rot) - t.h * Math.sin(t.rot), t.y + w * Math.sin(t.rot) + t.h * Math.cos(t.rot)); }
      return x1 >= x0 ? [x0, y0, x1, y1] : null;
    }
    // 旧版・新版（3つ目の版も）で共通の枠と縮尺：すべての範囲を合わせ、長い方の辺が 1500mm 以下になる縮尺（1/1, 1/2, 1/5, 1/10 …）を選ぶ
    const SCALES = [1, 2, 5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000];
    const union = (es) => (es.length ? [Math.min(...es.map((q) => q[0])), Math.min(...es.map((q) => q[1])), Math.max(...es.map((q) => q[2])), Math.max(...es.map((q) => q[3]))] : null);
    const pageExt = (pm) => union([extents(pm), ...(pm.vps || []).map((v) => v.clip)].filter(Boolean));
    function frameOf(es) {
      const e = union(es.filter(Boolean)) || [0, 0, 420, 297];
      const E = Math.max(e[2] - e[0], e[3] - e[1], 1);
      const div = SCALES.find((s) => E / s <= 1500) || SCALES[SCALES.length - 1];
      return { x0: e[0], y0: e[1], x1: e[2], y1: e[3], div, margin: 10 };
    }
    const frame = (...ms) => frameOf(ms.filter(Boolean).map(extents));   // モデル空間だけ（以前の呼び方）
    // ページ：モデル空間（図形があれば）と、レイアウト（ペーパー空間）1つにつき1ページ（版5.7）
    const hasAny = (pm) => pm.L.length || pm.F.length || pm.T.length || (pm.vps && pm.vps.some((v) => v.m.L.length || v.m.F.length || v.m.T.length));
    function pagesOf(b) {
      const out = [];
      if (b.L.length || b.F.length || b.T.length) out.push({ key: 'M', name: 'モデル空間', m: b });
      for (const L of b.layouts || []) if (hasAny(L.m)) out.push({ key: 'L:' + L.name, name: `レイアウト「${L.name}」`, m: L.m });
      return out;
    }
    // ページごとの枠：同じ名前のページ（モデル空間・同じ名前のレイアウト）は、読んだすべての版を合わせた範囲と同じ縮尺で描く
    function frames(...bs) {
      const keys = new Map();
      for (const b of bs.filter(Boolean)) for (const P of pagesOf(b)) { if (!keys.has(P.key)) keys.set(P.key, []); keys.get(P.key).push(P.key === 'M' ? extents(P.m) : pageExt(P.m)); }
      const F = {}; for (const [k, es] of keys) F[k] = frameOf(es); return F;
    }
    // 1ページ分の描画命令
    function content(m, F) {
      const k = 72 / 25.4, s = 1 / F.div, M = F.margin;
      const X = (x) => ((x - F.x0) * s + M) * k, Y = (y) => ((y - F.y0) * s + M) * k;
      const f = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? '0' : String(r); };
      const rgb = (c) => `${f(c[0] / 255)} ${f(c[1] / 255)} ${f(c[2] / 255)}`;
      const C = ['1 J 1 j'];
      const draw = (m) => {
        let lastS = '', lastW = -1, lastD = '', lastF = '';
        for (const f2 of m.F) {
          const cs = rgb(f2.col) + ' rg'; if (cs !== lastF) { C.push(cs); lastF = cs; }
          const parts = [];
          for (const p of f2.paths) { parts.push(`${f(X(p[0]))} ${f(Y(p[1]))} m`); for (let j = 2; j + 1 < p.length; j += 2) parts.push(`${f(X(p[j]))} ${f(Y(p[j + 1]))} l`); parts.push('h'); }
          C.push(parts.join('\n') + '\nf*');
        }
        for (const l of m.L) {
          const cs = rgb(l.col) + ' RG'; if (cs !== lastS) { C.push(cs); lastS = cs; }
          const w = Math.max(0.05, l.lw) * k; if (w !== lastW) { C.push(f(w) + ' w'); lastW = w; }
          let ds = '[] 0 d';
          if (l.dash) { const a = l.dash.map((v) => Math.max(0.2, v * s) * k); if (a.reduce((x, y) => x + y, 0) > 0.5 * k && a.length % 2 === 0) ds = `[${a.map(f).join(' ')}] 0 d`; }
          if (ds !== lastD) { C.push(ds); lastD = ds; }
          const p = l.pts, parts = [`${f(X(p[0]))} ${f(Y(p[1]))} m`];
          if (p.length === 2) parts.push(`${f(X(p[0]) + 0.01)} ${f(Y(p[1]))} l`);
          for (let j = 2; j + 1 < p.length; j += 2) parts.push(`${f(X(p[j]))} ${f(Y(p[j + 1]))} l`);
          C.push(parts.join(' ') + ' S');
        }
        for (const t of m.T) {
          const hex = [...t.s].map((ch) => { const c = ch.codePointAt(0); if (c > 0xFFFF) return '3013'; return c.toString(16).padStart(4, '0'); }).join('');
          const sz = t.h * s * k, cr = Math.cos(t.rot), sr = Math.sin(t.rot);
          C.push(`BT ${rgb(t.col)} rg /F1 1 Tf ${f(cr * sz * t.wf)} ${f(sr * sz * t.wf)} ${f(-sr * sz)} ${f(cr * sz)} ${f(X(t.x))} ${f(Y(t.y))} Tm <${hex}> Tj ET`);
        }
      };
      // ビューポートの中のモデル空間は、ビューポートの四角で切り抜いて描く
      for (const v of m.vps || []) {
        const c = v.clip;
        if (v.poly) { const q = v.poly, P2 = []; for (let j = 0; j + 1 < q.length; j += 2) P2.push(`${f(X(q[j]))} ${f(Y(q[j + 1]))} ${j ? 'l' : 'm'}`); C.push(`q ${P2.join(' ')} h W n`); }
        else C.push(`q ${f(X(c[0]))} ${f(Y(c[1]))} ${f((c[2] - c[0]) * s * k)} ${f((c[3] - c[1]) * s * k)} re W n`);
        draw(v.m); C.push('Q');
      }
      draw(m);
      return C.join('\n');
    }
    // PDF を書く（ページは pagesOf の順）。names：ページの名前（モデル空間・レイアウト「…」）
    function toPdf(b, FR) {
      if (!FR || FR.x0 !== undefined) FR = { M: FR || frame(b) };   // 1つの枠を渡したとき（以前の呼び方）
      const P = pagesOf(b).filter((q) => FR[q.key]);
      if (!P.length) P.push({ key: 'M', name: 'モデル空間', m: b });
      const k = 72 / 25.4, enc = new TextEncoder(), f = (v) => String(Math.round(v * 1000) / 1000);
      const n = P.length, FONT = 3, objs = [];   // 1 カタログ 2 ページの束 3〜5 フォント、6〜 ページと中身
      objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
      objs[2] = `<< /Type /Pages /Kids [${P.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`;
      objs[3] = '<< /Type /Font /Subtype /Type0 /BaseFont /MS-Gothic /Encoding /UniJIS-UTF16-H /DescendantFonts [4 0 R] >>';
      objs[4] = '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /MS-Gothic /CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 6 >> /FontDescriptor 5 0 R /DW 1000 /W [1 95 500 231 632 500] >>';
      objs[5] = '<< /Type /FontDescriptor /FontName /MS-Gothic /Flags 4 /FontBBox [0 -141 1000 859] /ItalicAngle 0 /Ascent 859 /Descent -141 /CapHeight 700 /StemV 80 >>';
      const streams = {};
      P.forEach((q, i) => {
        const F = FR[q.key] || frame(q.m), s = 1 / F.div, Wmm = (F.x1 - F.x0) * s + 2 * F.margin, Hmm = (F.y1 - F.y0) * s + 2 * F.margin;
        objs[6 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(Wmm * k)} ${f(Hmm * k)}] /Resources << /Font << /F1 ${FONT} 0 R >> >> /Contents ${7 + 2 * i} 0 R >>`;
        objs[7 + 2 * i] = null; streams[7 + 2 * i] = enc.encode(content(q.m, F));
      });
      const parts = [], off = [];
      let len = 0; const push = (u) => { parts.push(u); len += u.length; };
      push(enc.encode('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n'));
      for (let o = 1; o < objs.length; o++) {
        off[o] = len;
        if (streams[o]) { push(enc.encode(`${o} 0 obj\n<< /Length ${streams[o].length} >>\nstream\n`)); push(streams[o]); push(enc.encode('\nendstream\nendobj\n')); }
        else push(enc.encode(`${o} 0 obj\n${objs[o]}\nendobj\n`));
      }
      const xref = len;
      let x = `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
      for (let o = 1; o < objs.length; o++) x += String(off[o]).padStart(10, '0') + ' 00000 n \n';
      x += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      push(enc.encode(x));
      const out = new Uint8Array(len); let o = 0; for (const u of parts) { out.set(u, o); o += u.length; }
      return { bytes: out, names: P.map((q) => q.name), keys: P.map((q) => q.key) };
    }
    // ページの mm（左上が原点）→ 図面の座標（DXF の単位）。結果の位置を CAD の座標で示すため
    const toDwg = (F, unit, xmm, ymm) => {
      const Hmm = (F.y1 - F.y0) / F.div + 2 * F.margin;
      return [((xmm - F.margin) * F.div + F.x0) / unit, ((Hmm - ymm - F.margin) * F.div + F.y0) / unit];
    };
    // どのレイヤの図形がそこにあるか：描き直した紙の mm（左上が原点）で 2mm の格子に、図形のレイヤを入れておく
    // pageNo：toPdf のページの番号（1〜）。ビューポートの中は切り抜きの中だけを入れる
    function layerIndex(b, FR, pageNo) {
      if (!FR || FR.x0 !== undefined) FR = { M: FR || frame(b) };
      const P = pagesOf(b).filter((q) => FR[q.key])[(pageNo || 1) - 1]; if (!P) return () => new Set();
      const F = FR[P.key], s = 1 / F.div, Hmm = (F.y1 - F.y0) * s + 2 * F.margin, G = 2, grid = new Map();
      let clip = null;
      const put = (x, y, lay) => { if (clip && (x < clip[0] || x > clip[2] || y < clip[1] || y > clip[3])) return; const px = (x - F.x0) * s + F.margin, py = Hmm - ((y - F.y0) * s + F.margin), k = Math.floor(px / G) * 100003 + Math.floor(py / G); let v = grid.get(k); if (!v) grid.set(k, v = new Set()); v.add(lay); };
      const along = (p, lay) => {
        for (let j = 0; j + 1 < p.length; j += 2) {
          put(p[j], p[j + 1], lay);
          if (j + 3 < p.length) { const L = Math.hypot(p[j + 2] - p[j], p[j + 3] - p[j + 1]) * s, n = Math.min(4000, Math.floor(L / 1)); for (let q = 1; q < n; q++) put(p[j] + (p[j + 2] - p[j]) * q / n, p[j + 1] + (p[j + 3] - p[j + 1]) * q / n, lay); }
        }
      };
      const addAll = (m) => {
        for (const l of m.L) along(l.pts, l.layer);
        for (const f of m.F) for (const p of f.paths) along(p, f.layer);
        for (const t of m.T) { const w = textW(t.s, t.h, t.wf); along([t.x, t.y, t.x + w * Math.cos(t.rot), t.y + w * Math.sin(t.rot)], t.layer); }
      };
      addAll(P.m);
      for (const v of P.m.vps || []) { clip = v.clip; addAll(v.m); clip = null; }
      return (bx) => {
        const out = new Set();
        for (let gx = Math.floor(bx[0] / G); gx <= Math.floor(bx[2] / G); gx++) for (let gy = Math.floor(bx[1] / G); gy <= Math.floor(bx[3] / G); gy++) { const v = grid.get(gx * 100003 + gy); if (v) for (const x of v) out.add(x); }
        return out;
      };
    }
    return { sniff, parse, build, frame, frames, pagesOf, toPdf, toDwg, extents, layerIndex };

  })();

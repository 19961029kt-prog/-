// PowerPoint（.pptx）の読み取り：スライドの順番、図形（位置・大きさ・文字）、表、画像、ノート
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const EMU_CM = 360000;

  Z.parsePptx = (u8) => {
    if (u8[0] === 0xd0 && u8[1] === 0xcf) throw Z.userError('古い形式のPowerPoint（.ppt）は読めません。PowerPointで開いて「名前を付けて保存」→「PowerPoint プレゼンテーション (*.pptx)」で保存し直してから選んでください。');
    const zip = Z.unzip(u8);
    const pres = 'ppt/presentation.xml';
    if (!zip.has(pres)) throw Z.userError('PowerPointのファイル（.pptx）として読めませんでした。');
    const px = Z.parseXml(zip.text(pres));
    const prels = Z.readRels(zip, pres);
    const sz = Z.all(px, 'sldSz')[0];
    const W = +(Z.attr(sz, 'cx') || 12192000), H = +(Z.attr(sz, 'cy') || 6858000);
    const media = {}; // パス → { hash, mime }
    const mediaOf = (path) => {
      if (!media[path]) { const b = zip.bytes(path); media[path] = { hash: b ? Z.hashBytes(b) : '?', path, bytes: b, ext: Z.extOf(path) }; }
      return media[path];
    };
    const layoutCache = {}, decoCache = {};
    // 版5.18：画面の絵の色（テーマの色）。比べる中身には使わない
    const theme = readTheme();
    const slides = [];
    let n = 0;
    for (const s of Z.all(px, 'sldId')) {
      const r = prels[Z.rid(s)]; if (!r || !zip.has(r.target)) continue;
      n++;
      slides.push(readSlide(r.target, n));
    }
    return { type: 'pptx', W, H, slides, media };

    // テーマの色（dk1・lt1・accent1 など）と、bg1→lt1 などの読み替え
    function readTheme() {
      const out = { clr: {}, map: { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' } };
      const tp = (zip.names || []).find((f) => /^ppt\/theme\/theme\d+\.xml$/.test(f)) || 'ppt/theme/theme1.xml';
      const t = zip.text(tp); if (!t) return out;
      const cs = Z.all(Z.parseXml(t), 'clrScheme')[0];
      if (cs) for (const c of cs.c) { if (typeof c !== 'object') continue; const v = Z.kid(c, 'srgbClr') || Z.kid(c, 'sysClr'); if (v) out.clr[c.n] = (Z.attr(v, 'val') && Z.attr(v, 'val').length === 6 && v.n === 'srgbClr' ? Z.attr(v, 'val') : Z.attr(v, 'lastClr') || '000000'); }
      return out;
    }
    // 色の要素（srgbClr・schemeClr・sysClr・prstClr）を #rrggbb に。明るさの変更（lumMod・lumOff・tint・shade）も大まかに反映
    function colorOf(el) {
      if (!el) return null;
      const c = Z.kid(el, 'srgbClr') || Z.kid(el, 'schemeClr') || Z.kid(el, 'sysClr') || Z.kid(el, 'prstClr'); if (!c) return null;
      let hex = c.n === 'srgbClr' ? Z.attr(c, 'val') : c.n === 'sysClr' ? Z.attr(c, 'lastClr') : c.n === 'prstClr' ? ({ black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', gray: '808080' })[Z.attr(c, 'val')] : theme.clr[theme.map[Z.attr(c, 'val')] || Z.attr(c, 'val')];
      if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return null;
      let [r, g, b] = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
      const mod = (n) => { const m = Z.kid(c, n); return m ? (+Z.attr(m, 'val') || 0) / 100000 : null; };
      const lm = mod('lumMod'), lo = mod('lumOff'), ti = mod('tint'), sh = mod('shade'), al = mod('alpha');
      if (lm != null || lo != null) {   // HSL の明るさで
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let l = (mx + mn) / 2; const d = mx - mn;
        let h = 0, s2 = 0;
        if (d) { s2 = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
        l = Math.min(1, Math.max(0, l * (lm ?? 1) + (lo ?? 0)));
        const f = (p, q, t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
        if (!s2) r = g = b = l; else { const q = l < 0.5 ? l * (1 + s2) : l + s2 - l * s2, p2 = 2 * l - q; r = f(p2, q, h + 1 / 3); g = f(p2, q, h); b = f(p2, q, h - 1 / 3); }
      }
      if (ti != null) { r = 1 - (1 - r) * ti; g = 1 - (1 - g) * ti; b = 1 - (1 - b) * ti; }
      if (sh != null) { r *= sh; g *= sh; b *= sh; }
      const hx = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
      return { hex: '#' + hx(r) + hx(g) + hx(b), alpha: al == null ? 1 : al };
    }
    // 図形の見た目：形（prstGeom）、塗り、輪郭、線の向き、文字の色・大きさ・そろえ方。画面の絵だけに使う
    function styleOf(c, spPr) {
      const st = {};
      const geom = Z.kid(spPr, 'prstGeom'); st.geom = geom ? Z.attr(geom, 'prst') : Z.kid(spPr, 'custGeom') ? 'cust' : '';
      if (geom) { const gd = Z.all(geom, 'gd').find((g) => Z.attr(g, 'name') === 'adj'); if (gd) { const m = /val\s+(-?\d+)/.exec(Z.attr(gd, 'fmla') || ''); if (m) st.adj = +m[1]; } }
      if (st.geom === 'cust') {   // 自由な形：パスの点を拾う（移動・直線・曲線・閉じる）
        st.paths = Z.all(Z.kid(spPr, 'custGeom'), 'path').map((pa) => {
          const pw = +Z.attr(pa, 'w') || 0, ph = +Z.attr(pa, 'h') || 0, cmds = [];
          for (const k of pa.c) {
            if (typeof k !== 'object') continue;
            const pts = Z.all(k, 'pt').map((pt) => [+Z.attr(pt, 'x') || 0, +Z.attr(pt, 'y') || 0]);
            if (k.n === 'moveTo') cmds.push(['M', pts]); else if (k.n === 'lnTo') cmds.push(['L', pts]);
            else if (k.n === 'cubicBezTo') cmds.push(['C', pts]); else if (k.n === 'quadBezTo') cmds.push(['Q', pts]);
            else if (k.n === 'close') cmds.push(['Z', []]); else if (k.n === 'arcTo') cmds.push(['A?', []]);
          }
          return { w: pw, h: ph, fill: Z.attr(pa, 'fill') !== 'none', stroke: Z.attr(pa, 'stroke') !== '0', cmds };
        });
      }
      const xf = Z.kid(spPr, 'xfrm'); if (xf) { st.flipH = Z.attr(xf, 'flipH') === '1'; st.flipV = Z.attr(xf, 'flipV') === '1'; }
      const sty = Z.kid(c, 'style');
      if (Z.kid(spPr, 'noFill')) st.fill = null;
      else if (Z.kid(spPr, 'solidFill')) st.fill = colorOf(Z.kid(spPr, 'solidFill'));
      else if (Z.kid(spPr, 'gradFill')) st.fill = colorOf(Z.all(Z.kid(spPr, 'gradFill'), 'gs')[0]);
      else if (sty && Z.kid(sty, 'fillRef') && +Z.attr(Z.kid(sty, 'fillRef'), 'idx') > 0) st.fill = colorOf(Z.kid(sty, 'fillRef'));
      const ln = Z.kid(spPr, 'ln');
      if (ln && Z.kid(ln, 'noFill')) st.line = null;
      else if (ln && Z.kid(ln, 'solidFill')) st.line = colorOf(Z.kid(ln, 'solidFill'));
      else if (sty && Z.kid(sty, 'lnRef') && +Z.attr(Z.kid(sty, 'lnRef'), 'idx') > 0) st.line = colorOf(Z.kid(sty, 'lnRef'));
      if (ln && Z.attr(ln, 'w')) st.lw = +Z.attr(ln, 'w');
      if (ln) { const d = Z.kid(ln, 'prstDash'); st.dash = d && Z.attr(d, 'val') !== 'solid' ? Z.attr(d, 'val') : ''; st.tail = Z.kid(ln, 'tailEnd') ? Z.attr(Z.kid(ln, 'tailEnd'), 'type') : ''; st.head = Z.kid(ln, 'headEnd') ? Z.attr(Z.kid(ln, 'headEnd'), 'type') : ''; }
      const tx = Z.kid(c, 'txBody');
      if (tx) {
        const bp = Z.kid(tx, 'bodyPr'); st.anchor = bp ? Z.attr(bp, 'anchor') || '' : '';
        const p0 = Z.all(tx, 'p')[0], pPr = p0 && Z.kid(p0, 'pPr'); st.algn = pPr ? Z.attr(pPr, 'algn') || '' : '';
        const rPr = Z.all(tx, 'rPr')[0] || Z.all(tx, 'endParaRPr')[0];
        if (rPr) { st.sz = +Z.attr(rPr, 'sz') || 0; st.bold = Z.attr(rPr, 'b') === '1'; st.color = colorOf(Z.kid(rPr, 'solidFill')); }
        if (!st.color && sty && Z.kid(sty, 'fontRef')) st.color = colorOf(Z.kid(sty, 'fontRef'));   // 図形のスタイルの文字色（塗った図形の白い文字など）
      }
      return st;
    }
    // 配置用のひな形（レイアウト・マスター）の、プレースホルダーの位置
    function phPositions(path) {
      if (layoutCache[path]) return layoutCache[path];
      const out = { byIdx: {}, byType: {} }; layoutCache[path] = out;
      const x = zip.text(path); if (!x) return out;
      const rels = Z.readRels(zip, path);
      // 先に親（マスター）の位置、そのあと自分で上書き
      for (const r of Object.values(rels)) if (r.type === 'slideMaster') {
        const p = phPositions(r.target); Object.assign(out.byIdx, p.byIdx); Object.assign(out.byType, p.byType);
      }
      for (const sp of Z.all(Z.parseXml(x), 'sp')) {
        const ph = Z.all(sp, 'ph')[0]; if (!ph) continue;
        const xf = Z.path(sp, 'spPr', 'xfrm'); const box = xfrmBox(xf); if (!box) continue;
        const idx = Z.attr(ph, 'idx'), type = Z.attr(ph, 'type') || 'body';
        if (idx != null) out.byIdx[idx] = box; out.byType[type] = box;
      }
      return out;
    }
    function xfrmBox(xf) {
      if (!xf) return null;
      const off = Z.kid(xf, 'off'), ext = Z.kid(xf, 'ext'); if (!off || !ext) return null;
      return { x: +Z.attr(off, 'x') || 0, y: +Z.attr(off, 'y') || 0, w: +Z.attr(ext, 'cx') || 0, h: +Z.attr(ext, 'cy') || 0, rot: (+Z.attr(xf, 'rot') || 0) / 60000 };
    }
    function paras(txBody) {
      if (!txBody) return [];
      return Z.kids(txBody, 'p').map((p) => {
        let s = '';
        for (const x of p.c) {
          if (typeof x !== 'object') continue;
          if (x.n === 'r' || x.n === 'fld') s += Z.textOf(Z.kid(x, 't'));
          else if (x.n === 'br') s += '\n';
        }
        return s;
      }).filter((s) => s.trim() !== '');
    }
    function walker(rels, ph, shapes) {
      const walk = (el, T, group) => {
        for (const c of el.c) {
          if (typeof c !== 'object') continue;
          if (c.n === 'AlternateContent') { const ch = Z.kid(c, 'Choice'); if (ch) walk(ch, T, group); continue; }
          if (!/^(sp|pic|graphicFrame|grpSp|cxnSp)$/.test(c.n)) continue;
          const nv = Z.kid(c, 'nvSpPr') || Z.kid(c, 'nvPicPr') || Z.kid(c, 'nvGraphicFramePr') || Z.kid(c, 'nvGrpSpPr') || Z.kid(c, 'nvCxnSpPr');
          const cNv = Z.kid(nv, 'cNvPr');
          const id = Z.attr(cNv, 'id'), name = Z.attr(cNv, 'name') || '';
          const phEl = Z.all(nv, 'ph')[0];
          let xf = c.n === 'graphicFrame' ? Z.kid(c, 'xfrm') : c.n === 'grpSp' ? Z.path(c, 'grpSpPr', 'xfrm') : Z.path(c, 'spPr', 'xfrm');
          let box = xfrmBox(xf);
          if (!box && phEl) box = ph.byIdx[Z.attr(phEl, 'idx')] || ph.byType[Z.attr(phEl, 'type') || 'body'] || null;
          if (box && T) box = T(box);
          if (c.n === 'grpSp') {
            const chOff = Z.kid(xf, 'chOff'), chExt = Z.kid(xf, 'chExt');
            let T2 = T;
            if (box && chOff && chExt) {
              const cx = +Z.attr(chOff, 'x') || 0, cy = +Z.attr(chOff, 'y') || 0, cw = +Z.attr(chExt, 'cx') || 1, ch = +Z.attr(chExt, 'cy') || 1;
              const bx = box; const sx = bx.w / cw, sy = bx.h / ch;
              T2 = (b) => ({ x: bx.x + (b.x - cx) * sx, y: bx.y + (b.y - cy) * sy, w: b.w * sx, h: b.h * sy, rot: b.rot });
            }
            walk(c, T2, (group ? group + ' / ' : '') + name);
            continue;
          }
          const sh = { id, name, group: group || '', kind: c.n, box, ph: phEl ? (Z.attr(phEl, 'type') || 'body') : '', text: [], img: null };
          const spPr = Z.kid(c, 'spPr');
          if (spPr && (c.n === 'sp' || c.n === 'cxnSp' || c.n === 'pic')) sh.style = styleOf(c, spPr);
          if (c.n === 'sp') sh.text = paras(Z.kid(c, 'txBody'));
          if (c.n === 'pic') {
            const blip = Z.all(c, 'blip')[0]; const rid = Z.attr(blip, 'embed');
            if (rid && rels[rid] && !rels[rid].external) sh.img = mediaOf(rels[rid].target);
            else if (rid && rels[rid] && rels[rid].external) sh.linked = true;
            else if (Z.attr(blip, 'link')) sh.linked = true;
            sh.kind = 'pic';
            // 版5.18：切り抜いた画像（srcRect、千分の一%）。画面の絵だけに使う
            const sr = Z.all(c, 'srcRect')[0];
            if (sr) sh.crop = ['l', 't', 'r', 'b'].map((k) => (+Z.attr(sr, k) || 0) / 100000);
          }
          if (c.n === 'graphicFrame') {
            const tbl = Z.all(c, 'tbl')[0];
            if (tbl) { sh.kind = 'table'; sh.text = Z.kids(tbl, 'tr').map((tr) => Z.kids(tr, 'tc').map((tc) => paras(Z.kid(tc, 'txBody')).join(' ')).join(' ｜ ')); }
            else if (Z.all(c, 'chart').length) { sh.kind = 'chart'; }
            else {
              sh.kind = 'object';
              // 版5.18：画面の印のための種類（SmartArt・埋め込み）。比べる中身には使わない
              const gd = Z.all(c, 'graphicData')[0], uri = gd ? Z.attr(gd, 'uri') || '' : '';
              sh.objType = /diagram/.test(uri) ? 'SmartArt' : /ole/.test(uri) ? '埋め込みオブジェクト' : '';
              // 埋め込みの代わりの絵（EMFが多い）
              const fb = Z.all(c, 'blip')[0], frid = fb && Z.attr(fb, 'embed');
              if (frid && rels[frid] && !rels[frid].external) sh.fallback = mediaOf(rels[frid].target);
            }
          }
          if (c.n === 'cxnSp') sh.kind = 'line';
          shapes.push(sh);
        }
      };
      return walk;
    }
    // レイアウト（とその親のマスター）の、プレースホルダーでない図形。マスター → レイアウトの順（下から上へ）
    function treeDeco(path) {
      const x = Z.parseXml(zip.text(path)), tree = Z.all(x, 'spTree')[0], out = [];
      if (tree) walker(Z.readRels(zip, path), { byIdx: {}, byType: {} }, out)(tree, null, '');
      return { x, shapes: out.filter((sh) => !sh.ph) };
    }
    function decoOf(lp) {
      if (decoCache[lp]) return decoCache[lp];
      const L = treeDeco(lp), root = Z.all(L.x, 'sldLayout')[0];
      let M = [];
      const ms = Object.values(Z.readRels(zip, lp)).find((r) => r.type === 'slideMaster');
      if (ms && zip.has(ms.target) && !(root && Z.attr(root, 'showMasterSp') === '0')) M = treeDeco(ms.target).shapes;
      return (decoCache[lp] = [...M, ...L.shapes]);
    }
    function readSlide(path, no) {
      const x = Z.parseXml(zip.text(path));
      const rels = Z.readRels(zip, path);
      const layout = Object.values(rels).find((r) => r.type === 'slideLayout');
      const ph = layout ? phPositions(layout.target) : { byIdx: {}, byType: {} };
      const root = Z.all(x, 'sld')[0] || x;
      const hidden = Z.attr(root, 'show') === '0';
      const tree = Z.all(x, 'spTree')[0];
      // 版5.18：背景の色（スライド → レイアウト → マスターの順）。画面の絵だけに使う
      const bgOf = (doc) => { const bg = doc && Z.all(doc, 'bg')[0]; if (!bg) return undefined; const pr = Z.kid(bg, 'bgPr'); if (pr) return Z.kid(pr, 'noFill') ? null : colorOf(Z.kid(pr, 'solidFill') || (Z.kid(pr, 'gradFill') && Z.all(Z.kid(pr, 'gradFill'), 'gs')[0])); return colorOf(Z.kid(bg, 'bgRef')); };
      let bg = bgOf(x); const bgOwn = bg !== undefined;
      if (bg === undefined && layout && zip.has(layout.target)) {
        bg = bgOf(Z.parseXml(zip.text(layout.target)));
        const ms = bg === undefined && Object.values(Z.readRels(zip, layout.target)).find((r) => r.type === 'slideMaster');
        if (ms && zip.has(ms.target)) bg = bgOf(Z.parseXml(zip.text(ms.target)));
      }
      const shapes = [];
      const walk = walker(rels, ph, shapes);
      if (tree) walk(tree, null, '');
      // 版5.19：レイアウトとマスターに置いた図形・画像・文字（プレースホルダーは除く）。画面の絵だけに使い、比べる中身には入れない
      //   スライドで「背景グラフィックを表示しない」（showMasterSp="0"）ならどちらも描かない。レイアウトで同じ指定なら、マスターの分だけ描かない
      let deco = [];
      const cSld0 = Z.all(x, 'sld')[0];
      if (layout && zip.has(layout.target) && !(cSld0 && Z.attr(cSld0, 'showMasterSp') === '0')) deco = decoOf(layout.target);
      // ノート
      let notes = [];
      const nr = Object.values(rels).find((r) => r.type === 'notesSlide');
      if (nr && zip.has(nr.target)) {
        for (const sp of Z.all(Z.parseXml(zip.text(nr.target)), 'sp')) {
          const p = Z.all(sp, 'ph')[0]; if (!p || (Z.attr(p, 'type') && Z.attr(p, 'type') !== 'body')) continue;
          notes = notes.concat(paras(Z.kid(sp, 'txBody')));
        }
      }
      const titleSh = shapes.find((s) => s.ph === 'title' || s.ph === 'ctrTitle');
      const title = titleSh ? titleSh.text.join(' ') : (shapes.find((s) => s.text.length) || { text: [''] }).text[0];
      return { no, hidden, bg: bg || null, bgOwn, deco, title: title || '', shapes, notes, text: shapes.map((s) => s.text.join('\n')).filter(Boolean).join('\n') };
    }
  };
  Z.emuToCm = (v) => Math.round((v / EMU_CM) * 10) / 10;

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

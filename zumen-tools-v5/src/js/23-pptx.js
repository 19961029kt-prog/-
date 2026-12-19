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
    const layoutCache = {};
    const slides = [];
    let n = 0;
    for (const s of Z.all(px, 'sldId')) {
      const r = prels[Z.rid(s)]; if (!r || !zip.has(r.target)) continue;
      n++;
      slides.push(readSlide(r.target, n));
    }
    return { type: 'pptx', W, H, slides, media };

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
    function readSlide(path, no) {
      const x = Z.parseXml(zip.text(path));
      const rels = Z.readRels(zip, path);
      const layout = Object.values(rels).find((r) => r.type === 'slideLayout');
      const ph = layout ? phPositions(layout.target) : { byIdx: {}, byType: {} };
      const root = Z.all(x, 'sld')[0] || x;
      const hidden = Z.attr(root, 'show') === '0';
      const tree = Z.all(x, 'spTree')[0];
      const shapes = [];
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
          if (c.n === 'sp') sh.text = paras(Z.kid(c, 'txBody'));
          if (c.n === 'pic') {
            const blip = Z.all(c, 'blip')[0]; const rid = Z.attr(blip, 'embed');
            if (rid && rels[rid] && !rels[rid].external) sh.img = mediaOf(rels[rid].target);
            sh.kind = 'pic';
          }
          if (c.n === 'graphicFrame') {
            const tbl = Z.all(c, 'tbl')[0];
            if (tbl) { sh.kind = 'table'; sh.text = Z.kids(tbl, 'tr').map((tr) => Z.kids(tr, 'tc').map((tc) => paras(Z.kid(tc, 'txBody')).join(' ')).join(' ｜ ')); }
            else if (Z.all(c, 'chart').length) { sh.kind = 'chart'; }
            else sh.kind = 'object';
          }
          if (c.n === 'cxnSp') sh.kind = 'line';
          shapes.push(sh);
        }
      };
      if (tree) walk(tree, null, '');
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
      return { no, hidden, title: title || '', shapes, notes, text: shapes.map((s) => s.text.join('\n')).filter(Boolean).join('\n') };
    }
  };
  Z.emuToCm = (v) => Math.round((v / EMU_CM) * 10) / 10;

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

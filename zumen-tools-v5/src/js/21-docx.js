// Word（.docx）の読み取り：本文の段落・表・見出し・画像・テキストボックス・ヘッダー/フッター
// 変更履歴は「すべて反映した後」の文章として読む（挿入は含め、削除は除く）
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};

  Z.parseDocx = (u8) => {
    const zip = Z.unzip(u8);
    const main = 'word/document.xml';
    if (!zip.has(main)) throw Z.userError('Wordの文書（.docx）として読めませんでした。');
    const rels = Z.readRels(zip, main);
    // 見出しの判定に使うスタイル
    const styles = {};
    const sx = zip.text('word/styles.xml');
    if (sx) for (const st of Z.all(Z.parseXml(sx), 'style')) {
      const id = Z.attr(st, 'styleId'), nm = Z.attr(Z.kid(st, 'name'), 'val') || id;
      const ol = Z.attr(Z.path(st, 'pPr', 'outlineLvl'), 'val');
      let level = ol != null ? +ol + 1 : 0;
      const m = /^(?:heading|見出し)\s*(\d)$/i.exec(nm || ''); if (m) level = +m[1];
      if (/^title$/i.test(nm || '')) level = level || 1;
      styles[id] = { name: nm, level: level > 0 && level < 10 ? level : 0 };
    }
    const imgHash = {};
    const imageToken = (rid) => {
      const r = rels[rid]; if (!r) return '［画像］';
      if (!imgHash[r.target]) { const b = zip.bytes(r.target); imgHash[r.target] = b ? Z.hashBytes(b).slice(0, 6) : '?'; }
      return `［画像 ${imgHash[r.target]}］`;
    };

    const blocks = [];
    const hide = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false, writable: true });
    let part = main, inBox = false;
    let section = '', paraNo = 0, tableNo = 0, boxNo = 0;
    const pending = []; // テキストボックスの段落（本文の段落の後ろに出す）

    // 段落の文字を集める。テキストボックスは別にとっておく
    // 版5.40：rec を渡すと、文字の出どころ（w:t・w:tab などの要素と、それを含む w:r）も順に残す（現改比較表・見え消しの書き出し用。比べる文字は変わらない）
    function runText(el, out, rec, run) {
      for (const x of el.c) {
        if (typeof x !== 'object') continue;
        const R = x.n === 'r' ? x : run;
        const put = (s, k) => { out.push(s); if (rec) rec.push({ el: x, run: R, s, k }); };
        switch (x.n) {
          case 't': put(Z.textOf(x), 't'); break;
          case 'tab': put('\t', 'a'); break;
          case 'br': case 'cr': put('\n', 'a'); break;
          case 'noBreakHyphen': put('‑', 'a'); break;
          case 'sym': put(Z.attr(x, 'char') ? String.fromCharCode(parseInt(Z.attr(x, 'char'), 16) & 0xffff) : '', 'a'); break;
          case 'del': case 'delText': case 'instrText': case 'moveFrom': case 'rPr': case 'pPr': case 'Fallback': case 'commentReference': break;
          case 'txbxContent': pending.push(x); break;
          case 'blip': { const id = Z.attr(x, 'embed'); if (id) { put(imageToken(id), 'img'); if (rec) rec[rec.length - 1].rid = id; } break; }
          case 'imagedata': { const id = Z.attr(x, 'id'); if (id) { put(imageToken(id), 'img'); if (rec) rec[rec.length - 1].rid = id; } break; }
          default: runText(x, out, rec, R);
        }
      }
    }
    function paraInfo(p) {
      const sid = Z.attr(Z.path(p, 'pPr', 'pStyle'), 'val');
      const st = styles[sid] || null;
      const ol = Z.attr(Z.path(p, 'pPr', 'outlineLvl'), 'val');
      const level = st && st.level ? st.level : ol != null && +ol < 9 ? +ol + 1 : 0;
      const isList = !!Z.path(p, 'pPr', 'numPr');
      return { level, style: st ? st.name : '', isList };
    }
    function addPara(p, where) {
      const out = [], rec = []; runText(p, out, rec);
      const text = out.join('').replace(/\u00a0/g, ' ');
      const inf = paraInfo(p);
      if (!text.trim()) return flushBoxes(where);
      paraNo++;
      if (inf.level && where === 'body') section = text.trim();
      blocks.push({
        text, kind: inf.level ? 'h' : 'p', level: inf.level, list: inf.isList, style: inf.style || '', section: inf.level ? text.trim() : section,
        loc: where === 'body' ? (inf.level ? `見出し${inf.level}` : `段落`) : where,
      });
      hide(blocks[blocks.length - 1], '_x', { el: p, rec, part, box: inBox });
      flushBoxes(where);
    }
    function flushBoxes() {
      while (pending.length) {
        const box = pending.shift(); boxNo++;
        for (const p of Z.all(box, 'p')) {
          const out = [], rec = []; runText(p, out, rec); const text = out.join('');
          if (text.trim()) { blocks.push({ text, kind: 'p', level: 0, section, loc: `テキストボックス${boxNo}` }); hide(blocks[blocks.length - 1], '_x', { el: p, rec, part, box: true }); }
        }
      }
    }
    function addTable(tbl, where) {
      tableNo++; const tn = tableNo; let r = 0;
      for (const tr of Z.kids(tbl, 'tr')) {
        r++;
        const ci = [];
        const cells = Z.kids(tr, 'tc').map((tc) => {
          const parts = [], paras = []; let nested = false;
          for (const x of tc.c) {
            if (typeof x !== 'object') continue;
            if (x.n === 'p') { const o = [], rec = []; runText(x, o, rec); parts.push(o.join('')); paras.push({ el: x, rec }); }
            else if (x.n === 'tbl') { parts.push(tableText(x)); nested = true; }
          }
          const raw = parts.join('\n'), t = raw.trim();
          ci.push({ tc, paras, nested, lead: raw.length - raw.trimStart().length });
          return t;
        });
        if (!cells.some((c) => c)) continue;
        blocks.push({ text: cells.join(' ｜ '), cells, kind: 'row', level: 0, section, loc: `${where === 'body' ? '' : where + 'の'}表${tn}・${r}行目` });
        hide(blocks[blocks.length - 1], '_x', { el: tr, tbl, cells: ci, part, tn, box: inBox });
        flushBoxes(where);
      }
    }
    const tableText = (tbl) => Z.kids(tbl, 'tr').map((tr) => Z.kids(tr, 'tc').map((tc) => Z.all(tc, 'p').map((p) => { const o = []; runText(p, o); return o.join(''); }).join(' ')).join(' ｜ ')).join(' / ');
    function walk(container, where) {
      for (const x of container.c) {
        if (typeof x !== 'object') continue;
        if (x.n === 'p') addPara(x, where);
        else if (x.n === 'tbl') addTable(x, where);
        else if (x.n === 'sdt' || x.n === 'sdtContent' || x.n === 'customXml' || x.n === 'ins' || x.n === 'smartTag') walk(x, where);
        else if (x.n === 'AlternateContent') { const ch = Z.kid(x, 'Choice'); if (ch) walk(ch, where); }
      }
    }

    // ヘッダー・フッター（同じ文字のものは1回だけ）
    const seenHf = new Set(), trees = {};
    const hf = (type, label) => {
      for (const r of Object.values(rels)) {
        if (r.type !== type || seenHf.has(r.target)) continue; seenHf.add(r.target);
        const x = zip.text(r.target); if (!x) continue;
        const before = blocks.length;
        const tree = Z.parseXml(x); trees[r.target] = tree; part = r.target;
        walk(tree.c.find((e) => typeof e === 'object') || { c: [] }, label);
        part = main;
        // 同じ文字のヘッダーが複数あれば1つに
        const got = blocks.splice(before);
        for (const b of got) if (!blocks.some((o) => o.loc === b.loc && o.text === b.text)) { b.section = label; blocks.push(b); }
      }
    };
    hf('header', 'ヘッダー');
    const doc = Z.parseXml(zip.text(main)); trees[main] = doc;
    const body = Z.path(doc, 'document', 'body');
    if (!body) throw Z.userError('Wordの本文が見つかりませんでした。');
    walk(body, 'body');
    flushBoxes('body');
    hf('footer', 'フッター');
    // 脚注・文末脚注
    for (const [fpart, label, tag] of [['word/footnotes.xml', '脚注', 'footnote'], ['word/endnotes.xml', '文末脚注', 'endnote']]) {
      const x = zip.text(fpart); if (!x) continue;
      let k = 0; const tree = Z.parseXml(x); trees[fpart] = tree;
      for (const fn of Z.all(tree, tag)) {
        const t = Z.attr(fn, 'type'); if (t === 'separator' || t === 'continuationSeparator') continue;
        k++;
        for (const p of Z.kids(fn, 'p')) { const o = [], rec = []; runText(p, o, rec); const text = o.join(''); if (text.trim()) { blocks.push({ text, kind: 'p', level: 0, section: label, loc: `${label}${k}` }); hide(blocks[blocks.length - 1], '_x', { el: p, rec, part: fpart, note: true }); } }
      }
    }
    // 段落番号（何番目の段落か）を振る
    let n = 0;
    for (const b of blocks) { if (b.loc === '段落' || /^見出し/.test(b.loc)) { n++; b.loc = `${b.loc}（${n}番目）`; } }
    const hasTrack = /<w:(ins|del)\b/.test(zip.text(main));
    const res = { type: 'docx', blocks, info: { paragraphs: paraNo, tables: tableNo, images: Object.keys(imgHash).length, tracked: hasTrack } };
    hide(res, '_doc', { zip, trees, rels, styles });   // 版5.40：書き出しのときだけ使う（比べる中身ではない）
    return res;
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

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
    let section = '', paraNo = 0, tableNo = 0, boxNo = 0;
    const pending = []; // テキストボックスの段落（本文の段落の後ろに出す）

    // 段落の文字を集める。テキストボックスは別にとっておく
    function runText(el, out) {
      for (const x of el.c) {
        if (typeof x !== 'object') continue;
        switch (x.n) {
          case 't': out.push(Z.textOf(x)); break;
          case 'tab': out.push('\t'); break;
          case 'br': case 'cr': out.push('\n'); break;
          case 'noBreakHyphen': out.push('‑'); break;
          case 'sym': out.push(Z.attr(x, 'char') ? String.fromCharCode(parseInt(Z.attr(x, 'char'), 16) & 0xffff) : ''); break;
          case 'del': case 'delText': case 'instrText': case 'moveFrom': case 'rPr': case 'pPr': case 'Fallback': case 'commentReference': break;
          case 'txbxContent': pending.push(x); break;
          case 'blip': { const id = Z.attr(x, 'embed'); if (id) out.push(imageToken(id)); break; }
          case 'imagedata': { const id = Z.attr(x, 'id'); if (id) out.push(imageToken(id)); break; }
          default: runText(x, out);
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
      const out = []; runText(p, out);
      const text = out.join('').replace(/\u00a0/g, ' ');
      const inf = paraInfo(p);
      if (!text.trim()) return flushBoxes(where);
      paraNo++;
      if (inf.level && where === 'body') section = text.trim();
      blocks.push({
        text, kind: inf.level ? 'h' : 'p', level: inf.level, list: inf.isList, style: inf.style || '', section: inf.level ? text.trim() : section,
        loc: where === 'body' ? (inf.level ? `見出し${inf.level}` : `段落`) : where,
      });
      flushBoxes(where);
    }
    function flushBoxes() {
      while (pending.length) {
        const box = pending.shift(); boxNo++;
        for (const p of Z.all(box, 'p')) {
          const out = []; runText(p, out); const text = out.join('');
          if (text.trim()) blocks.push({ text, kind: 'p', level: 0, section, loc: `テキストボックス${boxNo}` });
        }
      }
    }
    function addTable(tbl, where) {
      tableNo++; const tn = tableNo; let r = 0;
      for (const tr of Z.kids(tbl, 'tr')) {
        r++;
        const cells = Z.kids(tr, 'tc').map((tc) => {
          const parts = [];
          for (const x of tc.c) {
            if (typeof x !== 'object') continue;
            if (x.n === 'p') { const o = []; runText(x, o); parts.push(o.join('')); }
            else if (x.n === 'tbl') parts.push(tableText(x));
          }
          return parts.join('\n').trim();
        });
        if (!cells.some((c) => c)) continue;
        blocks.push({ text: cells.join(' ｜ '), cells, kind: 'row', level: 0, section, loc: `${where === 'body' ? '' : where + 'の'}表${tn}・${r}行目` });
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
    const seenHf = new Set();
    const hf = (type, label) => {
      for (const r of Object.values(rels)) {
        if (r.type !== type || seenHf.has(r.target)) continue; seenHf.add(r.target);
        const x = zip.text(r.target); if (!x) continue;
        const before = blocks.length;
        walk(Z.parseXml(x).c.find((e) => typeof e === 'object') || { c: [] }, label);
        // 同じ文字のヘッダーが複数あれば1つに
        const got = blocks.splice(before);
        for (const b of got) if (!blocks.some((o) => o.loc === b.loc && o.text === b.text)) { b.section = label; blocks.push(b); }
      }
    };
    hf('header', 'ヘッダー');
    const doc = Z.parseXml(zip.text(main));
    const body = Z.path(doc, 'document', 'body');
    if (!body) throw Z.userError('Wordの本文が見つかりませんでした。');
    walk(body, 'body');
    flushBoxes('body');
    hf('footer', 'フッター');
    // 脚注・文末脚注
    for (const [part, label, tag] of [['word/footnotes.xml', '脚注', 'footnote'], ['word/endnotes.xml', '文末脚注', 'endnote']]) {
      const x = zip.text(part); if (!x) continue;
      let k = 0;
      for (const fn of Z.all(Z.parseXml(x), tag)) {
        const t = Z.attr(fn, 'type'); if (t === 'separator' || t === 'continuationSeparator') continue;
        k++;
        for (const p of Z.kids(fn, 'p')) { const o = []; runText(p, o); const text = o.join(''); if (text.trim()) blocks.push({ text, kind: 'p', level: 0, section: label, loc: `${label}${k}` }); }
      }
    }
    // 段落番号（何番目の段落か）を振る
    let n = 0;
    for (const b of blocks) { if (b.loc === '段落' || /^見出し/.test(b.loc)) { n++; b.loc = `${b.loc}（${n}番目）`; } }
    const hasTrack = /<w:(ins|del)\b/.test(zip.text(main));
    return { type: 'docx', blocks, info: { paragraphs: paraNo, tables: tableNo, images: Object.keys(imgHash).length, tracked: hasTrack } };
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

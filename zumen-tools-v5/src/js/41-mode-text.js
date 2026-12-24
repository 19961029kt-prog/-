// 文章のPDF と Word：段落を左右に並べて比べる画面
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const esc = Z.esc, ui = Z.ui;

  const TEXT_OPTS = [
    { id: 'ws', label: '空白・改行の違いは無視', def: true, hint: '' },
    { id: 'width', label: '全角・半角の違いは無視', def: false, hint: '（例：１と1）' },
    { id: 'caseI', label: '英字の大文字・小文字は無視', def: false },
    { id: 'moves', label: '移動を見つける', def: true, hint: '（同じ段落が別の場所へ）' },
  ];
  const stats = (res) => {
    const c = (t) => res.items.filter((x) => x.t === t).length;
    const st = [['c-chg', c('chg'), '書き換え'], ['c-ins', c('ins'), '追加'], ['c-del', c('del'), '削除'], ['c-mov', c('mov'), '移動']].filter((x) => x[1] || x[0] === 'c-chg');
    // 数え方（版5.12）：書き換え1件＝旧版の段落1つと新版の段落1つの組。中身が大きく違う書き換えは、削除1件と追加1件がまとまったものかもしれない
    const m = res.items.filter((x) => x.big).length;
    if (m) st.push(['c-merge', m, `件は「書き換え（大きく違う）」：同じ文字が${Math.round(Z.BIG_SAME * 100)}%未満。同じ位置の削除1件と追加1件をまとめたものかもしれません（分けて数えると一覧は ${res.items.length + m} 件）`]);
    return st;
  };

  // ---------- 左右に並べた表 ----------
  const view = {
    render(res, P) {
      const body = P.el('body');
      const isPdf = P.cfg.mode === 'pdftext', isWord = P.cfg.mode === 'word';
      // 版5.40：条の形の文書（第ｎ条が2つ以上）は、はじめは現改比較表で見せる。自分で切り替えたあとは、その見せ方のまま
      if (isWord) { if (!P.wvUser) P.wv = Z.wordOut.isArticleDoc(P.models && P.models.a, P.models && P.models.b) ? 'kt' : 'para'; P.kiji = P.kiji || {}; P.wo = null; }
      body.innerHTML = `
        ${isWord ? `<div class="wo-bar">
          <div class="seg" role="group" aria-label="結果の見せ方">${[['para', '段落の比較'], ['kt', '現改比較表'], ['mk', '見え消し']].map(([v, l]) => `<button type="button" data-wv="${v}" aria-pressed="${P.wv === v}">${l}</button>`).join('')}</div>
          <span class="wo-tools" data-el="wotools"></span>
        </div>` : ''}
        <div class="toolbar" data-el="ptool">
          <label class="chk"><input type="checkbox" data-v="only" checked> 変更のある所だけ表示（前後1段落つき）</label>
          <span class="legend"><del>消えた文字</del><ins>増えた文字</ins></span>
          ${isPdf ? '<label class="chk"><input type="checkbox" data-v="origin" checked> 原本のページも並べて表示</label>' : ''}
          <span class="sp"></span>
          <button class="ghost" data-v="prev">◀ 前の変更</button><button class="ghost" data-v="next">次の変更 ▶</button>
        </div>
        <div class="dlayout">
          <div><div class="tdiff" data-el="tdiff"></div>
            ${isPdf ? '<div class="origin" data-el="origin"><div class="sbs on"><div class="pane old"><div class="ptitle"><b>旧版の原本</b><small data-el="opo"></small></div><div class="opage" data-el="opgO"></div></div><div class="pane new"><div class="ptitle"><b>新版の原本</b><small data-el="opn"></small></div><div class="opage" data-el="opgN"></div></div></div></div>' : ''}
          </div>
          ${ui.sideHtml()}
        </div>`;
      P.expanded = new Set();
      // 版5.17：一覧の上に、まとめ方（番号順・見出しごと・種別ごと）と、種別での絞り込み
      P.group = P.group || 'no'; P.kindOff = P.kindOff || new Set();
      const tools = document.createElement('div'); tools.className = 'dtools'; tools.setAttribute('data-el', 'dtools');
      P.el('dlist').before(tools);
      const only = body.querySelector('[data-v="only"]');
      only.onchange = () => drawTable(res, P);
      body.querySelector('[data-v="prev"]').onclick = () => ui.step(P, -1);
      body.querySelector('[data-v="next"]').onclick = () => ui.step(P, 1);
      if (isPdf) body.querySelector('[data-v="origin"]').onchange = (e) => { P.el('origin').classList.toggle('on', e.target.checked && !!P.sel); if (P.sel) showOrigin(P.sel, P); };
      if (isWord) body.querySelectorAll('[data-wv]').forEach((b) => b.onclick = () => { P.wv = b.dataset.wv; P.wvUser = true; body.querySelectorAll('[data-wv]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.wv === P.wv))); drawTable(res, P); if (P.sel) view.focus(P.sel, P); });
      drawTable(res, P);
      drawTools(res, P); drawList(res, P);
      ui.updateProgress(P); ui.renderSel(P);
    },
    // 前の変更・次の変更（N・P キー）は、一覧に見えている順に動く
    order(P) { return listGroups(P.res, P).flatMap((g) => g.items); },
    focus(it, P) {
      if (P.cfg.mode === 'word' && P.wv !== 'para') { // 版5.40：現改比較表・見え消しでは、その変更の所へ動く
        const box = P.el('tdiff'); box.querySelectorAll('.cur').forEach((x) => x.classList.remove('cur'));
        const el = box.querySelector(`[data-item="${it.no}"]`); if (el) { el.classList.add('cur'); scrollInto(box, el); }
        return;
      }
      const tr = P.el('tdiff').querySelector(`tr[data-item="${it.no}"]`);
      if (!tr) { // 畳んだ所にある → 開く
        P.expanded.add(it.row); drawTable(P.res, P);
      }
      const row = P.el('tdiff').querySelector(`tr[data-item="${it.no}"]`);
      P.el('tdiff').querySelectorAll('tr.cur').forEach((x) => x.classList.remove('cur'));
      if (row) { row.classList.add('cur'); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); scrollInto(P.el('tdiff'), row); }
      if (P.cfg.mode === 'pdftext') showOrigin(it, P);
    },
  };
  // ---------- 一覧のまとめ方と絞り込み（版5.17） ----------
  const kindsOf = (res) => Z.KINDS.filter((k) => res.items.some((it) => it.kind === k));
  function listGroups(res, P) {
    const items = res.items.filter((it) => !it.kind || !P.kindOff.has(it.kind));
    if (P.group === 'kind') return kindsOf(res).map((k) => ({ label: k, items: items.filter((it) => it.kind === k) })).filter((g) => g.items.length);
    if (P.group === 'head') {
      const m = new Map();
      for (const it of items) { const key = ui.headText(it); if (!m.has(key)) m.set(key, []); m.get(key).push(it); }
      return [...m].map(([label, xs]) => ({ label, items: xs }));
    }
    return [{ label: '', items }];
  }
  function drawTools(res, P) {
    const box = P.el('dtools'); if (!box) return;
    const ks = kindsOf(res);
    if (!res.items.length || !ks.length) { box.innerHTML = ''; return; }
    const cnt = (k) => res.items.filter((it) => it.kind === k).length;
    box.innerHTML = `<div class="seg" role="group" aria-label="一覧のまとめ方">${[['no', '番号順'], ['head', '見出しごと'], ['kind', '種別ごと']].map(([v, l]) => `<button type="button" data-g="${v}" aria-pressed="${P.group === v}">${l}</button>`).join('')}</div>
      <div class="kf" role="group" aria-label="種別で絞り込む">${ks.map((k) => `<button type="button" data-k="${esc(k)}" aria-pressed="${!P.kindOff.has(k)}">${esc(k)}<span>${cnt(k)}</span></button>`).join('')}</div>`;
    box.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { P.group = b.dataset.g; drawTools(res, P); drawList(res, P); });
    box.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
      const k = b.dataset.k;
      if (P.kindOff.has(k)) P.kindOff.delete(k); else if (P.kindOff.size < ks.length - 1) P.kindOff.add(k);   // 全部は外さない
      drawTools(res, P); drawList(res, P); drawTable(res, P);
    });
  }
  function drawList(res, P) {
    const groups = listGroups(res, P), shown = groups.reduce((n, g) => n + g.items.length, 0);
    const off = res.items.length - shown;
    ui.renderList(P, P.el('dlist'), groups.flatMap((g) => g.items), { empty: res.items.length ? '選んだ種別の変更はありません' : '違いは見つかりませんでした', groups: P.group === 'no' ? null : groups, rowHtml: (it) => rowHtml(it, P) });
    if (off > 0) P.el('dlist').insertAdjacentHTML('afterbegin', `<div class="offnote">${off}件は種別の絞り込みで隠しています</div>`);
  }
  function excerpt(it, P) {
    if (it.t === 'chg') { const r = P.res.rows[it.row]; const segs = (r && r.segs) || Z.diffText(it.old, it.neu); return Z.segsExcerpt(segs, 10, 2); }
    if (it.t === 'ins') return `<ins>${esc(Z.clip(it.neu.replace(/\s+/g, ' '), 60))}</ins>`;
    if (it.t === 'del') return `<del>${esc(Z.clip(it.old.replace(/\s+/g, ' '), 60))}</del>`;
    return esc(Z.clip((it.neu || it.old).replace(/\s+/g, ' '), 60));
  }
  function rowHtml(it, P) {
    return `${it.kind ? `<span class="kb">${esc(it.kind)}</span> ` : ''}
      ${it.gist ? `<span class="gist">${esc(it.gist)}</span>` : ''}
      <span class="wh hl2">${esc(it.where)}${it.head ? `　${esc(ui.headText(it))}` : ''}</span>
      <span class="sum">${it.memo ? `<span class="memo">${esc(it.memo)}</span>` : ''}<span class="ex">${excerpt(it, P)}</span></span>`;
  }
  function scrollInto(box, el) {
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < b.top + 30 || r.bottom > b.bottom) box.scrollTop += r.top - b.top - box.clientHeight / 3;
  }
  function blockHtml(blk) {
    if (!blk) return '';
    const lc = blk.page ? `p.${blk.page}` : blk.loc;
    return `<span class="lc">${esc(lc)}${blk.section && blk.kind !== 'h' && !blk.page ? '・' + esc(Z.clip(blk.section, 24)) : ''}</span>`;
  }
  // ---------- 版5.40：現改比較表と見え消し（Wordだけ。比べた結果は同じで、見せ方だけが違う） ----------
  const WO = () => Z.wordOut;
  function drawWord(res, P) {
    const W = WO(), A = P.models.a.blocks, B = P.models.b.blocks, opt = P.lastOpt || {};
    if (!P.wo) P.wo = { E: W.entries(res, A, B, opt) };
    const box = P.el('tdiff'), tools = P.el('wotools'), ptool = P.el('ptool');
    if (ptool) { ptool.hidden = false; ptool.classList.add('wo-on'); }
    const base = Z.baseName(P.files.b.name);
    if (P.woTitle == null) P.woTitle = `【${base}】　現改比較表`;
    const kt = P.wv === 'kt';
    const G2 = kt ? W.group(P.woFull ? P.wo.E : W.fold(P.wo.E)) : null;
    tools.innerHTML = (kt ? `<label class="wo-title">表題 <input type="text" data-wo="title" value="${esc(P.woTitle)}"></label><label class="chk"><input type="checkbox" data-wo="full" ${P.woFull ? 'checked' : ''}> 変わらない条も全文で出す</label>` : '<span class="wo-note">改正後の文書に、消した文字（橙の取り消し線）と足した文字（赤）を書き込んだ形です</span>')
      + `<span class="sp"></span><button class="ghost" data-wo="docx">Wordで保存（.docx）</button><button class="ghost" data-wo="pdf">PDFで保存</button>`;
    box.classList.add('wo');
    box.innerHTML = kt ? W.kaiseiHtml(G2, P) : W.miekeshiHtml(P.wo.E, P);
    const legend = `<div class="wo-legend"><span class="wo-ins">足した文字</span><span class="wo-del">消した文字</span>${kt ? '<span>記事の欄はここに書けます（保存したWord・PDFにも入ります）</span>' : ''}</div>`;
    box.insertAdjacentHTML('afterbegin', legend);
    tools.querySelector('[data-wo="title"]') && (tools.querySelector('[data-wo="title"]').oninput = (e) => { P.woTitle = e.target.value; });
    tools.querySelector('[data-wo="full"]') && (tools.querySelector('[data-wo="full"]').onchange = (e) => { P.woFull = e.target.checked; drawWord(res, P); });
    box.querySelectorAll('[data-kj]').forEach((td) => td.oninput = () => { P.kiji[td.dataset.kj] = td.innerText.replace(/\n$/, ''); });
    box.querySelectorAll('[data-item]').forEach((el) => el.onclick = (ev) => { if (ev.target.closest('[data-kj]')) return; const it = res.items.find((x) => String(x.no) === el.dataset.item); if (it) ui.select(P, it, 'table'); });
    const name = (what, ext) => `${what}_${Z.baseName(P.files.a.name)}_vs_${base}.${ext}`;
    const busy = async (btn, f) => { const t = btn.textContent; btn.disabled = true; btn.textContent = 'つくっています…'; try { await f(); } catch (e) { P.showErr ? P.showErr(e.user ? e.message : `保存できませんでした（${e.message}）`) : alert(e.message); } finally { btn.disabled = false; btn.textContent = t; } };
    tools.querySelector('[data-wo="docx"]').onclick = (e) => busy(e.target, async () => {
      if (kt) ui.download(new Blob([W.kaiseiDocx(G2, P, P.woTitle)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), name('現改比較表', 'docx'));
      else { const r = W.miekeshiDocx(res, P.models.a, P.models.b, opt); P.woNotes = r.notes; showNotes(P); ui.download(new Blob([r.bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), name('見え消し', 'docx')); }
    });
    tools.querySelector('[data-wo="pdf"]').onclick = (e) => busy(e.target, async () => {
      if (kt) ui.download(new Blob([await W.kaiseiPdf(G2, P, P.woTitle)], { type: 'application/pdf' }), name('現改比較表', 'pdf'));
      else { if (!P.woNotes) P.woNotes = W.miekeshiDocx(res, P.models.a, P.models.b, opt).notes; showNotes(P); ui.download(new Blob([await W.miekeshiPdf(P.wo.E, P, P.woNotes)], { type: 'application/pdf' }), name('見え消し', 'pdf')); }
    });
    if (!kt && !P.woNotes) { try { P.woNotes = W.miekeshiDocx(res, P.models.a, P.models.b, opt).notes; } catch (e) { P.woNotes = []; } }
    showNotes(P);
  }
  function showNotes(P) {
    const box = P.el('tdiff'); const old = box.querySelector('.wo-notes'); if (old) old.remove();
    if (P.wv !== 'mk' || !P.woNotes || !P.woNotes.length) return;
    box.insertAdjacentHTML('afterbegin', `<div class="wo-notes"><b>見え消しについてのお知らせが ${P.woNotes.length} 件あります。</b>保存したWord・PDFの最後にも同じことを書きます。<ul>${P.woNotes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`);
  }
  function drawTable(res, P) {
    if (P.cfg.mode === 'word') { const box = P.el('tdiff'); if (P.wv && P.wv !== 'para') return drawWord(res, P); box.classList.remove('wo'); const pt = P.el('ptool'); if (pt) { pt.hidden = false; pt.classList.remove('wo-on'); } const t = P.el('wotools'); if (t) t.innerHTML = ''; }
    const A = P.models.a.blocks, B = P.models.b.blocks;
    const only = P.q('[data-v="only"]').checked && !P.expanded.has('all');
    const rows = res.rows, n = rows.length;
    // 表示する行：変更の行と、その前後1行
    const show = new Uint8Array(n);
    const off = (r) => r.item && r.item.kind && P.kindOff && P.kindOff.has(r.item.kind);
    rows.forEach((r, k) => { if ((r.t !== 'eq' && r.t !== 'seg' && !off(r)) || !only) { show[k] = 1; if (k > 0) show[k - 1] = 1; if (k < n - 1) show[k + 1] = 1; } });
    const out = [];
    let k = 0;
    while (k < n) {
      if (!show[k] && !P.expanded.has(k)) {
        const s = k; while (k < n && !show[k] && !P.expanded.has(k)) k++;
        out.push(`<tr class="fold" data-fold="${s}-${k}"><td colspan="3">⋯ 変更のない段落 ${k - s} 個（クリックで表示）</td></tr>`);
        continue;
      }
      // 段落のかけらをまとめた行（版5.15）は、まとめた文で表示する
      const r = rows[k], a = r.oa || (r.a >= 0 ? A[r.a] : null), b = r.ob || (r.b >= 0 ? B[r.b] : null), it = r.item;
      const cls = r.t === 'eq' || r.t === 'seg' ? '' : `x t-${r.t}`;
      const hd = (blk) => (blk && blk.kind === 'h' ? ' hd' : '');
      let o = '', nn = '';
      if (r.t === 'chg') { o = Z.segsHtml(r.segs, 'old'); nn = Z.segsHtml(r.segs, 'new'); }
      else { o = a ? esc(a.text) : ''; nn = b ? esc(b.text) : ''; }
      if (r.t === 'seg') nn = `<span class="mvn">段落の区切りだけが違います（中身は同じ）</span>${nn}`;
      if (r.t === 'mov') {
        if (a) o = `<span class="mvn">↓ 移動しました（新版の${esc(blkPlace(B[r.moveTo]))}へ）</span>${o}`;
        if (b) nn = `<span class="mvn">↑ 移動してきました（旧版の${esc(blkPlace(A[r.moveFrom]))}から）</span>${nn}`;
      }
      if (it && it.gist !== undefined && cls) out.push(`<tr class="gh t-${r.t}" data-gh="${it.no}"><td></td><td colspan="2">${it.kind ? `<span class="kb">${esc(it.kind)}</span>` : ''}<span class="hp">${esc(ui.headText(it, r.t === 'mov' && a && !b))}</span>${it.gist ? `<b>${esc(it.gist)}</b>` : ''}</td></tr>`);
      out.push(`<tr class="${cls}" ${it ? `data-item="${it.no}"` : ''}>
        <td class="no">${it ? `<b>${it.no}</b>` : ''}</td>
        <td class="o${a ? '' : ' empty'}${hd(a)}">${a ? blockHtml(a) + o : ''}</td>
        <td class="n${b ? '' : ' empty'}${hd(b)}">${b ? blockHtml(b) + nn : ''}</td></tr>`);
      k++;
    }
    const box = P.el('tdiff');
    const st = box.scrollTop;
    box.innerHTML = `<table><colgroup><col style="width:46px"><col><col></colgroup><thead><tr><th></th><th class="o">旧版：${esc(P.files.a.name)}</th><th class="n">新版：${esc(P.files.b.name)}</th></tr></thead><tbody>${out.join('') || '<tr><td colspan="3" class="empty">内容がありません</td></tr>'}</tbody></table>`;
    box.scrollTop = st;
    box.querySelectorAll('tr.fold').forEach((tr) => tr.onclick = () => { const [s, e] = tr.dataset.fold.split('-').map(Number); for (let i = s; i < e; i++) P.expanded.add(i); drawTable(res, P); });
    box.querySelectorAll('tr[data-item], tr[data-gh]').forEach((tr) => tr.onclick = () => { const it = res.items.find((x) => String(x.no) === (tr.dataset.item || tr.dataset.gh)); if (it) ui.select(P, it, 'table'); });
    if (P.sel) { const tr = box.querySelector(`tr[data-item="${P.sel.no}"]`); if (tr) tr.classList.add('cur'); }
  }
  const blkPlace = (b) => (b ? (b.page ? `p.${b.page}` : b.loc) : '');

  // ---------- 原本のページ（PDF）に、選んだ段落の場所を示す ----------
  async function showOrigin(it, P) {
    const box = P.el('origin'); if (!box) return;
    const want = P.q('[data-v="origin"]').checked;
    box.classList.toggle('on', want);
    if (!want) return;
    const A = P.models.a.blocks, B = P.models.b.blocks;
    const ba = it.oa || (it.a >= 0 ? A[it.a] : null), bb = it.ob || (it.b >= 0 ? B[it.b] : null);
    const token = (P.originToken = (P.originToken || 0) + 1);
    await Promise.all([[ba, P.models.a, 'opgO', 'opo'], [bb, P.models.b, 'opgN', 'opn']].map(async ([blk, model, el, lab]) => {
      const pg = P.el(el);
      if (!blk) { pg.innerHTML = `<div class="omsg">${el === 'opgO' ? '旧版にはありません（追加された段落）' : '新版にはありません（削除された段落）'}</div>`; P.el(lab).textContent = ''; return; }
      const pagesOf = [...new Set(blk.boxes.map((x) => x.page))];
      P.el(lab).textContent = pagesOf.length > 1 ? `${pagesOf[0]}〜${pagesOf[pagesOf.length - 1]} ページ目（${blk.page} ページ目を表示）` : `${blk.page} ページ目`;
      const w = Math.min(1600, Math.max(500, pg.clientWidth || 600) * (window.devicePixelRatio || 1));
      const key = `${blk.page}@${Math.round(w)}`;
      model.cache = model.cache || new Map();
      let cv = model.cache.get(key);
      if (!cv) { pg.innerHTML = '<div class="omsg">描画中…</div>'; cv = await Z.pdfRender(model.doc, blk.page, w); model.cache.set(key, cv); if (model.cache.size > 8) model.cache.delete(model.cache.keys().next().value); }
      if (token !== P.originToken) return;
      pg.innerHTML = ''; const img = document.createElement('canvas'); img.width = cv.width; img.height = cv.height; img.getContext('2d').drawImage(cv, 0, 0); pg.appendChild(img);
      const pw = cv.pw, ph = cv.ph;
      let first = null;
      for (const bx of blk.boxes.filter((x) => x.page === blk.page)) {
        const d = document.createElement('div'); d.className = 'hl';
        d.style.left = `${(bx.x / pw) * 100}%`; d.style.top = `${(bx.y / ph) * 100}%`; d.style.width = `${(bx.w / pw) * 100}%`; d.style.height = `${(bx.h / ph) * 100}%`;
        pg.appendChild(d); if (!first) first = d;
      }
      if (first) { const t = first.offsetTop - pg.clientHeight / 3; pg.scrollTop = Math.max(0, t); }
    }));
  }

  // ---------- 文章のPDF ----------
  Z.modes = Z.modes || {};
  Z.modes.pdftext = {
    mode: 'pdftext', accept: '.pdf',
    lead: '規程・仕様書・報告書など文字が中心のPDFを、段落ごとに左右に並べて比べます。<b style="color:var(--changed)">書き換え</b>は文字単位で<b style="color:var(--removed)">消えた文字＝赤</b>・<b style="color:var(--added)">増えた文字＝青</b>、段落の<b style="color:var(--added)">追加</b>・<b style="color:var(--removed)">削除</b>・<b style="color:#0a8f6a">移動</b>も示します。',
    good: ['WordやExcelから出力したPDF（文字の情報が入っているもの）', '条文や段落の<b>追加・削除・書き換え</b>を、文字単位で', '段落が<b>増えて後ろがずれても</b>、同じ段落どうしを合わせて比べる', '<b>表</b>（罫線の無い表も）は1行ずつ（セルをまとめて）比べ、ページをまたぐ段落・表の行もつなげる', '<b>2段組み</b>のページは、左の段→右の段の順に読む', 'ページの頭と末尾の<b>ヘッダー・フッター・ページ番号</b>は自動で除く', '選んだ変更の場所を、<b>原本のページ</b>の上で示す'],
    weak: ['<b>紙をスキャンしたPDF</b>（文字の情報がない）は比べられません。図面としての比較を使ってください', '3段以上の段組み、段の間がとても狭い段組み、図の横に文字を回り込ませたページは、読む順番がずれて「書き換え」が増えることがあります', '文字の色・太さ・大きさだけの変更は拾いません', '図や写真の違いは見ません（見た目の違いは「スライドのPDF」か「図面」で）'],
    options: TEXT_OPTS.concat([
      { id: 'skipHf', label: 'ヘッダー・フッター・ページ番号を除く', def: true },
      { id: 'unit', type: 'select', label: '比べる単位', def: 'para', choices: [['para', '段落ごと（おすすめ）'], ['line', '行ごと']] },
    ]),
    async load(file, u8, P) {
      const doc = await Z.pdfOpen(u8);
      const pages = await Z.pdfPagesText(doc, (i, n) => P.progress(`「${file.name}」の文字を読んでいます… ${i} / ${n} ページ`, (i / n) * 100));
      P.el('prog').classList.remove('on');
      const chars = pages.reduce((s, p) => s + p.items.reduce((t, x) => t + x.str.trim().length, 0), 0);
      if (chars < 20 * pages.length && chars < 200) {
        throw Z.userError(`「${file.name}」には文字の情報がほとんどありません（紙をスキャンしたPDFの可能性があります）。トップに戻って「図面（PDF・DXF）」で見た目を比べてください。`);
      }
      return { doc, pages, infoText: `${pages.length} ページ・約 ${chars.toLocaleString()} 文字` };
    },
    async compare(a, b, o, P) {
      a.blocksRes = Z.pdfBlocks(a.pages, { skipHf: o.skipHf, unit: o.unit === 'line' ? 'line' : 'para' });
      b.blocksRes = Z.pdfBlocks(b.pages, { skipHf: o.skipHf, unit: o.unit === 'line' ? 'line' : 'para' });
      a.blocks = a.blocksRes.blocks; b.blocks = b.blocksRes.blocks;
      await P.progress('段落どうしを合わせています…', 50);
      const res = Z.compareBlocks(a.blocks, b.blocks, { ...o, reseg: true });
      Z.annotate(res, a.blocks, b.blocks, 'pdftext');   // 版5.17：種別・直前の見出し・一言（表示だけ。件数・CSV は変えない）
      const warn = [];
      const hfA = a.blocksRes.hidden - (a.blocksRes.repHead || 0), hfB = b.blocksRes.hidden - (b.blocksRes.repHead || 0);
      if (o.skipHf && (hfA || hfB)) warn.push(`ヘッダー・フッター・ページ番号と思われる行（旧版 ${hfA} 行・新版 ${hfB} 行）は比べていません。それらも比べたいときは「ヘッダー・フッター・ページ番号を除く」を外してください。`);
      // 版5.18：ページごとに繰り返した表の見出し行
      if (a.blocksRes.repHead || b.blocksRes.repHead) warn.push(`ページの頭で繰り返した表の見出し行（旧版 ${a.blocksRes.repHead || 0} 行・新版 ${b.blocksRes.repHead || 0} 行）は、2回目からは比べていません（最初の見出し行は比べています）。`);
      if (res.regrouped > 0) warn.push(`段落の区切り方だけが違う所や、1つの変更が段落のかけらに分かれた所は、まとめて1件にしています（まとめる前より ${res.regrouped} 件少なくなっています）。`);
      if (warn.length) P.showWarn(warn.join(' '));
      return res;
    },
    stats, view,
  };

  // ---------- Word ----------
  Z.modes.word = {
    mode: 'word', accept: '.docx,.docm',
    lead: 'Wordの文書を段落ごとに左右に並べて比べます。<b style="color:var(--changed)">書き換え</b>は文字単位で<b style="color:var(--removed)">消えた文字＝赤</b>・<b style="color:var(--added)">増えた文字＝青</b>、段落や表の行の<b style="color:var(--added)">追加</b>・<b style="color:var(--removed)">削除</b>・<b style="color:#0a8f6a">移動</b>も示します。どの見出しの中の変更かも分かります。',
    good: ['本文の段落・見出し・<b>表のセル</b>の文字の違い', '段落が<b>増えて後ろがずれても</b>、同じ段落どうしを合わせて比べる', 'テキストボックス・ヘッダー・フッター・脚注の文字', '貼り付けた<b>画像の差し替え</b>（どの画像が変わったか）'],
    weak: ['文字の色・太さ・フォント・行間などの<b>書式だけの変更</b>は拾いません', '自動の<b>段落番号</b>（1. 2. …）は比べません（番号のずれで全部が変わったと出ないように）', '<b>変更履歴</b>は「すべて反映した後」の文章で比べます', '古い形式（.doc）は読めません。Wordで .docx に保存し直してください'],
    options: TEXT_OPTS,
    async load(file, u8) {
      const d = Z.parseDocx(u8);
      if (!d.blocks.length) throw Z.userError(`「${file.name}」には文字が見つかりませんでした。`);
      return { ...d, u8, docInfo: Z.wordOut ? Z.wordOut.docInfo(d) : null, infoText: `段落 ${d.info.paragraphs} ・表 ${d.info.tables} ・画像 ${d.info.images}${d.info.tracked ? '・変更履歴あり（反映後の文章で比べます）' : ''}` };
    },
    async compare(a, b, o, P) { if (P) { P.lastOpt = { ...o }; P.wo = null; P.woNotes = null; P.kiji = {}; } return Z.annotate(Z.compareBlocks(a.blocks, b.blocks, o), a.blocks, b.blocks, 'word'); },
    stats, view,
  };
})(typeof window !== 'undefined' ? window : globalThis);

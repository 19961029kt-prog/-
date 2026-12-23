// Excel・CSV：シートごと・セルごとの比較画面
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const esc = Z.esc, ui = Z.ui;
  const MAX_ROWS = 4000, CTX = 2;

  const stats = (res) => {
    const c = (f) => res.items.filter(f).length;
    return [
      ['c-chg', c((x) => x.t === 'chg' && x.label !== 'シート名の変更'), 'セルの変更'],
      ['c-ins', c((x) => x.label === '行の追加'), '追加された行'],
      ['c-del', c((x) => x.label === '行の削除'), '削除された行'],
      ['c-mov', c((x) => x.t === 'mov' && !x.reorder), '移動した行'],
      ['c-mov', c((x) => x.reorder), '行を並べ替えた表'],
      ['c-ins', c((x) => x.label === '列の追加'), '追加された列'],
      ['c-del', c((x) => x.label === '列の削除'), '削除された列'],
      ['', c((x) => /^シートの(追加|削除)$/.test(x.label)), 'シートの追加・削除'],
      ['', c((x) => x.label === 'シート名の変更'), 'シート名の変更'],  // 版5.32
    ].filter((x) => x[1] || x[0] === 'c-chg');
  };
  const ST = { same: ['', '変更なし'], changed: ['chg', ''], added: ['ins', '追加'], removed: ['del', '削除'], renamed: ['mov', '名前の変更'] };

  const view = {
    order: (P) => P.res.items,
    render(res, P) {
      const body = P.el('body');
      body.innerHTML = `
        <div class="stabs" data-el="stabs"></div>
        <div class="toolbar">
          <label class="chk"><input type="checkbox" data-v="only" checked> 変更のある行だけ表示（前後${CTX}行つき）</label>
          <span class="sp"></span>
          <button class="ghost" data-v="prev">◀ 前の変更</button><button class="ghost" data-v="next">次の変更 ▶</button>
        </div>
        <div class="dlayout">
          <div><div class="gridwrap" data-el="grid"></div><div class="fnote" data-el="gnote"></div></div>
          ${ui.sideHtml()}
        </div>`;
      body.querySelector('[data-v="only"]').onchange = () => drawSheet(P);
      body.querySelector('[data-v="prev"]').onclick = () => ui.step(P, -1);
      body.querySelector('[data-v="next"]').onclick = () => ui.step(P, 1);
      const first = res.sheets.findIndex((s) => s.status !== 'same');
      P.cur = first < 0 ? 0 : first;
      drawTabs(P); drawSheet(P);
      ui.updateProgress(P);
    },
    focus(it, P) {
      const si = P.res.sheets.findIndex((s) => s.items.includes(it));
      if (si !== P.cur) { P.cur = si; drawTabs(P); drawSheet(P); }
      const g = P.el('grid');
      g.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
      let el = it.ci >= 0 && it.ri >= 0 ? g.querySelector(`td[data-c="${it.ri},${it.ci}"]`) : it.ri >= 0 ? g.querySelector(`tr[data-r="${it.ri}"]`) : g.querySelector(`th[data-col="${it.ci}"]`);
      if (!el && it.ri >= 0) { P.showAll = true; drawSheet(P); el = g.querySelector(`td[data-c="${it.ri},${it.ci}"]`) || g.querySelector(`tr[data-r="${it.ri}"]`); }
      if (el) {
        el.classList.add('sel');
        const tr = el.closest('tr'); if (tr) { tr.classList.remove('flash'); void tr.offsetWidth; tr.classList.add('flash'); }
        const b = g.getBoundingClientRect(), r = el.getBoundingClientRect();
        if (r.top < b.top + 30 || r.bottom > b.bottom) g.scrollTop += r.top - b.top - g.clientHeight / 3;
        if (r.left < b.left + 60 || r.right > b.right) g.scrollLeft += r.left - b.left - g.clientWidth / 3;
      }
    },
  };
  function drawTabs(P) {
    const box = P.el('stabs');
    box.innerHTML = P.res.sheets.map((s, i) => {
      const [cls, lab] = ST[s.status];
      const n = s.items.length;
      return `<button class="stab st-${s.status} ${i === P.cur ? 'cur' : ''}" data-i="${i}">${esc(s.name)}${s.renamed ? `<small>（旧：${esc(s.oldName)}）</small>` : ''}${s.a && s.a.hidden || s.b && s.b.hidden ? '<small>（非表示）</small>' : ''} <span class="chip ${cls}">${s.status === 'changed' ? n : lab}</span></button>`;
    }).join('');
    box.querySelectorAll('.stab').forEach((b) => b.onclick = () => { P.cur = +b.dataset.i; P.showAll = false; drawTabs(P); drawSheet(P); });
  }
  const isNum = (v) => v !== '' && v != null && !isNaN(Number(String(v).replace(/,/g, '')));
  function drawSheet(P) {
    const s = P.res.sheets[P.cur];
    const grid = P.el('grid'), note = P.el('gnote');
    ui.renderList(P, P.el('dlist'), s.items, { empty: 'このシートに違いはありません' });
    if (P.sel && !s.items.includes(P.sel)) { P.sel = null; ui.renderSel(P); }
    if (s.status === 'added' || s.status === 'removed') {
      const sh = s.a || s.b, side = s.a ? 'del' : 'ins';
      const n = Math.min(sh.nRows, 200);
      let h = `<table class="grid"><thead><tr><th class="rh"></th>${Array.from({ length: sh.nCols }, (_, c) => `<th>${Z.colName(c)}</th>`).join('')}</tr></thead><tbody>`;
      for (let r = 0; r < n; r++) {
        h += `<tr class="r-${side}"><th class="rh">${r + 1}</th>`;
        for (let c = 0; c < sh.nCols; c++) { const x = sh.cells.get(r + ',' + c); h += `<td class="${x && isNum(x.v) ? 'num' : ''}">${x ? esc(x.v) : ''}</td>`; }
        h += '</tr>';
      }
      grid.innerHTML = sh.nRows ? h + '</tbody></table>' : `<div class="sheetmsg">${s.a ? 'このシートは新版では削除されています' : 'このシートは新版で追加されました'}（セルはありません）</div>`;
      note.textContent = `${s.a ? '旧版だけにあるシートです（新版では削除）' : '新版で追加されたシートです'}。${sh.nRows > n ? `先頭の ${n} 行だけ表示しています。` : ''}`;
      return;
    }
    const only = P.q('[data-v="only"]').checked && !P.showAll;
    const rows = s.rows, n = rows.length;
    const has = new Uint8Array(n);
    for (const it of s.items) if (it.ri >= 0) has[it.ri] = 1;
    const colChanged = s.cols.some((c) => c.o < 0 || c.n < 0);
    const show = new Uint8Array(n);
    for (let k = 0; k < n; k++) if (!only || has[k] || colChanged) for (let d = -CTX; d <= CTX; d++) if (k + d >= 0 && k + d < n) show[k + d] = 1;
    if (!only) show.fill(1);
    if (colChanged && only) { // 列が増減したときは、先頭の数行（見出し）も出す
      for (let k = 0; k < Math.min(n, 3); k++) show[k] = 1;
    }
    const head = s.cols.map((c, ci) => {
      const lab = c.o >= 0 && c.n >= 0 ? (c.o === c.n ? Z.colName(c.n) : `${Z.colName(c.o)}→${Z.colName(c.n)}`) : c.o >= 0 ? `旧${Z.colName(c.o)}` : `新${Z.colName(c.n)}`;
      return `<th data-col="${ci}" class="${c.o < 0 ? 'k-ins' : c.n < 0 ? 'k-del' : ''}">${lab}</th>`;
    }).join('');
    let out = '', shown = 0, k = 0, cut = false;
    while (k < n) {
      if (!show[k]) { const st = k; while (k < n && !show[k]) k++; out += `<tr class="gap"><td colspan="${s.cols.length + 1}">⋯ 変更のない ${k - st} 行 ⋯</td></tr>`; continue; }
      if (shown >= MAX_ROWS) { cut = true; break; }
      const r = rows[k];
      const rl = r.t === 'ins' ? `新${r.b + 1}` : r.t === 'del' ? `旧${r.a + 1}` : r.t === 'mov' ? (r.a >= 0 ? `旧${r.a + 1}` : `新${r.b + 1}`) : r.a === r.b ? `${r.b + 1}` : `${r.a + 1}→${r.b + 1}`;
      const rcls = r.t === 'ins' ? 'r-ins' : r.t === 'del' ? 'r-del' : r.t === 'mov' ? 'r-mov' : '';
      out += `<tr class="${rcls}" data-r="${k}"><th class="rh" title="${r.t === 'mov' ? '移動した行' : ''}">${rl}</th>`;
      s.cols.forEach((c, ci) => {
        const sideA = r.a >= 0 && c.o >= 0 ? s.a.cells.get(r.a + ',' + c.o) : null;
        const sideB = r.b >= 0 && c.n >= 0 ? s.b.cells.get(r.b + ',' + c.n) : null;
        const mk = s.cellMark.get(k + ',' + ci);
        const kc = c.o < 0 ? ' k-ins' : c.n < 0 ? ' k-del' : '';
        if (mk) {
          const tip = `旧：${sideA ? sideA.v + (sideA.f ? '（' + sideA.f + '）' : '') : '（空欄）'}\n新：${sideB ? sideB.v + (sideB.f ? '（' + sideB.f + '）' : '') : '（空欄）'}`;
          out += `<td class="c-chg${kc}${isNum(sideB ? sideB.v : '') ? ' num' : ''}" data-c="${k},${ci}" data-no="${mk.no}" title="${esc(tip)}">${sideA && sideA.v !== '' ? `<span class="ov">${esc(sideA.v)}</span>` : ''}<span class="nv">${sideB ? esc(sideB.v !== '' ? sideB.v : sideB.f) : ''}</span></td>`;
        } else {
          const x = r.t === 'del' || (r.t === 'mov' && r.a >= 0) || c.n < 0 ? sideA : sideB || sideA;
          out += `<td class="${kc.trim()}${x && isNum(x.v) ? ' num' : ''}"${x && x.f ? ` title="${esc(x.f)}"` : ''}>${x ? (x.v !== '' ? esc(x.v) : `<span style="color:var(--muted)">${esc(x.f)}</span>`) : ''}</td>`;
        }
      });
      out += '</tr>'; shown++; k++;
    }
    grid.innerHTML = `<table class="grid"><thead><tr><th class="rh"></th>${head}</tr></thead><tbody>${out}</tbody></table>`;
    grid.querySelectorAll('td[data-no]').forEach((td) => td.onclick = () => { const it = s.items.find((x) => String(x.no) === td.dataset.no); if (it) ui.select(P, it, 'grid'); });
    grid.querySelectorAll('tr[data-r]').forEach((tr) => { const r = rows[+tr.dataset.r]; if (r.item) tr.querySelector('th').onclick = () => ui.select(P, r.item, 'grid'); });
    note.innerHTML = `<b style="color:var(--box)">オレンジのセル</b>＝値か数式が変わったセル（<s>旧の値</s> → 新の値）。<b style="color:var(--added)">青の行・列</b>＝追加、<b style="color:var(--removed)">赤の行・列</b>＝削除、<b style="color:#0a8f6a">緑の行</b>＝移動。行番号・列名の「4→5」は旧版の4行目が新版では5行目になったことを表します。${cut ? `<br>表示は ${MAX_ROWS} 行までです。残りは右の一覧から選ぶと表示します。` : ''}`;
    if (P.sel) view.focus(P.sel, P);
  }

  Z.modes = Z.modes || {};
  Z.modes.excel = {
    mode: 'excel', accept: '.xlsx,.xlsm,.csv',
    lead: 'Excelのブック（またはCSV）を、シートごと・セルごとに比べます。<b>行や列の挿入・削除があっても</b>ずれを合わせ、<b>値</b>と<b>数式</b>が変わったセルを示します。',
    good: ['<b>行・列が増えた・減った</b>表でも、同じ行どうしを合わせて比べる', 'セルの<b>値</b>の変更と<b>数式</b>の変更を分けて示す（行がずれただけの数式は「同じ」とみなす）', 'シートの<b>追加・削除・名前の変更</b>', '行の<b>並べ替え</b>（移動）、CSV（Shift_JIS も可）'],
    weak: ['色・罫線・書式・列の幅などの<b>見た目だけの変更</b>は拾いません', 'グラフ・図形・画像・コメントは比べません', '数式の<b>計算結果</b>は、ファイルに保存されている値で比べます（Excelで保存し直すと最新になります）', '古い形式（.xls）は読めません。Excelで .xlsx に保存し直してください'],
    options: [
      { id: 'formulas', label: '数式も比べる', def: true },
      { id: 'alignCols', label: '列の挿入・削除を合わせる', def: true },
      { id: 'ws', label: '空白の違いは無視', def: true },
      { id: 'width', label: '全角・半角の違いは無視', def: false },
    ],
    async load(file, u8) {
      const d = Z.parseXlsx(u8, file.name);
      const cells = d.sheets.reduce((s, x) => s + x.cells.size, 0);
      return { ...d, infoText: d.csv ? `CSV・${d.sheets[0].nRows} 行` : `${d.sheets.length} シート・${cells.toLocaleString()} セル` };
    },
    async compare(a, b, o, P) {
      await P.progress('行と列を合わせています…', 30);
      return Z.compareBooks(a, b, { ...o, alignRows: true });
    },
    stats, view,
    csvExtraHead: ['シート'], csvExtra: (it) => [it.sheet],
  };
})(typeof window !== 'undefined' ? window : globalThis);

// 画面の共通部品：種類の一覧、比較画面のひな形、変更の一覧・確認済み・メモ、保存（CSV・レポート）
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const esc = Z.esc;
  const ui = Z.ui = {};

  // ---------- アイコン（線で描いた簡単なもの） ----------
  const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  ui.ICON = {
    drawing: svg('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 15h18M14 15v5M7 8h6M7 11h3"/><path d="M16 8l2 2-2 2"/>'),
    pdftext: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 11h6M9 14h6M9 17h4"/>'),
    pdfslides: svg('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="M7 12l3-3 2 2 4-4"/>'),
    word: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M8.5 11l1.3 6 1.7-4.5 1.7 4.5 1.3-6"/>'),
    excel: svg('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 9h16M4 14h16M10 4v16"/>'),
    ppt: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9.5 18v-7h2.5a2 2 0 0 1 0 4h-2.5"/>'),
    home: svg('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>'),
  };
  ui.MODES = [
    { id: 'drawing', title: '図面（PDF・DXF）', short: '図面', when: 'CADから出した図面PDF・スキャン図面・CADの図面データ（DXF）。線や文字の追加・削除を、色を付けて重ねて見ます。', exts: ['.pdf', '.dxf'] },
    { id: 'pdftext', title: '文章のPDF', short: '文章PDF', when: '規程・仕様書・報告書など、文字が中心のPDF。文の追加・削除・書き換えを左右に並べて見ます。', exts: ['.pdf'] },
    { id: 'pdfslides', title: 'スライドのPDF', short: 'スライドPDF', when: '説明資料や会議資料をPDFにしたもの。ページの増減や入れ替えを合わせ、文字と見た目の違いを示します。', exts: ['.pdf'] },
    { id: 'word', title: 'Word', short: 'Word', when: '規程・手順書・報告書などのWord文書。段落と表の文字の違いを、どの見出しの中かと合わせて示します。', exts: ['.docx', '.docm'] },
    { id: 'excel', title: 'Excel', short: 'Excel', when: '集計表・台帳・数量表など。行や列が増えてもずれを合わせ、セルの値と数式の違いを示します。', exts: ['.xlsx', '.xlsm', '.csv'] },
    { id: 'ppt', title: 'PowerPoint', short: 'PowerPoint', when: '説明資料のPowerPoint。スライドの増減・並び替えを合わせ、文字・図形・画像の違いを示します。', exts: ['.pptx', '.pptm'] },
  ];
  ui.mode = (id) => ui.MODES.find((m) => m.id === id);
  ui.modeForExt = (ext) => { ext = '.' + ext; if (ext === '.pdf' || ext === '.dxf' || ext === '.dwg') return null; const m = ui.MODES.find((x) => x.exts.includes(ext)); return m ? m.id : undefined; };
  ui.icoHtml = (id, cls) => `<span class="ico c-${id} ${cls || ''}">${ui.ICON[id]}</span>`;

  // ---------- 保存 ----------
  ui.download = (blob, name) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
  ui.stamp = stamp;

  // ---------- 比較画面のひな形（図面以外の5種類） ----------
  // cfg: { mode, lead, good[], weak[], options[], accept, load(file, bytes, ctx), compare(a, b, opts, ctx), view: { render(res, page), focus(item, page) }, stats(res), extraReport(res) }
  ui.buildPage = (root, cfg) => {
    const m = ui.mode(cfg.mode), id = cfg.mode;
    const P = { cfg, id, root, files: { a: null, b: null }, models: { a: null, b: null }, res: null, sel: null, busy: false, review: new Map() };
    const optHtml = (cfg.options || []).map((o) => o.type === 'select'
      ? `<label>${esc(o.label)} <select data-opt="${o.id}">${o.choices.map(([v, t]) => `<option value="${v}"${v === o.def ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${o.hint ? ` <small>${esc(o.hint)}</small>` : ''}</label>`
      : `<label title="${esc(o.hint || '')}"><input type="checkbox" data-opt="${o.id}"${o.def ? ' checked' : ''}> ${esc(o.label)}${o.hint ? ` <small>${esc(o.hint)}</small>` : ''}</label>`).join('');
    root.innerHTML = `
      <button class="backlink" data-act="home">← ファイルの種類を選び直す</button>
      <div class="mhead">${ui.icoHtml(id)}<h1>${esc(m.title)}の比較<small>${esc(m.exts.join(' / '))}</small></h1></div>
      <p class="lead">${cfg.lead}</p>
      <div class="autonote" data-el="auto"></div>
      <div class="privacy">🔒 ファイルはこのPCのブラウザ内だけで処理されます。どこにも送信されません。</div>
      <div class="fit compact">
        <div class="good"><h2>◎ 得意なこと</h2><ul>${cfg.good.map((x) => `<li>${x}</li>`).join('')}</ul></div>
        <div class="weak"><h2>△ 苦手なこと</h2><ul>${cfg.weak.map((x) => `<li>${x}</li>`).join('')}</ul></div>
      </div>
      <section class="card">
        <p class="step-title">① ${esc(m.short)}のファイルを選ぶ</p>
        <div class="files">
          ${['a', 'b'].map((k) => `<label class="drop ${k === 'a' ? 'old' : 'new'}" data-drop="${k}">
            <span class="tag">${k === 'a' ? '旧版（変更前）' : '新版（変更後）'}</span>
            <span class="name" data-name="${k}">クリックして選択、またはここにドロップ</span>
            <span class="name" data-info="${k}"></span>
            <input type="file" accept="${esc(cfg.accept)}" data-file="${k}">
          </label>`).join('')}
        </div>
        <div class="swaprow"><button class="linkbtn" data-act="swap" hidden>⇅ 旧版と新版を入れ替える</button></div>
      </section>
      <section class="card">
        <p class="step-title">② 比べる</p>
        <div class="opts">${optHtml}</div>
        <div class="runrow"><button class="primary" data-act="run" disabled>比較する</button><span class="howto" data-el="hint">旧版と新版の両方を選んでください</span></div>
        <div class="progress" data-el="prog"><div class="bar"><div data-el="bar"></div></div><div class="msg"><span data-el="pmsg"></span></div></div>
        <div class="notice warn" data-el="warn"></div>
        <div class="notice err" data-el="err"></div>
      </section>
      <section class="card dres" data-el="res">
        <div class="summary" data-el="summary"></div>
        <div data-el="body"></div>
        <div class="toolbar" style="margin-top:12px">
          <button class="ghost" data-act="csv">変更箇所一覧を保存 (CSV)</button>
          <button class="ghost" data-act="report" style="font-weight:700">差分レポートを保存 (HTML)</button>
          <button class="ghost" data-act="print">レポートを印刷・PDFに保存</button>
          <span class="howto" style="font-size:13px">確認済みの印とメモも一緒に保存されます</span>
        </div>
      </section>
      <p class="fitnote">比較結果は確認のお手伝いです。最後は必ず人の目で確かめてください。</p>`;
    const q = (s) => root.querySelector(s);
    P.el = (n) => q(`[data-el="${n}"]`);
    P.q = q;
    const opts = () => { const o = {}; root.querySelectorAll('[data-opt]').forEach((e) => { o[e.dataset.opt] = e.type === 'checkbox' ? e.checked : e.value; }); return o; };
    P.opts = opts;

    // ファイル
    const setInfo = (k, msg) => { q(`[data-info="${k}"]`).textContent = msg || ''; };
    P.setFile = async (k, file) => {
      hideNotices();
      const ext = Z.extOf(file.name);
      // 古い形式（.doc・.xls・.ppt）は、保存し直しを案内する
      const OLD = { doc: ['Word', '.docx', 'Word 文書 (*.docx)'], xls: ['Excel', '.xlsx', 'Excel ブック (*.xlsx)'], ppt: ['PowerPoint', '.pptx', 'PowerPoint プレゼンテーション (*.pptx)'] };
      if (OLD[ext]) { const [app, nx, kind] = OLD[ext]; return showErr(`「${file.name}」は古い形式（.${ext}）のため読めません。${app}で開き、「名前を付けて保存」で「${kind}」を選んで ${nx} にしてから選んでください。`); }
      if (!file.size) return showErr(`「${file.name}」は中身が空です（0 バイト）。保存の途中で止まったファイルかもしれません。元のファイルを選び直してください。`);
      if (!cfg.accept.split(',').some((a) => a.trim() === '.' + ext)) {
        const other = ui.modeForExt(ext);
        if (other && other !== id) return showErr(`「${file.name}」は${ui.mode(other).title}のファイルです。`, other, file);
        return showErr(`「${file.name}」はこの画面では比べられません（${m.exts.join('・')} のファイルを選んでください）。`);
      }
      P.files[k] = file; P.models[k] = null;
      // ファイルを替えたら、前の結果は消す（古い結果を見て判断しないように）
      if (P.res) { P.res = null; P.sel = null; P.el('res').classList.remove('on'); }
      refresh();
      const drop = q(`[data-drop="${k}"]`); drop.classList.add('ready');
      q(`[data-name="${k}"]`).textContent = file.name; setInfo(k, '読み込み中…');
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // パスワード付きの Word・Excel・PowerPoint は、中身が暗号化された別の入れ物になっている
        if (bytes[0] === 0xd0 && bytes[1] === 0xcf && /^(docx|docm|xlsx|xlsm|pptx|pptm)$/.test(ext)) throw Z.userError(`「${file.name}」はパスワードで保護されているため読めません。パスワードを外して保存し直したファイルを選んでください。`);
        const model = await cfg.load(file, bytes, P);
        if (P.files[k] !== file) return;
        P.models[k] = model; setInfo(k, model.infoText || '');
      } catch (e) {
        console.error(e); P.files[k] = null; drop.classList.remove('ready'); setInfo(k, '');
        q(`[data-name="${k}"]`).textContent = 'クリックして選択、またはここにドロップ';
        showErr(e && e.user ? (e.message.includes(file.name) ? e.message : `「${file.name}」の${e.message}`) : `「${file.name}」を開けませんでした。ファイルが壊れているか、パスワードで保護されている可能性があります。`);
      }
      refresh();
    };
    root.querySelectorAll('[data-drop]').forEach((drop) => {
      const k = drop.dataset.drop, input = q(`[data-file="${k}"]`);
      input.addEventListener('change', () => { if (input.files[0]) P.setFile(k, input.files[0]); input.value = ''; });
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('over'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault(); drop.classList.remove('over');
        const fs = e.dataTransfer.files;
        if (fs.length >= 2) { P.setFile('a', fs[0]); P.setFile('b', fs[1]); } else if (fs[0]) P.setFile(k, fs[0]);
      });
    });
    function refresh() {
      const ok = P.models.a && P.models.b;
      q('[data-act="run"]').disabled = !ok || P.busy;
      q('[data-act="swap"]').hidden = !(P.files.a || P.files.b);
      P.el('hint').textContent = ok ? '準備ができました' : (P.files.a || P.files.b) && !(P.files.a && P.files.b) ? `${P.files.a ? '新版' : '旧版'}のファイルも選んでください` : (P.files.a && P.files.b ? '読み込み中…' : '旧版と新版の両方を選んでください');
    }
    P.refresh = refresh;
    q('[data-act="swap"]').onclick = () => {
      [P.files.a, P.files.b] = [P.files.b, P.files.a]; [P.models.a, P.models.b] = [P.models.b, P.models.a];
      for (const k of ['a', 'b']) {
        q(`[data-name="${k}"]`).textContent = P.files[k] ? P.files[k].name : 'クリックして選択、またはここにドロップ';
        setInfo(k, P.models[k] ? P.models[k].infoText : '');
        q(`[data-drop="${k}"]`).classList.toggle('ready', !!P.files[k]);
      }
      refresh(); if (P.res) run();
    };
    // 設定を変えたら、結果が出ていれば比べ直す
    root.querySelectorAll('[data-opt]').forEach((e) => e.addEventListener('change', () => { if (P.res && !P.busy) run(); }));

    // 進み具合・お知らせ
    P.progress = async (msg, pct) => {
      P.el('prog').classList.add('on'); P.el('bar').style.width = `${Math.max(0, Math.min(100, pct))}%`; P.el('pmsg').textContent = msg;
      await Z.yieldUi();
    };
    const doneProgress = () => P.el('prog').classList.remove('on');
    function showErr(msg, otherMode, file) {
      const e = P.el('err'); e.innerHTML = esc(msg);
      if (otherMode) {
        const b = document.createElement('button'); b.className = 'ghost'; b.style.marginLeft = '10px';
        b.textContent = `${ui.mode(otherMode).title}の比較に移る`;
        b.onclick = () => Z.shell.go(otherMode, { files: [file] });
        e.appendChild(b);
      }
      e.classList.add('on');
    }
    P.showErr = showErr;
    P.showWarn = (msg) => { const e = P.el('warn'); e.textContent = msg; e.classList.add('on'); };
    function hideNotices() { P.el('warn').classList.remove('on'); P.el('err').classList.remove('on'); }
    P.setAuto = (html) => { const e = P.el('auto'); e.innerHTML = html || ''; e.classList.toggle('on', !!html); };

    // 比べる
    const sig = (it) => [it.sheet || '', it.t, it.label, it.where, it.old, it.neu].join('\u0001');
    async function run() {
      if (P.busy || !P.models.a || !P.models.b) return;
      hideNotices(); P.busy = true; refresh();
      // 確認済みの印とメモは、比べ直しても同じ変更には残す
      if (P.res) for (const it of P.res.items) if (it.ok || it.memo) P.review.set(sig(it), { ok: it.ok, memo: it.memo });
      try {
        await P.progress('比べています…', 5);
        const res = await cfg.compare(P.models.a, P.models.b, opts(), P);
        for (const it of res.items) { const r = P.review.get(sig(it)); if (r) { it.ok = r.ok; it.memo = r.memo; } }
        P.res = res; P.sel = null;
        showResult();
      } catch (e) {
        console.error(e); showErr(e && e.user ? e.message : `比べている途中で問題が起きました（${e && e.message ? e.message : e}）。`);
      } finally { P.busy = false; doneProgress(); refresh(); }
    }
    P.run = run;
    q('[data-act="run"]').onclick = run;
    q('[data-act="home"]').onclick = () => Z.shell.go('home');

    function showResult() {
      const res = P.res;
      const st = cfg.stats(res);
      const total = res.items.length;
      P.el('summary').innerHTML = (total ? st.map(([cls, n, lab]) => `<div class="stat ${cls}"><b>${n}</b><span>${esc(lab)}</span></div>`).join('')
        : `<div class="stat c-none"><b>違いは見つかりませんでした</b><span>${esc(cfg.noneNote || '比べた範囲では、旧版と新版は同じ内容です')}</span></div>`)
        + `<div class="legend" style="margin-left:auto">${esc(P.files.a.name)} → ${esc(P.files.b.name)}</div>`;
      P.el('res').classList.add('on');
      cfg.view.render(res, P);
      P.el('res').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    P.rerender = () => cfg.view.render(P.res, P);

    // 保存
    q('[data-act="csv"]').onclick = () => {
      const rows = [['番号', ...(cfg.csvExtraHead || []), '種類', '場所', '旧版', '新版', '内容', '確認済み', 'メモ']];
      for (const it of P.res.items) rows.push([it.gno || it.no, ...(cfg.csvExtra ? cfg.csvExtra(it) : []), it.label, it.where, csvText(it.old, it.fOld), csvText(it.neu, it.fNew), it.summary || '', it.ok ? '済' : '', it.memo || '']);
      ui.download(new Blob([Z.csv(rows)], { type: 'text/csv' }), `差分_${Z.baseName(P.files.a.name)}_vs_${Z.baseName(P.files.b.name)}.csv`);
    };
    const csvText = (v, f) => (f ? `${v}（${f}）` : v);
    q('[data-act="report"]').onclick = () => ui.download(new Blob([ui.reportHtml(P)], { type: 'text/html' }), `差分レポート_${Z.baseName(P.files.a.name)}_vs_${Z.baseName(P.files.b.name)}_${stamp()}.html`);
    q('[data-act="print"]').onclick = () => {
      const w = window.open('', '_blank');
      if (!w) { ui.download(new Blob([ui.reportHtml(P, true)], { type: 'text/html' }), `差分レポート_${stamp()}.html`); return; }
      w.document.open(); w.document.write(ui.reportHtml(P, true)); w.document.close();
    };
    // n / p キーで次・前の変更へ
    document.addEventListener('keydown', (e) => {
      if (!P.res || !Z.shell || Z.shell.current() !== id || e.ctrlKey || e.metaKey || e.altKey || /input|select|textarea/i.test(e.target.tagName)) return;
      if (e.key === 'n' || e.key === 'j') { ui.step(P, 1); e.preventDefault(); }
      if (e.key === 'p' || e.key === 'k') { ui.step(P, -1); e.preventDefault(); }
    });
    refresh();
    return P;
  };

  // ---------- 変更の一覧（右側）と、選んだ変更の詳しい表示 ----------
  // items：一覧に出す変更。P.sel：選んでいる変更
  // opt.groups：[{ label, items }] で見出しをはさんで並べる（版5.17）。opt.rowHtml(it)：場所の後ろに出す追加の行（種別・一言・旧→新の対照など）
  ui.renderList = (P, box, items, opt) => {
    opt = opt || {};
    if (!items.length) { box.innerHTML = `<div class="empty" style="padding:12px">${esc(opt.empty || '違いはありません')}</div>`; return; }
    const one = (it) => `<tr data-no="${it.no}" class="${it.ok ? 'okrow' : ''} ${P.sel === it ? 'sel' : ''}">
      <td class="ckc"><input type="checkbox" ${it.ok ? 'checked' : ''} title="確認済みにする" aria-label="確認済み"></td>
      <td><span class="chip ${it.t}">${esc(it.label)}</span> <b class="num">#${it.no}</b> ${opt.rowHtml ? opt.rowHtml(it) : `<span class="wh">${esc(it.where)}</span>
        <span class="sum">${it.memo ? `<span class="memo">${esc(it.memo)}</span>` : ''}${sumHtml(it)}</span>`}</td></tr>`;
    // 版5.28：全文を持つ行（消えた・増えたスライド）は、長いとき初めの部分だけ出し、「全文を見る」で開ける
    const sumHtml = (it) => { const s = it.summary || [it.old, it.neu].filter(Boolean).join(' → '); return it.full && s.length > 90 ? `${esc(Z.clip(s, 90))}<details class="full"><summary>全文を見る（${s.length}文字）</summary><span>${esc(s)}</span></details>` : esc(Z.clip(s, 90)); };
    const rows = opt.groups ? opt.groups.map((g) => `<tr class="grp"><td colspan="2">${esc(g.label)}<span>${g.items.length}件</span></td></tr>${g.items.map(one).join('')}`).join('') : items.map(one).join('');
    box.innerHTML = `<table><tbody>${rows}</tbody></table>`;
    box.querySelectorAll('tr[data-no]').forEach((tr) => {
      const it = items.find((x) => String(x.no) === tr.dataset.no);
      tr.querySelector('input').onclick = (e) => { e.stopPropagation(); it.ok = e.target.checked; tr.classList.toggle('okrow', it.ok); ui.updateProgress(P); if (P.sel === it) ui.renderSel(P); };
      tr.onclick = () => ui.select(P, it, 'list');
    });
  };
  ui.updateProgress = (P) => {
    const box = P.q('[data-el="ckprog"]'); if (!box) return;
    const items = P.res.items, n = items.filter((x) => x.ok).length;
    box.innerHTML = items.length ? `確認済み <b>${n}</b> / ${items.length} 件${n === items.length ? '　✓ すべて確認しました' : ''}` : '';
  };
  ui.select = (P, it, from) => {
    P.sel = it;
    P.q('[data-el="dlist"]') && P.q('[data-el="dlist"]').querySelectorAll('tr[data-no]').forEach((tr) => {
      const on = tr.dataset.no === String(it.no); tr.classList.toggle('sel', on);
      if (on && from !== 'list') tr.scrollIntoView({ block: 'nearest' });
    });
    ui.renderSel(P);
    P.cfg.view.focus(it, P, from);
  };
  ui.step = (P, d) => {
    const items = P.cfg.view.order ? P.cfg.view.order(P) : P.res.items;
    if (!items.length) return;
    const i = items.indexOf(P.sel);
    const k = i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length;
    ui.select(P, items[k], 'step');
  };
  ui.renderSel = (P) => {
    const box = P.q('[data-el="selbox"]'); if (!box) return;
    const it = P.sel; if (!it) { box.innerHTML = ''; return; }
    const segs = it.segs || (it.t === 'chg' && it.old && it.neu && !it.fOld && !it.fNew ? Z.diffText(it.old, it.neu) : null);
    const o = segs ? Z.segsHtml(segs, 'old') : esc(it.old), n = segs ? Z.segsHtml(segs, 'new') : esc(it.neu);
    const fo = it.fOld ? `<br><code>${esc(it.fOld)}</code>` : '', fn = it.fNew ? `<br><code>${esc(it.fNew)}</code>` : '';
    // 版5.17：文書の変更は、種別・直前の見出し（章・節）・一言も示す
    const hd = it.head ? ui.headText(it) : (it.section ? Z.clip(it.section, 30) : '');
    box.innerHTML = `<div><span class="chip ${it.t}">${esc(it.label)}</span> <b>#${it.no}</b> ${it.kind ? `<span class="kb">${esc(it.kind)}</span> ` : ''}${esc(it.where)}${hd ? ` <span class="wh">／${esc(hd)}</span>` : ''}</div>
      ${it.gist ? `<div class="gist">${esc(it.gist)}</div>` : ''}
      ${it.summary && (it.geo || !(it.old || it.neu)) ? `<div style="margin-top:4px">${esc(it.summary)}</div>` : ''}
      ${it.old || it.neu || fo || fn ? `<div class="ov">${it.old || fo ? `<span>旧</span><div class="o">${o}${fo}</div>` : ''}${it.neu || fn ? `<span>新</span><div class="n">${n}${fn}</div>` : ''}</div>` : ''}
      <div class="row2"><label style="display:inline-flex;gap:4px;align-items:center;font-weight:700;cursor:pointer"><input type="checkbox" ${it.ok ? 'checked' : ''}> 確認済み</label>
        <input type="text" list="zdcMemo" maxlength="200" placeholder="メモ（例：改正どおり／要問い合わせ）" value="${esc(it.memo || '')}">
        <button class="ghost" data-sel="prev" title="前の変更（P キー）">◀</button><button class="ghost" data-sel="next" title="次の変更（N キー）">▶</button></div>`;
    box.querySelector('input[type=checkbox]').onchange = (e) => {
      it.ok = e.target.checked; ui.updateProgress(P);
      const tr = P.q(`[data-el="dlist"] tr[data-no="${it.no}"]`); if (tr) { tr.classList.toggle('okrow', it.ok); tr.querySelector('input').checked = it.ok; }
      if (it.ok) setTimeout(() => ui.step(P, 1), 150);   // 確認済みにしたら次の変更へ
    };
    box.querySelector('input[type=text]').oninput = (e) => {
      it.memo = e.target.value;
      const tr = P.q(`[data-el="dlist"] tr[data-no="${it.no}"] .sum`); if (tr) { const m = tr.querySelector('.memo'); if (m) m.textContent = it.memo; else if (it.memo) tr.insertAdjacentHTML('afterbegin', `<span class="memo">${esc(it.memo)}</span>`); }
    };
    box.querySelector('[data-sel="prev"]').onclick = () => ui.step(P, -1);
    box.querySelector('[data-sel="next"]').onclick = () => ui.step(P, 1);
  };
  // 直前の見出し（章・節）を「第1章 点検の対象 ＞ 1.1 測定」の形に。見出しの無い所は「最初の見出しより前」
  ui.headText = (it, from) => {
    const h = (from ? it.headFrom : it.head) || [];
    return h.length ? h.slice(-2).map((x) => Z.clip(x, 22)).join(' ＞ ') : '最初の見出しより前';
  };
  // 右側（選んだ変更＋確認の進み具合＋一覧）のひな形
  ui.sideHtml = () => `<div><div class="selbox" data-el="selbox"></div><div class="ckprog" data-el="ckprog"></div><div class="dlist" data-el="dlist"></div></div>`;

  // ---------- レポート（1ファイルの HTML。ブラウザで開いて印刷すれば PDF にもできる） ----------
  ui.reportHtml = (P, autoPrint) => {
    const res = P.res, cfg = P.cfg, m = ui.mode(cfg.mode);
    const st = cfg.stats(res);
    const rows = res.items.map((it) => {
      const segs = it.segs || (it.t === 'chg' && it.old && it.neu && !it.fOld && !it.fNew ? Z.diffText(it.old, it.neu) : null);
      const o = segs ? Z.segsHtml(segs, 'old') : esc(it.old), n = segs ? Z.segsHtml(segs, 'new') : esc(it.neu);
      return `<tr class="${it.ok ? 'ok' : ''}"><td class="c">${it.gno || it.no}</td><td><span class="k ${it.t}">${esc(it.label)}</span>${it.kind ? `<br><small>${esc(it.kind)}</small>` : ''}</td><td>${esc(it.where)}${it.sheet && cfg.mode === 'excel' ? `<br><small>${esc(it.sheet)}</small>` : ''}${it.head ? `<br><small>${esc(ui.headText(it))}</small>` : ''}${it.gist ? `<br><b class="g">${esc(it.gist)}</b>` : ''}</td>
        <td class="o">${o}${it.fOld ? `<br><code>${esc(it.fOld)}</code>` : ''}${!it.old && !it.fOld && it.summary ? `<small>${esc(it.summary)}</small>` : ''}</td><td class="n">${n}${it.fNew ? `<br><code>${esc(it.fNew)}</code>` : ''}</td>
        <td class="c">${it.ok ? '✓' : ''}</td><td>${esc(it.memo || '')}</td></tr>`;
    }).join('');
    const nOk = res.items.filter((x) => x.ok).length;
    return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>SABUN 差分レポート ${esc(P.files.a.name)} → ${esc(P.files.b.name)}</title>
<style>
body{font-family:system-ui,"Hiragino Sans","Yu Gothic UI",Meiryo,sans-serif;color:#1c2128;margin:24px;font-size:13px;line-height:1.6}
h1{font-size:20px;margin:0 0 6px}.meta{color:#5f6873;margin:0 0 12px}.meta b{color:#1c2128}
.sum{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0 16px}.sum div{background:#eef0f3;border-radius:8px;padding:6px 12px}.sum b{font-size:18px;margin-right:4px}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #d9dde3;padding:5px 7px;vertical-align:top;text-align:left;word-break:break-all;white-space:pre-wrap}
th{background:#eef0f3;white-space:nowrap}td.c{text-align:center;white-space:nowrap}tr.ok td{color:#6b7480}
.k{display:inline-block;border-radius:5px;padding:0 6px;color:#fff;font-size:12px;white-space:nowrap}.k.chg{background:#7a3db8}.k.ins{background:#005ae6}.k.del{background:#e60000}.k.mov{background:#0a8f6a}
del{background:#fbd5d5;color:#b00000;text-decoration:line-through}ins{background:#d3e3fb;color:#003fa6;text-decoration:underline}
td.o{color:#5a1010}td.n{color:#0c2a5c}code{font-size:11px;background:#eef0f3;padding:0 3px}small{color:#5f6873}b.g{font-size:12px;font-weight:600}
.foot{color:#5f6873;margin-top:14px;font-size:12px}
@media print{body{margin:10mm}tr{page-break-inside:avoid}}
</style></head><body>
<h1>SABUN 差分レポート（${esc(m.title)}）</h1>
<p class="meta">旧版：<b>${esc(P.files.a.name)}</b>　→　新版：<b>${esc(P.files.b.name)}</b><br>作成：${esc(Z.fmtDate(new Date()))}　確認済み ${nOk} / ${res.items.length} 件</p>
<div class="sum">${res.items.length ? st.map(([, n, lab]) => `<div><b>${n}</b>${esc(lab)}</div>`).join('') : '<div><b>違いは見つかりませんでした</b></div>'}</div>
${cfg.reportExtra ? cfg.reportExtra(res, P) : ''}
${res.items.length ? `<table><thead><tr><th>番号</th><th>種類</th><th>場所</th><th>旧版</th><th>新版</th><th>確認</th><th>メモ</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
<p class="foot">SABUN 版${Z.VERSION || "5"} で作成。比較結果は確認のお手伝いです。最後は必ず原本で確かめてください。</p>
${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script>' : ''}
</body></html>`;
  };

  if (typeof module === 'object' && module.exports) module.exports = Z;
})(typeof window !== 'undefined' ? window : globalThis);

// 全体の切り替え：トップ画面（種類を選ぶ）と、6種類の比較画面
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const esc = Z.esc, ui = Z.ui;
  const shell = Z.shell = {};
  const $ = (id) => document.getElementById(id);
  const pages = {};
  let current = 'home';

  function buildHome() {
    $('view-home').innerHTML = `
      <div class="home">
        <h1>何を比べますか？</h1>
        <p class="lead">旧版と新版の2つのファイルを選ぶと、違う所に色を付けて示します。まず、比べたいファイルの種類を選んでください。</p>
        <div class="privacy">🔒 ファイルはこのPCのブラウザ内だけで処理されます。どこにも送信されません。</div>
        <div class="kinds">${ui.MODES.map((m) => `<button class="kind" data-go="${m.id}">${ui.icoHtml(m.id)}<b>${esc(m.title)}</b><span class="when">${esc(m.when)}</span><span class="exts">${m.exts.map((e) => `<span>${e}</span>`).join('')}</span><span class="go">選ぶ →</span></button>`).join('')}</div>
        <label class="quick" id="quickDrop">
          <b>種類が分からないときは</b>、旧版と新版の2つのファイルをまとめてここに置いてください。中身を見て種類を選び、そのまま比較の画面に進みます。
          <input type="file" multiple hidden id="quickFile">
          <div id="quickMsg" style="margin-top:6px"></div>
        </label>
        <p class="homefoot">PDFは「図面」「文章」「スライド」で比べ方が違います。迷ったら、上の説明に近いものを選んでください。あとから画面の上の切り替えで選び直せます。</p>
      </div>`;
    $('view-home').querySelectorAll('[data-go]').forEach((b) => b.onclick = () => shell.go(b.dataset.go));
    const q = $('quickDrop'), input = $('quickFile');
    q.addEventListener('dragover', (e) => { e.preventDefault(); q.classList.add('over'); });
    q.addEventListener('dragleave', () => q.classList.remove('over'));
    q.addEventListener('drop', (e) => { e.preventDefault(); q.classList.remove('over'); quick([...e.dataTransfer.files]); });
    input.addEventListener('change', () => { quick([...input.files]); input.value = ''; });
  }
  function buildTabs() {
    $('modeTabs').innerHTML = ui.MODES.map((m) => `<button class="modetab" data-go="${m.id}" title="${esc(m.title)}の比較">${ui.ICON[m.id]}<span>${esc(m.short)}</span></button>`).join('');
    $('modeTabs').querySelectorAll('[data-go]').forEach((b) => b.onclick = () => shell.go(b.dataset.go));
    $('goHome').onclick = () => shell.go('home');
  }

  // 画面の切り替え。opt.files：持ってきたファイル（旧版・新版の順）
  shell.go = (id, opt) => {
    opt = opt || {};
    if (id !== 'home' && id !== 'drawing' && !pages[id]) pages[id] = ui.buildPage($(`view-${id}`), Z.modes[id]);
    document.querySelectorAll('.view').forEach((v) => { v.hidden = v.id !== `view-${id}`; });
    document.querySelectorAll('.modetab').forEach((b) => b.toggleAttribute('aria-current', b.dataset.go === id));
    document.querySelectorAll('.modetab[aria-current]').forEach((b) => b.setAttribute('aria-current', 'page'));
    current = id;
    const m = ui.mode(id);
    document.title = m ? `${m.title}の比較 - 図面差分チェッカー` : '図面差分チェッカー';
    if (id !== 'home') G.scrollTo && G.scrollTo({ top: 0 });
    const files = opt.files || [];
    if (id === 'drawing') {
      $('drawAuto').innerHTML = opt.note || ''; $('drawAuto').classList.toggle('on', !!opt.note);
      files.slice(0, 2).forEach((f, i) => putDrawingFile(i ? 'fileNew' : 'fileOld', f));
      if (files.length === 1) { /* 1つだけ：旧版に入れる */ }
    } else if (pages[id]) {
      pages[id].setAuto(opt.note || '');
      if (files.length >= 2) { pages[id].setFile('a', files[0]); pages[id].setFile('b', files[1]); }
      else if (files.length === 1) pages[id].setFile(pages[id].files.a && !pages[id].files.b ? 'b' : 'a', files[0]);
    }
    if (shell.onChange) shell.onChange(id);
  };
  shell.current = () => current;
  // 図面の画面（版4.4）にファイルを渡す：ファイル選択欄に入れて、選んだときと同じ合図を送る
  function putDrawingFile(inputId, file) {
    const input = $(inputId);
    try {
      const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files;
    } catch (e) { Object.defineProperty(input, 'files', { value: [file], configurable: true }); }
    input.dispatchEvent(new Event('change'));
  }

  // ---------- 種類の見分け（トップにファイルを置いたとき） ----------
  async function guessPdf(file) {
    const doc = await Z.pdfOpen(new Uint8Array(await file.arrayBuffer()));
    const page = await doc.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const hs = tc.items.filter((i) => i.str && i.str.trim()).map((i) => Math.hypot(i.transform[2], i.transform[3])).sort((a, b) => a - b);
    const med = hs.length ? hs[hs.length >> 1] : 0, chars = tc.items.reduce((s, i) => s + (i.str || '').trim().length, 0);
    const w = vp.width, h = vp.height, ar = w / h;
    const ops = await page.getOperatorList();
    const paths = ops.fnArray.filter((f) => f === Z.env.pdfjsLib.OPS.constructPath).length;
    let kind, why;
    if (ar > 1.25 && ar < 1.85 && Math.max(w, h) <= 1100 && (med >= 12 || (chars < 400 && med >= 9))) { kind = 'pdfslides'; why = '横長で、文字が大きめのページです'; }
    else if (h >= w && chars >= 150 && med >= 7.5 && med <= 16 && paths < chars) { kind = 'pdftext'; why = '縦長で、文字がたくさんあるページです'; }
    else { kind = 'drawing'; why = chars < 30 ? '文字の情報が少ない（図やスキャンの）ページです' : '線や小さな文字の多いページです'; }
    page.cleanup(); doc.destroy();
    return { kind, why };
  }
  async function quick(files) {
    const msg = $('quickMsg');
    files = files.filter((f) => f && f.name);
    if (!files.length) return;
    $('view-home').querySelectorAll('.kind').forEach((k) => k.classList.remove('suggest'));
    if (files.length > 2) { msg.textContent = '比べるのは2つのファイルです。旧版と新版の2つだけを置いてください。'; return; }
    // 名前で旧版・新版の順を推測（「旧」「old」「前」や、日付・版の数字が小さい方を旧版に）
    if (files.length === 2) files = orderOldNew(files);
    const exts = files.map((f) => Z.extOf(f.name));
    const kinds = exts.map((e) => (e === 'pdf' ? 'pdf' : e === 'dxf' || e === 'dwg' ? 'drawing' : ui.modeForExt(e)));
    if (kinds.some((k) => k === undefined)) { msg.textContent = `比べられない種類のファイルです（${files.map((f) => f.name).join('、')}）。PDF・DXF・Word・Excel・PowerPoint・CSV を選んでください。`; return; }
    if (files.length === 2 && kinds[0] !== kinds[1]) { msg.textContent = '2つのファイルの種類が違います。同じ種類のファイルどうしを比べてください。'; return; }
    let id = kinds[0], note = '';
    if (id === 'pdf') {
      msg.textContent = 'PDFの中身を見ています…';
      try { const g = await guessPdf(files[0]); id = g.kind; note = `PDFの1ページ目が${g.why}。そのため「<b>${esc(ui.mode(id).title)}</b>」として比べます。違うときは、上の切り替えで種類を選び直してください（ファイルは選び直しが必要です）。`; }
      catch (e) { msg.textContent = `「${files[0].name}」を開けませんでした。`; return; }
    } else note = `「<b>${esc(ui.mode(id).title)}</b>」のファイルなので、${esc(ui.mode(id).title)}の比較を開きました。`;
    if (files.length === 2) note += `　旧版＝${esc(files[0].name)}、新版＝${esc(files[1].name)} としました。逆のときは「旧版と新版を入れ替える」を押してください。`;
    msg.textContent = '';
    shell.go(id, { files, note });
  }
  function orderOldNew(fs) {
    const score = (n) => (/旧|old|前|before|変更前|改正前/i.test(n) ? -1 : /新|new|後|after|変更後|改正後/i.test(n) ? 1 : 0);
    const s0 = score(fs[0].name), s1 = score(fs[1].name);
    if (s0 !== s1) return s0 < s1 ? fs : [fs[1], fs[0]];
    return fs[0].lastModified <= fs[1].lastModified ? fs : [fs[1], fs[0]];
  }

  shell.start = () => {
    buildTabs(); buildHome();
    $('drawBack').onclick = () => shell.go('home');
    $('drawIco').innerHTML = ui.ICON.drawing;
    // 図面の画面に Word・Excel などを置いたときは、合う画面を案内する（版4.4 の処理より先に受け取る）
    const guard = (e, files) => {
      const f = files && files[0]; if (!f) return;
      const other = ui.modeForExt(Z.extOf(f.name));
      if (other === null) return; // PDF
      e.stopPropagation(); e.preventDefault();
      const n = $('drawAuto');
      n.innerHTML = other ? `「${esc(f.name)}」は${esc(ui.mode(other).title)}のファイルです。 ` : `「${esc(f.name)}」は比べられない種類のファイルです。`;
      if (other) { const b = document.createElement('button'); b.className = 'ghost'; b.textContent = `${ui.mode(other).title}の比較に移る`; b.onclick = () => shell.go(other, { files: [...files].slice(0, 2) }); n.appendChild(b); }
      n.classList.add('on');
      if (e.target && e.target.type === 'file') e.target.value = '';
    };
    $('view-drawing').addEventListener('drop', (e) => guard(e, e.dataTransfer && e.dataTransfer.files), true);
    $('view-drawing').addEventListener('change', (e) => { if (e.target.type === 'file') guard(e, e.target.files); }, true);
    document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); shell.go(b.dataset.goto); }));
    shell.go('home');
  };
})(typeof window !== 'undefined' ? window : globalThis);

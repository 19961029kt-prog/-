// スライドのPDF と PowerPoint：スライドの組み合わせ、文字・見た目の違い
(function (G) {
  'use strict';
  const Z = G.ZDC = G.ZDC || {};
  const esc = Z.esc, ui = Z.ui;
  const TH_W = 200, DIFF_W = 720;

  const stats = (res) => {
    const s = res.slides;
    const c = (st) => s.filter((x) => x.status === st).length;
    return [['c-chg', c('changed'), '変更のあるスライド'], ['c-ins', c('added'), '追加されたスライド'], ['c-del', c('removed'), '削除されたスライド'], ['c-mov', s.filter((x) => x.moved).length, '順番が変わったスライド'], ['', res.items.length, '変更の数']].filter((x) => x[1] || x[0] === 'c-chg');
  };
  const ST = { same: ['', '変更なし'], changed: ['chg', '変更あり'], added: ['ins', '追加'], removed: ['del', '削除'] };

  const view = {
    order: (P) => P.res.items,
    render(res, P) {
      const body = P.el('body');
      const isPdf = P.cfg.mode === 'pdfslides';
      body.innerHTML = `
        <div class="slayout">
          <div>
            <label class="chk" style="margin:0 0 6px"><input type="checkbox" data-v="onlych"> 変更のあるスライドだけ</label>
            <div class="slist" data-el="slist"></div>
          </div>
          <div>
            <div class="stools">
              <b data-el="stitle"></b>
              ${isPdf ? '<span class="sp"></span><button class="ghost" data-v="mode" data-m="sbs" aria-pressed="true">並べて表示</button><button class="ghost" data-v="mode" data-m="over" aria-pressed="false">重ねて表示</button>' : '<span class="sp"></span>'}
              <button class="ghost" data-v="sprev">◀ 前のスライド</button><button class="ghost" data-v="snext">次のスライド ▶</button>
            </div>
            <div class="svs" data-el="svs"></div>
            <div class="slidenote" data-el="snote"></div>
            <div class="dlayout" style="margin-top:12px">
              <div class="sitems" data-el="dlist"></div>
              <div><div class="selbox" data-el="selbox"></div><div class="ckprog" data-el="ckprog"></div></div>
            </div>
          </div>
        </div>`;
      P.smode = 'sbs';
      body.querySelectorAll('[data-v="mode"]').forEach((b) => b.onclick = () => { P.smode = b.dataset.m; body.querySelectorAll('[data-v="mode"]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); showSlide(P, P.cur); });
      body.querySelector('[data-v="onlych"]').onchange = () => drawList(P);
      body.querySelector('[data-v="sprev"]').onclick = () => stepSlide(P, -1);
      body.querySelector('[data-v="snext"]').onclick = () => stepSlide(P, 1);
      drawList(P);
      const first = res.slides.findIndex((s) => s.status !== 'same');
      showSlide(P, first < 0 ? 0 : first);
      ui.updateProgress(P);
    },
    focus(it, P, from) {
      if (it.pi !== P.cur) showSlide(P, it.pi, true);
      else markSel(P);
    },
  };
  function stepSlide(P, d) {
    const only = P.q('[data-v="onlych"]').checked;
    let k = P.cur;
    do { k += d; } while (k >= 0 && k < P.res.slides.length && only && P.res.slides[k].status === 'same');
    if (k >= 0 && k < P.res.slides.length) showSlide(P, k);
  }
  function drawList(P) {
    const only = P.q('[data-v="onlych"]').checked;
    const box = P.el('slist');
    box.innerHTML = P.res.slides.map((s, i) => {
      if (only && s.status === 'same') return '';
      const [cls, lab] = ST[s.status];
      const t = (s.b || s.a).title || '';
      const n = s.items.length;
      return `<button class="sitem st-${s.status} ${i === P.cur ? 'cur' : ''}" data-i="${i}"><span class="th" data-th="${i}"></span><span><span class="lb">${esc(s.label)}</span> <span class="chip ${cls}">${s.moved ? '順番変更・' : ''}${lab}${s.status === 'changed' ? ` ${n}` : ''}</span><span class="tt">${esc(t)}</span></span></button>`;
    }).join('');
    box.querySelectorAll('.sitem').forEach((b) => b.onclick = () => showSlide(P, +b.dataset.i));
    box.querySelectorAll('[data-th]').forEach((el) => { const s = P.res.slides[+el.dataset.th]; el.innerHTML = P.cfg.thumb(s, P); });
  }
  async function showSlide(P, i, keepSel) {
    if (i == null || !P.res.slides[i]) return;
    P.cur = i;
    const s = P.res.slides[i];
    P.el('slist').querySelectorAll('.sitem').forEach((b) => { const on = +b.dataset.i === i; b.classList.toggle('cur', on); if (on) b.scrollIntoView({ block: 'nearest' }); });
    const [, lab] = ST[s.status];
    P.el('stitle').textContent = `スライド ${s.label}（${s.moved ? '順番が変わった・' : ''}${lab}）`;
    ui.renderList(P, P.el('dlist'), s.items, { empty: s.status === 'same' ? 'このスライドに違いは見つかりませんでした' : '' });
    if (!keepSel && P.sel && P.sel.pi !== i) { P.sel = null; ui.renderSel(P); }
    await P.cfg.drawPair(s, P);
    markSel(P);
  }
  function markSel(P) {
    P.el('svs').querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    const it = P.sel; if (!it || it.pi !== P.cur) return;
    if (it.shA != null) { const e = P.el('svs').querySelector(`.spane.old [data-sh="${it.shA}"]`); if (e) e.classList.add('sel'); }
    if (it.shB != null) { const e = P.el('svs').querySelector(`.spane.new [data-sh="${it.shB}"]`); if (e) e.classList.add('sel'); }
    if (it.vis) P.el('svs').querySelectorAll('.hb').forEach((x) => x.classList.add('sel'));
  }
  const paneHtml = (side, title, inner) => `<div class="spane ${side}"><div class="ptitle"><b>${title}</b></div><div class="sbox">${inner}</div></div>`;

  // ---------- スライドのPDF ----------
  Z.modes = Z.modes || {};
  Z.modes.pdfslides = {
    mode: 'pdfslides', accept: '.pdf',
    lead: '説明資料・会議資料をPDFにしたものを、スライド（ページ）ごとに比べます。ページが<b>増えた・減った・入れ替わった</b>ことを合わせたうえで、<b>文字の違い</b>と<b>見た目の違い</b>（図・写真・配置）を示します。',
    good: ['PowerPoint・Keynote・Googleスライドなどから出力したPDF', 'スライドの<b>追加・削除・並べ替え</b>を合わせて、同じスライドどうしを比べる', '文字の書き換え（行ごと・文字単位）', '図・写真・グラフ・色・配置など<b>見た目の違い</b>の場所を枠で示す'],
    weak: ['文字の情報のない（画像だけの）PDFは、見た目の違いだけになります', '見た目の違いは場所を示すだけで、何が変わったかは画面で確かめてください', 'ページの大きさが違うPDFどうしは、見た目の違いが多めに出ます', 'アニメーション・ノートはPDFに含まれないため比べられません（PowerPointのファイルで比べてください）'],
    options: [
      { id: 'ws', label: '空白の違いは無視', def: true },
      { id: 'width', label: '全角・半角の違いは無視', def: false },
      { id: 'visual', label: '見た目の違いも探す', def: true, hint: '（図・写真・配置）' },
    ],
    async load(file, u8, P) {
      const doc = await Z.pdfOpen(u8);
      const pages = await Z.pdfPagesText(doc, (i, n) => P.progress(`「${file.name}」を読んでいます… ${i} / ${n} ページ`, (i / n) * 100));
      P.el('prog').classList.remove('on');
      for (const p of pages) {
        p.lines = Z.pdfLines(p).map((l) => l.text).filter((t) => t.trim() && !/^\s*\d{1,3}\s*$/.test(t)); p.text = p.lines.join('\n');
        // ページ番号（上下の端にある数字だけの文字）の場所。見た目の違いから外す
        p.pn = p.items.filter((it) => /^\s*\d{1,3}\s*$/.test(it.str) && (it.y > p.h * 0.86 || it.y < p.h * 0.12))
          .map((it) => ({ x: (it.x - it.h) / p.w, y: (it.y - it.h * 1.6) / p.h, w: (it.w + it.h * 2) / p.w, h: (it.h * 2.4) / p.h }));
      }
      return { doc, pages, thumbs: [], vecs: [], infoText: `${pages.length} ページ（${Math.round(pages[0].w)}×${Math.round(pages[0].h)}pt）` };
    },
    async compare(a, b, o, P) {
      const norm = Z.normalizer(o);
      // 1) 小さな画像（並びの見当用）
      const total = a.pages.length + b.pages.length; let done = 0;
      for (const m of [a, b]) for (let i = 0; i < m.pages.length; i++) {
        if (!m.vecs[i]) { const cv = await Z.pdfRender(m.doc, i + 1, TH_W, { read: true }); m.vecs[i] = Z.thumbVec(cv); m.thumbs[i] = cv.toDataURL('image/jpeg', 0.7); }
        done++; if (done % 3 === 0) await P.progress(`ページの小さな画像を作っています… ${done} / ${total}`, 5 + (done / total) * 35);
      }
      // 2) スライドの組み合わせ（文字と見た目の両方で）
      const ka = a.pages.map((p) => norm(p.text)), kb = b.pages.map((p) => norm(p.text));
      const ga = ka.map(Z.bigrams), gb = kb.map(Z.bigrams);
      const sim = (i, j) => {
        const iv = Z.vecSim(a.vecs[i], b.vecs[j]);
        if (!ka[i] && !kb[j]) return iv;
        if (ka[i] === kb[j]) return 0.7 + 0.3 * iv;
        return 0.7 * Z.simGrams(ga[i], gb[j], ka[i].length, kb[j].length) + 0.3 * iv;
      };
      const pairs = Z.matchSlides(a.pages.length, b.pages.length, sim, 0.35);
      // 3) 組ごとに文字と見た目を比べる
      const items = [];
      const slides = [];
      for (let pi = 0; pi < pairs.length; pi++) {
        const p = pairs[pi];
        const sa = p.a >= 0 ? { ...a.pages[p.a], idx: p.a, title: a.pages[p.a].lines[0] || '' } : null;
        const sb = p.b >= 0 ? { ...b.pages[p.b], idx: p.b, title: b.pages[p.b].lines[0] || '' } : null;
        const its = [];
        const add = (it) => { it.ok = false; it.memo = ''; it.pi = pi; its.push(it); };
        const name = (s) => `スライド${s.no}`;
        if (!sa) add({ t: 'ins', label: 'スライドの追加', where: `新 ${name(sb)}`, old: '', neu: Z.clip(sb.text.replace(/\n/g, ' '), 80) });
        else if (!sb) add({ t: 'del', label: 'スライドの削除', where: `旧 ${name(sa)}`, old: Z.clip(sa.text.replace(/\n/g, ' '), 80), neu: '' });
        else {
          if (p.moved) add({ t: 'mov', label: '順番の入れ替え', where: `旧 ${name(sa)} → 新 ${name(sb)}`, old: sa.title, neu: sb.title });
          const r = Z.compareBlocks(sa.lines.map((t) => ({ text: t })), sb.lines.map((t) => ({ text: t })), { ...o, moves: true });
          for (const it of r.items) add({ t: it.t, label: `文字の${it.label}`, where: name(sb), old: it.old, neu: it.neu, summary: it.summary });
          if (o.visual) {
            const [ca, cb] = await Promise.all([Z.pdfRender(a.doc, sa.no, DIFF_W, { read: true }), Z.pdfRender(b.doc, sb.no, DIFF_W, { read: true })]);
            const vd = Z.visualDiff(ca, cb);
            const M = 0.02, inPn = (b) => sa.pn.concat(sb.pn).some((q) => b.x >= q.x - M && b.y >= q.y - M && b.x + b.w <= q.x + q.w + M && b.y + b.h <= q.y + q.h + M);
            vd.boxes = vd.boxes.filter((b) => !inPn(b));
            p.vis = vd;
            if (vd.boxes.length) add({ t: 'chg', label: '見た目の違い', where: name(sb), old: '', neu: '', summary: `${vd.boxes.length} か所（ページの約 ${Math.max(0.1, Math.round(vd.ratio * 1000) / 10)}%）。枠の所を画面で確かめてください`, vis: true, geo: true });
          }
        }
        for (const it of its) { it.no = items.length + 1; items.push(it); }
        const label = sa && sb ? (sa.no === sb.no ? `${sa.no}` : `旧${sa.no}→新${sb.no}`) : sa ? `旧${sa.no}` : `新${sb.no}`;
        slides.push({ a: sa, b: sb, moved: !!p.moved, label, items: its, vis: p.vis || null, status: !sa ? 'added' : !sb ? 'removed' : its.length ? 'changed' : 'same' });
        if (pi % 2 === 0) await P.progress(`スライドを比べています… ${pi + 1} / ${pairs.length}`, 40 + ((pi + 1) / pairs.length) * 60);
      }
      return { slides, items };
    },
    stats, view, noneNote: 'すべてのスライドで、文字と見た目の違いは見つかりませんでした',
    thumb(s, P) {
      const m = s.b ? P.models.b : P.models.a, x = s.b || s.a;
      return `<img alt="" src="${m.thumbs[x.idx] || ''}">`;
    },
    async drawPair(s, P) {
      const svs = P.el('svs');
      const token = (P.drawToken = (P.drawToken || 0) + 1);
      const W = Math.min(1400, Math.max(480, (svs.clientWidth || 900) / (P.smode === 'over' ? 1 : 2)) * (window.devicePixelRatio || 1));
      svs.className = 'svs' + (P.smode === 'over' && s.a && s.b ? ' over' : '');
      svs.innerHTML = paneHtml('old', '旧版', s.a ? '<div class="emptyslide">描画中…</div>' : '<div class="emptyslide">旧版にはないスライド</div>') + paneHtml('new', '新版', s.b ? '<div class="emptyslide">描画中…</div>' : '<div class="emptyslide">新版にはないスライド</div>');
      const [ca, cb] = await Promise.all([s.a ? Z.pdfRender(P.models.a.doc, s.a.no, W, { read: true }) : null, s.b ? Z.pdfRender(P.models.b.doc, s.b.no, W, { read: true }) : null]);
      if (token !== P.drawToken) return;
      const boxes = s.vis ? s.vis.boxes : [];
      const put = (paneSel, cv, cls) => {
        const box = svs.querySelector(paneSel + ' .sbox'); box.innerHTML = ''; box.appendChild(cv);
        for (const b of boxes) { const d = document.createElement('div'); d.className = `hb ${cls}`; Object.assign(d.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }); box.appendChild(d); }
      };
      if (P.smode === 'over' && ca && cb) {
        svs.innerHTML = paneHtml('ovp', '重ねて表示　<span style="color:var(--removed)">赤＝旧版だけ</span>・<span style="color:var(--added)">青＝新版だけ</span>・灰＝同じ', '');
        put('.ovp', Z.overlayCanvas(ca, cb), 'chg');
      } else {
        if (ca) put('.old', ca, 'chg'); if (cb) put('.new', cb, 'chg');
      }
      P.el('snote').textContent = s.a && s.b && boxes.length ? `オレンジの枠＝見た目が違う所（${boxes.length} か所）。「重ねて表示」にすると、どちらにだけある線や文字かが色で分かります。` : '';
    },
  };

  // ---------- PowerPoint ----------
  const mediaUrl = (m, img) => {
    if (!img || !img.bytes || !/^(png|jpe?g|gif|bmp|svg|webp)$/.test(img.ext)) return '';
    m.urls = m.urls || {};
    if (!m.urls[img.path]) m.urls[img.path] = URL.createObjectURL(new Blob([img.bytes], { type: img.ext === 'svg' ? 'image/svg+xml' : `image/${img.ext === 'jpg' ? 'jpeg' : img.ext}` }));
    return m.urls[img.path];
  };
  // スライドの大まかな絵（図形の枠・文字・画像）。marks：図形の番号 → 'ins'|'del'|'chg'
  function wire(model, slide, marks, small) {
    const W = model.W, H = model.H;
    const shapes = slide.shapes.map((sh, i) => {
      if (!sh.box) return '';
      const b = sh.box;
      const st = `left:${(b.x / W) * 100}%;top:${(b.y / H) * 100}%;width:${Math.max(0.5, (b.w / W) * 100)}%;height:${Math.max(0.5, (b.h / H) * 100)}%;${b.rot ? `transform:rotate(${b.rot}deg);` : ''}`;
      const mk = marks && marks[i] ? ` c-${marks[i]}` : '';
      if (sh.kind === 'pic') { const u = mediaUrl(model, sh.img); return `<div class="sh pic${mk}" data-sh="${i}" style="${st}">${u ? `<img alt="" src="${u}">` : ''}</div>`; }
      if (small) return `<div class="sh${mk}" style="${st}"></div>`;
      const ttl = sh.ph === 'title' || sh.ph === 'ctrTitle';
      const fs = ttl ? 2.6 : sh.kind === 'table' ? 1.1 : 1.5;
      return `<div class="sh${ttl ? ' ttl' : ''}${mk}" data-sh="${i}" style="${st}font-size:${fs}cqw"><div class="t">${esc(sh.text.join('\n')) || (sh.kind === 'chart' ? '［グラフ］' : sh.kind === 'object' ? '［埋め込み］' : '')}</div></div>`;
    }).join('');
    return `<div class="wire" style="aspect-ratio:${W}/${H};container-type:inline-size">${shapes}</div>`;
  }
  Z.modes.ppt = {
    mode: 'ppt', accept: '.pptx,.pptm',
    lead: 'PowerPointのファイルを、スライドごとに比べます。スライドの<b>増減・並べ替え</b>を合わせたうえで、<b>文字</b>・<b>図形の追加と削除</b>・<b>位置や大きさ</b>・<b>画像の差し替え</b>・<b>ノート</b>の違いを示します。',
    good: ['スライドの<b>追加・削除・並べ替え</b>を合わせて、同じスライドどうしを比べる', '文字の書き換え（文字単位）、表のセルの文字', '図形・画像の<b>追加・削除</b>、<b>位置・大きさ</b>の変更（cm で表示）', '<b>画像の差し替え</b>と<b>ノート</b>（発表者メモ）の変更'],
    weak: ['画面の絵は<b>枠と文字の配置の目安</b>です（色・フォント・図形の形は再現しません）', '色・フォント・アニメーションだけの変更は拾いません', '見た目そのものを確かめたいときは、両方をPDFに書き出して「スライドのPDF」で比べると確実です', '古い形式（.ppt）は読めません。PowerPointで .pptx に保存し直してください'],
    options: [
      { id: 'ws', label: '空白の違いは無視', def: true },
      { id: 'width', label: '全角・半角の違いは無視', def: false },
    ],
    async load(file, u8) {
      const d = Z.parsePptx(u8);
      if (!d.slides.length) throw Z.userError(`「${file.name}」にスライドが見つかりませんでした。`);
      return { ...d, infoText: `${d.slides.length} 枚のスライド` };
    },
    async compare(a, b, o) { return Z.comparePptx(a, b, o); },
    stats, view, noneNote: 'すべてのスライドで、文字・図形・画像・ノートの違いは見つかりませんでした',
    thumb(s, P) { const x = s.b || s.a, m = s.b ? P.models.b : P.models.a; return wire(m, x, null, true); },
    async drawPair(s, P) {
      const svs = P.el('svs'); svs.className = 'svs';
      const mA = {}, mB = {};
      for (const it of s.items) {
        const k = it.t === 'ins' ? 'ins' : it.t === 'del' ? 'del' : 'chg';
        if (it.shA != null) mA[it.shA] = mA[it.shA] === 'chg' ? 'chg' : k === 'ins' ? 'chg' : k;
        if (it.shB != null) mB[it.shB] = mB[it.shB] === 'chg' ? 'chg' : k === 'del' ? 'chg' : k;
      }
      svs.innerHTML = paneHtml('old', '旧版', s.a ? wire(P.models.a, s.a, mA) : '<div class="emptyslide">旧版にはないスライド</div>')
        + paneHtml('new', '新版', s.b ? wire(P.models.b, s.b, mB) : '<div class="emptyslide">新版にはないスライド</div>');
      svs.querySelectorAll('[data-sh]').forEach((el) => el.onclick = () => {
        const side = el.closest('.spane').classList.contains('old') ? 'shA' : 'shB';
        const it = s.items.find((x) => String(x[side]) === el.dataset.sh); if (it) ui.select(P, it, 'pic');
      });
      svs.querySelectorAll('[data-sh]').forEach((el) => { el.style.cursor = 'pointer'; });
      const notes = (x) => (x && x.notes.length ? x.notes.join(' / ') : '');
      P.el('snote').innerHTML = `枠の色：<b style="color:var(--added)">青＝追加</b>・<b style="color:var(--removed)">赤＝削除</b>・<b style="color:var(--box)">オレンジ＝変更</b>（クリックでその変更へ）。絵は配置の目安です。${notes(s.b) || notes(s.a) ? `<br>ノート：${esc(Z.clip(notes(s.b) || notes(s.a), 160))}` : ''}`;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

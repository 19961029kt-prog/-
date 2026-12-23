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
        // 版5.18：上下の端の行の末尾にあるページ番号（「…資料です　4」の4。そのページの番号と同じもの）は、文字の比較から外す（スライドが増えて番号がずれただけの変更を出さないため）
        p.lines = Z.pdfLines(p).map((l) => {
          const m = (l.y > p.h * 0.86 || l.y < p.h * 0.12) && /^(.*\S)\s+(\d{1,3})\s*$/.exec(l.text);
          if (m && +m[2] === p.no) { p.pnum = p.no; return m[1]; }
          return l.text;
        }).filter((t) => t.trim() && !/^\s*\d{1,3}\s*$/.test(t)); p.text = p.lines.join('\n');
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
        if (!m.vecs[i]) { const cv = await Z.pdfRender(m.doc, i + 1, TH_W, { read: true }); m.vecs[i] = Z.thumbVec(cv); m.grids = m.grids || []; m.grids[i] = Z.picGrid(cv, m.pages[i]); m.thumbs[i] = cv.toDataURL('image/jpeg', 0.7); }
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
      
      const med = Z.picMedian([...(a.grids || []), ...(b.grids || [])]);
      const picOf = (i, j) => Z.picCompare(a.grids && a.grids[i], b.grids && b.grids[j], med);
      // 版5.36：色がほとんど違っても、絵がページの1割以上あって、その形（明るさの並び）が同じ（相関0.8以上）なら、同じ写真を加工したものとみて組にする
      const picSame = (i, j) => { const v = picOf(i, j); if (!v) return false; if (v.same >= 0.8 && v.u * v.same >= 0.1) return true; if (v.u < 0.1) return false; const sh = Z.picShape(a.grids && a.grids[i], b.grids && b.grids[j], med, true); return !!sh && Z.picSameShape(sh.ps, sh.rb); };
      const pairs0 = Z.matchSlidesAnchored(a.pages.length, b.pages.length, sim, 0.35, ka, kb, (i, j) => Z.vecSim(a.vecs[i], b.vecs[j]), a.pages.map((p) => norm(p.lines[0] || '')), b.pages.map((p) => norm(p.lines[0] || '')), picSame);
      // 版5.31：写真・図がほとんど同じ組は、見出しが違っても組にする（picSame）。分けるかどうかも、文字のほかに絵を見て決める（Z.splitDecide）
      // 版5.30：組になった2枚が、どのページにもある文字（フッター・ページ番号など）を除くと、同じ行が1つもなく、行どうしも全体も
      //   ほとんど似ていない（行ごとのいちばん近い行との似かたの平均と、全体の似かたが、どちらも0.14未満）ときは、同じ位置で別のスライドに
      //   差し替えたものとみて、「スライドの削除」と「スライドの追加」に分ける。絵だけのスライド（文字がフッターだけ）は分けない。
      //   見出しだけ・半分ほどの書き換え、写真の移動・大きさの変更は、同じ行が残るか、似かたが高いので分けない
      const shapeOf = (i, j) => Z.picShape(a.grids && a.grids[i], b.grids && b.grids[j], med, true);
      const pairs = Z.splitReplacedSlides(pairs0, a.pages, b.pages, norm, ka, kb, picOf, shapeOf);
      // 3) 組ごとに文字と見た目を比べる
      const items = [];
      const slides = []; let omittedNum = 0;
      for (let pi = 0; pi < pairs.length; pi++) {
        const p = pairs[pi];
        const sa = p.a >= 0 ? { ...a.pages[p.a], idx: p.a, title: a.pages[p.a].lines[0] || '' } : null;
        const sb = p.b >= 0 ? { ...b.pages[p.b], idx: p.b, title: b.pages[p.b].lines[0] || '' } : null;
        const its = [];
        const add = (it) => { it.ok = false; it.memo = ''; it.pi = pi; its.push(it); };
        const name = (s) => `スライド${s.no}`;
        // 版5.28：消えた・増えたスライドの文字は、切らずに全部入れる（一覧は長いときたたむ。CSVとレポートは全文）
        if (!sa) add({ t: 'ins', label: 'スライドの追加', where: `新 ${name(sb)}`, old: '', neu: sb.text.replace(/\n/g, ' '), full: true });
        else if (!sb) add({ t: 'del', label: 'スライドの削除', where: `旧 ${name(sa)}`, old: sa.text.replace(/\n/g, ' '), neu: '', full: true });
        else {
          if (p.moved) add({ t: 'mov', label: '順番の入れ替え', where: `旧 ${name(sa)} → 新 ${name(sb)}`, old: sa.title, neu: sb.title });
          if (sa.pnum && sb.pnum && sa.pnum !== sb.pnum) omittedNum++;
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
      if (omittedNum) P.showWarn(`ページ番号がずれただけの所（${omittedNum} 枚）は、変更として数えていません。スライドの上下の端にある、そのページの番号と同じ数字を、文字の比較から外しています。`);
      return { slides, items, omittedNum };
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
  // ---------- 版5.18：図形の形（PowerPointの「基本の形」）を SVG のパスに。座標は図形の枠の中（0〜w, 0〜h、EMU） ----------
  const GEOM_NAME = { rect: '四角', roundRect: '角丸四角', ellipse: '楕円', triangle: '三角', rtTriangle: '直角三角', diamond: 'ひし形', parallelogram: '平行四辺形', trapezoid: '台形', pentagon: '五角形', hexagon: '六角形', octagon: '八角形', homePlate: 'ホームベース', chevron: '山形', rightArrow: '右矢印', leftArrow: '左矢印', upArrow: '上矢印', downArrow: '下矢印', leftRightArrow: '左右矢印', upDownArrow: '上下矢印', plus: '十字', line: '線', straightConnector1: '線', bentConnector2: 'カギ線', bentConnector3: 'カギ線', curvedConnector3: '曲線', flowChartProcess: '処理', flowChartDecision: '判断', flowChartTerminator: '端子', flowChartAlternateProcess: '代替処理', star5: '星', cloud: '雲', cust: '自由な形', can: '円柱', cube: '立方体', wedgeRectCallout: '吹き出し', wedgeRoundRectCallout: '吹き出し', blockArc: 'アーチ', arc: '円弧', donut: 'ドーナツ', heart: 'ハート', smileyFace: '笑顔', sun: '太陽', moon: '月' };
  function geomPath(st, w, h) {
    const g = st.geom || 'rect', m = Math.min(w, h), a = st.adj;
    const P = (pts) => 'M' + pts.map((p) => `${Math.round(p[0])} ${Math.round(p[1])}`).join('L') + 'Z';
    switch (g) {
      case 'rect': case 'flowChartProcess': case 'snip1Rect': return P([[0, 0], [w, 0], [w, h], [0, h]]);
      case 'roundRect': case 'flowChartAlternateProcess': case 'flowChartTerminator': {
        const r = g === 'flowChartTerminator' ? m / 2 : m * (a != null ? a / 100000 : (g === 'roundRect' ? 0.16667 : 0.16667));
        return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
      }
      case 'ellipse': case 'flowChartConnector': return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 0 0 ${h / 2}Z`;
      case 'triangle': { const x = w * (a != null ? a / 100000 : 0.5); return P([[x, 0], [w, h], [0, h]]); }
      case 'rtTriangle': return P([[0, 0], [w, h], [0, h]]);
      case 'diamond': case 'flowChartDecision': return P([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
      case 'parallelogram': { const d = m * (a != null ? a / 100000 : 0.25); return P([[d, 0], [w, 0], [w - d, h], [0, h]]); }
      case 'trapezoid': { const d = m * (a != null ? a / 100000 : 0.25); return P([[d, 0], [w - d, 0], [w, h], [0, h]]); }
      case 'pentagon': return P([[w / 2, 0], [w, h * 0.38], [w * 0.81, h], [w * 0.19, h], [0, h * 0.38]]);
      case 'hexagon': { const d = m * 0.25; return P([[d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]]); }
      case 'octagon': { const d = m * 0.29; return P([[d, 0], [w - d, 0], [w, d], [w, h - d], [w - d, h], [d, h], [0, h - d], [0, d]]); }
      case 'homePlate': { const d = m * (a != null ? a / 100000 : 0.5); return P([[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]]); }
      case 'chevron': { const d = m * (a != null ? a / 100000 : 0.5); return P([[0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]]); }
      case 'rightArrow': case 'leftArrow': {
        const hd = m * 0.5, t = h * 0.25; const pts = [[0, t], [w - hd, t], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, h - t], [0, h - t]];
        return P(g === 'leftArrow' ? pts.map((p) => [w - p[0], p[1]]) : pts);
      }
      case 'upArrow': case 'downArrow': {
        const hd = m * 0.5, t = w * 0.25; const pts = [[t, h], [t, hd], [0, hd], [w / 2, 0], [w, hd], [w - t, hd], [w - t, h]];
        return P(g === 'downArrow' ? pts.map((p) => [p[0], h - p[1]]) : pts);
      }
      case 'leftRightArrow': { const hd = m * 0.5, t = h * 0.25; return P([[0, h / 2], [hd, 0], [hd, t], [w - hd, t], [w - hd, 0], [w, h / 2], [w - hd, h], [w - hd, h - t], [hd, h - t], [hd, h]]); }
      case 'upDownArrow': { const hd = m * 0.5, t = w * 0.25; return P([[w / 2, 0], [w, hd], [w - t, hd], [w - t, h - hd], [w, h - hd], [w / 2, h], [0, h - hd], [t, h - hd], [t, hd], [0, hd]]); }
      case 'plus': { const d = m * 0.25; return P([[d, 0], [w - d, 0], [w - d, d], [w, d], [w, h - d], [w - d, h - d], [w - d, h], [d, h], [d, h - d], [0, h - d], [0, d], [d, d]]); }
      case 'star5': { const pts = []; for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.38 : 0.5, t = -Math.PI / 2 + k * Math.PI / 5; pts.push([w / 2 + Math.cos(t) * w * r, h / 2 + Math.sin(t) * h * r * 1.05 + h * 0.03]); } return P(pts); }
      case 'line': case 'straightConnector1': case 'curvedConnector2': case 'curvedConnector3': case 'curvedConnector4': return `M0 0L${w} ${h}`;
      case 'bentConnector2': return `M0 0L${w} 0L${w} ${h}`;
      case 'bentConnector3': case 'bentConnector4': { const x = w * (a != null ? a / 100000 : 0.5); return `M0 0L${x} 0L${x} ${h}L${w} ${h}`; }
      case 'cust': {
        let d = '';
        for (const pa of st.paths || []) {
          const sx = pa.w ? w / pa.w : 1, sy = pa.h ? h / pa.h : 1, f = (p) => `${Math.round(p[0] * sx)} ${Math.round(p[1] * sy)}`;
          for (const [c, pts] of pa.cmds) { if (c === 'A?') return null; d += c === 'Z' ? 'Z' : c + pts.map(f).join(' '); }
        }
        return d || null;
      }
      default: return null;   // 描けない形
    }
  }
  const isLineGeom = (g) => /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(g || '');
  // 線の破線（EMU で、線の太さの倍数）
  const DASH = { dash: [4, 3], sysDash: [3, 1], dot: [1, 1], sysDot: [1, 1], lgDash: [8, 3], dashDot: [4, 3, 1, 3], lgDashDot: [8, 3, 1, 3], sysDashDot: [3, 1, 1, 1] };
  // 1枚のスライドの図形を、SVG（塗り・輪郭・線）にする。文字・画像・印は上の層の枠に任せる
  function shapeSvg(slide, W, H, small, idp) {
    let out = '', defs = '';
    slide.shapes.forEach((sh, i) => {
      const st = sh.style, b = sh.box; if (!st || !b || sh.kind === 'pic') return;
      const fill = st.fill, line = st.line;
      const lineG = isLineGeom(st.geom) || sh.kind === 'line';
      if (!fill && !line) return;
      const d = geomPath(st, Math.max(b.w, 1), Math.max(b.h, 1)) || (lineG ? `M0 0L${b.w} ${b.h}` : null);
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const tf = [`translate(${Math.round(b.x)} ${Math.round(b.y)})`];
      if (b.rot || st.flipH || st.flipV) tf.push(`translate(${Math.round(b.w / 2)} ${Math.round(b.h / 2)})`, b.rot ? `rotate(${b.rot})` : '', `scale(${st.flipH ? -1 : 1} ${st.flipV ? -1 : 1})`, `translate(${-Math.round(b.w / 2)} ${-Math.round(b.h / 2)})`);
      const lw = Math.max(st.lw || 9525, small ? W / 300 : 0);
      const stroke = line ? ` stroke="${line.hex}" stroke-width="${lw}"${line.alpha < 1 ? ` stroke-opacity="${line.alpha}"` : ''}${st.dash && DASH[st.dash] ? ` stroke-dasharray="${DASH[st.dash].map((v) => v * lw).join(' ')}"` : ''}` : '';
      if (!d) {   // 描けない形：四角で代用（塗りは元の色）
        out += `<g transform="${tf.join(' ')}"><rect width="${Math.round(b.w)}" height="${Math.round(b.h)}" fill="${fill ? fill.hex : 'none'}"${stroke}/></g>`;
        return;
      }
      let mk = '';
      if (lineG && line && (st.tail && st.tail !== 'none' || st.head && st.head !== 'none')) {
        const id = `ah${idp || ''}${i}_${Math.round(b.x) % 100000}`;
        defs += `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="${line.hex}"/></marker>`;
        if (st.tail && st.tail !== 'none') mk += ` marker-end="url(#${id})"`;
        if (st.head && st.head !== 'none') mk += ` marker-start="url(#${id})"`;
      }
      out += `<g transform="${tf.join(' ')}"><path d="${d}" fill="${!lineG && fill ? fill.hex : 'none'}"${!lineG && fill && fill.alpha < 1 ? ` fill-opacity="${fill.alpha}"` : ''}${stroke || (lineG ? '' : ' stroke="none"')}${mk} stroke-linejoin="round"/></g>`;
    });
    return `<svg class="shp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${defs ? `<defs>${defs}</defs>` : ''}${out}</svg>`;
  }
  // 画面に出せない絵の種類の名前（拡張子から）
  const unshown = (img) => {
    let e = (img && img.ext || '').toLowerCase();
    // 拡張子より中身の印を優先（EMF を .wmf の名前で入れるソフトがある）
    const u = img && img.bytes;
    if (u && u.length > 44 && u[40] === 0x20 && u[41] === 0x45 && u[42] === 0x4d && u[43] === 0x46) e = 'emf';
    else if (u && u.length > 4 && ((u[0] === 0xd7 && u[1] === 0xcd && u[2] === 0xc6 && u[3] === 0x9a) || (u[0] === 1 && u[1] === 0 && u[2] === 9 && u[3] === 0))) e = 'wmf';
    return e === 'emf' ? 'EMF形式' : e === 'wmf' ? 'WMF形式' : /^tiff?$/.test(e) ? 'TIFF形式' : e === 'wdp' || e === 'jxr' ? 'HD Photo形式' : e ? `${e.toUpperCase()}形式` : '';
  };
  // 版5.20：旧と新で組になったスライドの、ひな形（レイアウト・マスター）の図形と、スライド自身で決めていない背景の色を比べる。
  //   見た目の指紋（種類・形・位置と大きさ（1pt単位）・文字・画像の中身・塗りと線の色・切り抜き）が違うスライドを返す。比べる中身と件数には使わない
  Z.templateSig = (s, noBg) => {
    const pt = (v) => Math.round((v || 0) / 12700);
    const shs = (s.deco || []).map((d) => [d.kind, d.style && d.style.geom, d.box ? [pt(d.box.x), pt(d.box.y), pt(d.box.w), pt(d.box.h), Math.round(d.box.rot || 0)] : null, d.text.join('\n'),
      d.img ? d.img.hash : '', d.style && d.style.fill ? d.style.fill.hex : '', d.style && d.style.line ? d.style.line.hex : '', d.style && d.style.color ? d.style.color.hex : '', d.crop || '']);
    return JSON.stringify([shs, noBg || s.bgOwn ? '' : (s.bg ? s.bg.hex : '')]);
  };
  // どちらかのスライドが背景の色を自分で決めているときは、背景の色はひな形の違いに数えない（スライド自身の変更なので）
  Z.templateDiffers = (a, b) => { const nb = !!(a.bgOwn || b.bgOwn); return Z.templateSig(a, nb) !== Z.templateSig(b, nb); };
  Z.templateDiff = (r) => r.slides.filter((s) => s.a && s.b && Z.templateDiffers(s.a, s.b));
  // スライドの絵：背景の色 → 図形の塗り・輪郭・線（SVG）→ 画像・文字と、変更の印の枠。marks：図形の番号 → 'ins'|'del'|'chg'
  function wire(model, slide, marks, small) {
    const W = model.W, H = model.H;
    // 版5.19：レイアウト・マスターの図形（フッター・ロゴ・線など）を、スライドの図形の下に描く。押せない・印も付かない
    const deco = slide.deco || [];
    const decoHtml = deco.length ? wireShapes(model, deco, null, small, true) : '';
    const shapes = wireShapes(model, slide.shapes, marks, small, false);
    const bg = slide.bg ? `background:${slide.bg.hex};` : '';
    return `<div class="wire" style="aspect-ratio:${W}/${H};container-type:inline-size;${bg}">${deco.length ? shapeSvg({ shapes: deco }, W, H, small, 'dk') : ''}${decoHtml}${shapeSvg(slide, W, H, small)}${shapes}</div>`;
  }
  function wireShapes(model, list, marks, small, isDeco) {
    const W = model.W, H = model.H;
    return list.map((sh, i) => {
      if (!sh.box) return '';
      const b = sh.box, st0 = sh.style;
      const line0 = st0 && (isLineGeom(st0.geom) || sh.kind === 'line');
      // 線は太さ 0 の枠になるので、印が見えるように少し太らせる
      const ex = line0 ? 0.4 : 0;
      const st = `left:${(b.x / W) * 100 - (b.w ? 0 : ex)}%;top:${(b.y / H) * 100 - (b.h ? 0 : ex)}%;width:${Math.max(line0 ? 0.8 : 0.5, (b.w / W) * 100)}%;height:${Math.max(line0 ? 0.8 : 0.5, (b.h / H) * 100)}%;${b.rot ? `transform:rotate(${b.rot}deg);` : ''}`;
      const mk = marks && marks[i] ? ` c-${marks[i]}` : '';
      const styled = st0 ? ' styled' : '';
      if (sh.kind === 'pic') {
        const u = mediaUrl(model, sh.img);
        let inner = '';
        if (u) {
          const c = sh.crop;
          if (c && c.some((v) => v)) {   // 切り抜き：元の画像を広げて、見せる部分だけ枠に入れる
            const kw = 1 - c[0] - c[2] || 1, kh = 1 - c[1] - c[3] || 1;
            inner = `<img alt="" class="crop" style="width:${100 / kw}%;height:${100 / kh}%;left:${(-c[0] / kw) * 100}%;top:${(-c[1] / kh) * 100}%" src="${u}">`;
          } else inner = `<img alt="" src="${u}">`;
        } else if (!small) {
          const why = sh.linked ? 'ファイルの外にリンクした画像' : unshown(sh.img) || '画像';
          inner = `<div class="nodraw">この図は表示できません（${esc(why)}）</div>`;
        } else inner = '<div class="nodraw"></div>';
        return `<div class="sh pic${mk}" data-sh="${i}" style="${st}">${inner}</div>`;
      }
      const ttl = sh.ph === 'title' || sh.ph === 'ctrTitle';
      if (small) return `<div class="sh${styled}${mk}" style="${st}">${!st0 && (sh.kind === 'chart' || sh.kind === 'object') ? '<div class="nodraw"></div>' : ''}</div>`;
      let tx = esc(sh.text.join('\n'));
      let note = '';
      if (sh.kind === 'chart') note = 'この図は表示できません（グラフ）';
      else if (sh.kind === 'object') note = `この図は表示できません（${esc(sh.objType || '埋め込み')}${sh.fallback && unshown(sh.fallback) ? '・' + unshown(sh.fallback) : ''}）`;
      else if (st0 && (st0.fill || st0.line) && !geomPath(st0, 100, 100) && !isLineGeom(st0.geom)) note = `形「${esc(GEOM_NAME[st0.geom] || st0.geom || '不明')}」は四角で代わりに描いています`;
      // 文字の見た目：大きさ（pt → スライドの幅に対する割合）、太さ、色、そろえ方、縦の位置
      let fs = ttl ? 2.6 : sh.kind === 'table' ? 1.1 : 1.5, css = '';
      if (st0) {
        const sz = st0.sz || (ttl ? 0 : sh.kind === 'sp' && sh.text.length ? 1800 : 0);   // 大きさの書いていない文字は PowerPoint の標準 18pt
        if (sz) fs = Math.max(0.6, ((sz / 100) * 12700 / W) * 100);
        if (st0.color) css += `color:${st0.color.hex};`;
        if (st0.bold) css += 'font-weight:700;';
        if (st0.algn === 'ctr') css += 'text-align:center;'; else if (st0.algn === 'r') css += 'text-align:right;';
        css += `justify-content:${st0.anchor === 'ctr' ? 'center' : st0.anchor === 'b' ? 'flex-end' : 'flex-start'};`;
      }
      return `<div class="sh${ttl ? ' ttl' : ''}${styled}${note ? ' hasnote' : ''}${mk}" data-sh="${i}" style="${st}font-size:${fs}cqw;${css}">${tx ? `<div class="t">${tx}</div>` : ''}${note ? `<div class="nodraw">${note}</div>` : ''}</div>`;
    }).join('').replace(/ data-sh="\d+"/g, isDeco ? ' data-deco="1"' : '$&').replace(/class="sh/g, isDeco ? 'class="sh deco' : 'class="sh');
  }
  Z.modes.ppt = {
    mode: 'ppt', accept: '.pptx,.pptm',
    lead: 'PowerPointのファイルを、スライドごとに比べます。スライドの<b>増減・並べ替え</b>を合わせたうえで、<b>文字</b>・<b>図形の追加と削除</b>・<b>位置や大きさ</b>・<b>画像の差し替え</b>・<b>ノート</b>の違いを示します。',
    good: ['スライドの<b>追加・削除・並べ替え</b>を合わせて、同じスライドどうしを比べる', '文字の書き換え（文字単位）、表のセルの文字', '図形・画像の<b>追加・削除</b>、<b>位置・大きさ</b>の変更（cm で表示）', '<b>画像の差し替え</b>と<b>ノート</b>（発表者メモ）の変更'],
    weak: ['画面の絵は<b>元のスライドに近い目安</b>です（図形の基本の形・塗り・線・文字の色と大きさは描きます。フォントの種類・影・グラデーション・アニメーションは再現しません。EMF・WMF形式の図、グラフ、SmartArt は「この図は表示できません」と出ます）', '色・フォント・アニメーションだけの変更は拾いません', '見た目そのものを確かめたいときは、両方をPDFに書き出して「スライドのPDF」で比べると確実です', '古い形式（.ppt）は読めません。PowerPointで .pptx に保存し直してください'],
    options: [
      { id: 'ws', label: '空白の違いは無視', def: true },
      { id: 'width', label: '全角・半角の違いは無視', def: false },
    ],
    async load(file, u8) {
      const d = Z.parsePptx(u8);
      if (!d.slides.length) throw Z.userError(`「${file.name}」にスライドが見つかりませんでした。`);
      return { ...d, infoText: `${d.slides.length} 枚のスライド` };
    },
    async compare(a, b, o, P) {
      const r = Z.comparePptx(a, b, o);
      const warns = [];
      // 版5.18：スライド番号の枠で、番号がスライドの位置どおりにずれただけの所は数えない。黙って消さず、件数を出す
      if (r.omittedNum) warns.push(`スライド番号がずれただけの所（${r.omittedNum} 枚）は、変更として数えていません（スライド番号の枠の数字が、そのスライドの位置どおりに変わったもの）。`);
      // 版5.20：ひな形（レイアウト・マスター）の図・文字・背景の色だけが変わった所は、変更の数にもCSVにも入れず、1行で知らせる
      const tm = Z.templateDiff(r);
      r.templateDiff = tm;
      if (tm.length) warns.push(`スライドの共通のひな形（レイアウト・マスター）の図・文字・背景の色が、旧版と新版で違うスライドが ${tm.length} 枚あります（${tm.slice(0, 5).map((s) => s.label).join('・')}${tm.length > 5 ? ' ほか' : ''}）。変更の数には入れていません。画面の絵で確かめてください。`);
      if (warns.length && P) P.showWarn(warns.join(' '));
      return r;
    },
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
      P.el('snote').innerHTML = `枠の色：<b style="color:var(--added)">青＝追加</b>・<b style="color:var(--removed)">赤＝削除</b>・<b style="color:var(--box)">オレンジ＝変更</b>（クリックでその変更へ）。絵は配置の目安です。${s.a && s.b && Z.templateDiffers(s.a, s.b) ? '<br>このスライドは、ひな形（レイアウト・マスター）の図・文字・背景の色が旧版と違います（変更の数には入れていません）。' : ''}${notes(s.b) || notes(s.a) ? `<br>ノート：${esc(Z.clip(notes(s.b) || notes(s.a), 160))}` : ''}`;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);

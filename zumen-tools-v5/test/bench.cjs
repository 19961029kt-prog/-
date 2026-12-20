// 図面の差分検出の検証：答えの分かっているダミー図面の組を、1ファイル版の「図面」画面で比べて採点する（jsdom + node-canvas）
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs'), path = require('path');
const DIST = process.argv[2], BENCH = process.argv[3], OUT = process.argv[4] || '/tmp/bench';
const ONLY = process.argv[5] ? process.argv[5].split(',') : null;
fs.mkdirSync(OUT, { recursive: true });
const truth = JSON.parse(fs.readFileSync(path.join(BENCH, 'truth.json'), 'utf8'));
const html = fs.readFileSync(DIST, 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function mkDom() {
  const vc = new VirtualConsole(); const logs = [];
  for (const k of ['error', 'warn']) vc.on(k, (...a) => logs.push(k + ': ' + a.map(String).join(' ')));
  vc.on('jsdomError', (e) => logs.push('jsdomError: ' + (e.message || e)));
  const dom = new JSDOM(html, { url: 'file:///tmp/zdc.html', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      const blobs = new Map(); let n = 0; const web = require('stream/web');
      for (const k of ['ReadableStream', 'WritableStream', 'TransformStream']) if (!window[k]) window[k] = web[k];
      window.TextDecoder = TextDecoder; window.TextEncoder = TextEncoder; window.ImageData = require('canvas').ImageData;
      window.__blobs = blobs; window.__downloads = [];
      const rd = (b, how) => new Promise((res, rej) => { const fr = new window.FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr[how](b); });
      window.Blob.prototype.arrayBuffer = function () { return rd(this, 'readAsArrayBuffer'); };
      window.Blob.prototype.text = function () { return rd(this, 'readAsText'); };
      window.URL.createObjectURL = (b) => { const u = 'blob:harness/' + (++n); blobs.set(u, b); return u; };
      window.URL.revokeObjectURL = () => {};
      window.HTMLAnchorElement.prototype.click = function () { window.__downloads.push({ href: this.href, name: this.download }); };
      window.Element.prototype.scrollIntoView = function () {}; window.scrollTo = () => {};
      window.eval(`window.structuredClone = function sc(v) { const seen = new Map(); const c = (x) => { if (x === null || typeof x !== 'object') return x; if (seen.has(x)) return seen.get(x); let r;
        if (ArrayBuffer.isView(x)) { const C = globalThis[x.constructor.name]; r = new C(x); } else if (x instanceof ArrayBuffer) r = x.slice(0);
        else if (Array.isArray(x)) { r = []; seen.set(x, r); for (const e of x) r.push(c(e)); return r; }
        else if (x instanceof Map) { r = new Map(); seen.set(x, r); for (const [k, e] of x) r.set(c(k), c(e)); return r; }
        else { r = {}; seen.set(x, r); for (const k of Object.keys(x)) r[k] = c(x[k]); return r; } seen.set(x, r); return r; }; return c(v); };`);
      window.__readBlob = (u) => blobs.get(u).text(); window.__blobSize = (u) => (blobs.get(u) ? blobs.get(u).size : 0);
      window.eval(`window.Worker = class {
        constructor(u) {
          if (!String(u).startsWith('blob:') || __blobSize(u) < 200 || __blobSize(u) > 400000) throw new Error('no worker');
          this.q = []; this.onmessage = null; this.onerror = null;
          const self = { postMessage: (d) => setTimeout(() => this.onmessage && this.onmessage({ data: structuredClone(d) }), 0), onmessage: null };
          this.self = self;
          __readBlob(u).then((src) => { (0, eval)('(function (self) {' + src + '\\n})')(self); this.ready = true; for (const m of this.q) this.postMessage(m); this.q = []; });
        }
        addEventListener(t, f) { if (t === 'message') this.onmessage = f; } removeEventListener() {}
        postMessage(d) { if (!this.ready) { this.q.push(d); return; } setTimeout(() => { try { this.self.onmessage({ data: structuredClone(d) }); } catch (e) { this.onerror && this.onerror({ message: String(e) }); } }, 0); }
        terminate() {}
      };`);
    } });
  return { dom, logs };
}
async function until(f, ms, label) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = f(); if (v) return v; } catch (e) {} await sleep(100); } throw new Error('timeout: ' + label); }
const parseCsv = (t) => t.replace(/^\ufeff/, '').trim().split(/\r?\n/).map((l) => { const o = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o; });
const inter = (a, b, m) => a.x - m < b.x + b.w && b.x - m < a.x + a.w && a.y - m < b.y + b.h && b.y - m < a.y + a.h;

// 3つの版の重ね合わせ（版5.6）：v1→v2（1回目）・v2→v3（2回目）をそれぞれ採点し、重ね図の色と「2回とも変わった所」も確かめる
async function threeCase(w, d, name, c) {
  const ext = c.ext || 'pdf', put = (id, v) => { const f = new w.File([fs.readFileSync(path.join(BENCH, `${c.files || name}_${v}.${ext}`))], `${c.files || name}_${v}.${ext}`);
    const inp = d.getElementById(id); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change')); };
  put('fileOld', 'v1'); put('fileNew', 'v2'); d.getElementById('v3Add').click(); put('fileV3', 'v3');
  await until(() => !d.getElementById('run').disabled && d.getElementById('dropV3').classList.contains('ready') && d.getElementById('dropNew').classList.contains('ready'), 60000, 'load3');
  await sleep(1500);
  const t0 = Date.now(); d.getElementById('run').click();
  await until(() => w.__zdcThree && !d.getElementById('run').disabled, 900000, 'run3');
  await sleep(1500);
  const ms = Date.now() - t0, steps = [];
  const G = 30, tight = (r, t) => r.x >= t.x - G && r.y >= t.y - G && r.x + r.w <= t.x + t.w + G && r.y + r.h <= t.y + t.h + G;
  for (const [i, truth] of [c.truth1, c.truth2].entries()) {
    d.getElementById('step' + i).click(); await sleep(1500);
    await until(() => d.getElementById('result').classList.contains('on'), 60000, 'step');
    const before = w.__downloads.length; d.getElementById('dlCsv').click(); await sleep(400);
    const dl = w.__downloads.slice(before).find((x) => /\.csv$/.test(x.name));
    const rows = dl ? parseCsv(await w.__blobs.get(dl.href).text()) : [['']];
    fs.writeFileSync(path.join(OUT, `${name}_step${i + 1}.csv`), rows.map((r) => r.join(',')).join('\n'));
    const head = rows[0].map((h) => h.replace(/（旧→新）/, '')), ix = (k) => head.indexOf(k);
    const rep = rows.slice(1).filter((r) => r.length > 4 && r[3] !== '変更なし').map((r) => ({ page: +((r[ix('ページ')] || '').match(/(\d+)\D*$/) || [0, 1])[1], kind: r[ix('種別')], x: +r[ix('x_mm')], y: +r[ix('y_mm')], w: +r[ix('幅_mm')], h: +r[ix('高さ_mm')], note: r[ix('内容（文字・注記の変更）')] }));
    const found = truth.map((t) => rep.some((r) => r.page === t.page && inter(r, t, 2) && tight(r, t)));
    const fp = rep.filter((r) => !truth.some((t) => r.page === t.page && inter(r, t, 4) && tight(r, t)));
    steps.push({ truth: truth.length, hit: found.filter(Boolean).length, fp: fp.length, rep, step: d.getElementById('step' + i).textContent });
  }
  const ov = [];
  for (const o of c.ov || []) {
    const sel = d.getElementById('ovPage');
    if (+sel.value !== (o.k || 1)) { sel.value = String(o.k || 1); sel.dispatchEvent(new w.Event('change')); await until(() => /重ねました/.test(d.getElementById('ovMsg').textContent) && w.__zdcOvClass(o.k || 1, 0, 0, 1, 1), 60000, 'ovpage'); }
    const n = w.__zdcOvClass(o.k || 1, o.x, o.y, o.w, o.h) || [];
    const other = [1, 2, 3, 4, 5, 6].filter((q) => q !== o.cls).reduce((a, q) => a + (n[q] || 0), 0);
    ov.push({ ...o, n, ok: (n[o.cls] || 0) >= 20 && other <= (n[o.cls] || 0) * 0.3 });
  }
  if (process.env.OVPNG) { const cv = d.getElementById('ovCv'); fs.writeFileSync(path.join(OUT, name + '_overlay.png'), Buffer.from(cv.toDataURL('image/png').split(',')[1], 'base64')); }
  const both = w.__zdcThree.both, bothOk = c.both === undefined || both === c.both;
  const hit = steps.reduce((a, q) => a + q.hit, 0), fpn = steps.reduce((a, q) => a + q.fp, 0), tr = steps.reduce((a, q) => a + q.truth, 0);
  const err = (d.getElementById('err').textContent || '').trim();
  console.log(`${name.padEnd(12)} 正解${tr} 検出${hit} 余計${fpn} 重ね図${ov.filter((o) => o.ok).length}/${ov.length} 2回とも${both}${bothOk ? '' : `（期待${c.both}）`} ${(ms / 1000).toFixed(1)}s | ${c.desc}${err ? ' | エラー:' + err : ''}`);
  steps.forEach((q, i) => { console.log(`     ${i + 1}回目 正解${q.truth} 検出${q.hit} 余計${q.fp}`); for (const r of q.rep) console.log(`       ${r.kind} (${r.x},${r.y}) ${r.w}x${r.h} ${r.note}`); });
  for (const o of ov) if (!o.ok) console.log(`     重ね図NG 色${o.cls} (${o.x},${o.y}) 数 ${o.n.join(',')}`);
  return { name, desc: c.desc, three: true, truth: tr, hit, fp: fpn, reported: steps.reduce((a, q) => a + q.rep.length, 0), steps, ov, both, bothExp: c.both, bothOk, ms, err };
}
(async () => {
  const results = [];
  for (const [name, c] of Object.entries(truth)) {
    if (ONLY && !ONLY.includes(name)) continue;
    const { dom, logs } = mkDom(); const w = dom.window, d = w.document;
    try {
      await until(() => w.ZDC && w.ZDC.shell && d.querySelectorAll('.kind').length === 6, 30000, 'start');
      w.ZDC.shell.go('drawing');
      if (c.three) { results.push(await threeCase(w, d, name, c)); w.close(); continue; }
      for (const [id, side] of [['fileOld', 'old'], ['fileNew', 'new']]) {
        const ext = c.ext || 'pdf', f = new w.File([fs.readFileSync(path.join(BENCH, `${c.files || name}_${side}.${ext}`))], `${c.files || name}_${side}.${ext}`);
        const inp = d.getElementById(id); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change'));
      }
      await until(() => !d.getElementById('run').disabled, 30000, 'load');
      await sleep(500);
      if (c.area && c.area.drag) {   // 図の上でドラッグして囲む操作を試す
        const sel = d.getElementById('area'); sel.value = c.area.mode; sel.dispatchEvent(new w.Event('change'));
        await until(() => !d.getElementById('areaPanel').hidden && d.getElementById('apCv').width > 100, 20000, 'area panel');
        const cv = d.getElementById('apCv'), PW = c.pageW_mm, PH = c.pageH_mm;
        cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: PW * 2, height: PH * 2, right: PW * 2, bottom: PH * 2 });
        const ev = (t, x, y) => { const e = new w.MouseEvent(t, { bubbles: true, clientX: x * 2, clientY: y * 2 }); e.pointerId = 1; d.getElementById('apWrap').dispatchEvent(e); };
        ev('pointerdown', c.area.x + c.area.w, c.area.y + c.area.h); ev('pointermove', (c.area.x * 2 + c.area.w) / 2, c.area.y + 5); ev('pointermove', c.area.x, c.area.y); ev('pointerup', c.area.x, c.area.y);
        d.getElementById('apOk').click(); await sleep(200);
        const got = ['areaX', 'areaY', 'areaW', 'areaH'].map((id) => +d.getElementById(id).value);
        console.log(`     ドラッグで囲んだ範囲：${got.join(', ')}（期待 ${[c.area.x, c.area.y, c.area.w, c.area.h].join(', ')}）／パネル ${d.getElementById('areaPanel').hidden ? '閉じた' : '開いたまま'}／${d.getElementById('areaInfo').textContent}`);
      } else if (c.area) {   // 比べる範囲（版5.3）
        const set = (id, v) => { const el = d.getElementById(id); el.value = v; el.dispatchEvent(new w.Event(id === 'area' ? 'change' : 'input')); };
        set('areaX', c.area.x); set('areaY', c.area.y); set('areaW', c.area.w); set('areaH', c.area.h); set('area', c.area.mode);
        await sleep(200);
      }
      if (c.manual) {   // 手動の位置合わせ（版5.4）：旧版→新版の順にクリックして「この合わせ方で比べる」
        const sel = d.getElementById('align'); sel.value = 'manual'; sel.dispatchEvent(new w.Event('change'));
        await until(() => !d.getElementById('alPanel').hidden && d.getElementById('alCvN').width > 100, 30000, 'align panel');
        const geo = { o: [c.pageW_mm, c.pageH_mm], n: [c.newW_mm || c.pageW_mm, c.newH_mm || c.pageH_mm] };
        for (const k of ['o', 'n']) { const cv = d.getElementById(k === 'o' ? 'alCvO' : 'alCvN'); const [gw, gh] = geo[k]; cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: gw * 2, height: gh * 2 }); }
        const click = (id, x, y) => { const e = new w.MouseEvent('pointerdown', { bubbles: true, clientX: x * 2, clientY: y * 2 }); d.getElementById(id).dispatchEvent(e); };
        for (const p of c.manual) { click('alWrapO', p.o[0], p.o[1]); click('alWrapN', p.n[0], p.n[1]); }
        const ta = Date.now(); d.getElementById('alOk').click();
        await until(() => /手動で合わせます/.test(d.getElementById('alState').textContent) || /合わせられません/.test(d.getElementById('alInfo').textContent), 300000, 'align fit');
        console.log(`     手動の位置合わせ（${((Date.now() - ta) / 1000).toFixed(1)}秒）：${d.getElementById('alInfo').textContent.replace(/\n/g, ' ／ ')}`);
        if (process.env.ALPNG) { const cv = d.getElementById('alPreview'); fs.writeFileSync(path.join(OUT, name + '_align.png'), cv.toBuffer ? cv.toBuffer('image/png') : Buffer.from('')); }
      }
      const t0 = Date.now();
      d.getElementById('run').click();
      await until(() => d.getElementById('result').classList.contains('on') && !w.document.title.includes('%') && !d.getElementById('run').disabled, 600000, 'run');
      await sleep(1200);
      const ms = Date.now() - t0;
      d.getElementById('dlCsv').click(); await sleep(300);
      const dl = w.__downloads.find((x) => /\.csv$/.test(x.name));
      const rows = dl ? parseCsv(await w.__blobs.get(dl.href).text()) : [['']];
      const head = rows[0].map((h) => h.replace(/（旧→新）/, '')), body = rows.slice(1).filter((r) => r.length > 4 && r[3] !== '変更なし');
      const ix = (k) => head.indexOf(k);
      const rep = body.map((r) => ({ pageLabel: r[ix('ページ')], page: +((r[ix('ページ')] || '').match(/(\d+)\D*$/) || [0, 1])[1], kind: r[ix('種別')], x: +r[ix('x_mm')], y: +r[ix('y_mm')], w: +r[ix('幅_mm')], h: +r[ix('高さ_mm')], note: r[ix('内容（文字・注記の変更）')] }));
      const M = 2;
      // 枠が正解の場所から 30mm を超えてはみ出すもの（ページの大半を囲む枠など）は「当たり」に数えず、誤検出に数える（版5.4の追加検証から）
      const G = 30, tight = (r, t) => r.x >= t.x - G && r.y >= t.y - G && r.x + r.w <= t.x + t.w + G && r.y + r.h <= t.y + t.h + G;
      const found = c.truth.map((t) => rep.some((r) => (r.page === t.page) && inter(r, t, M) && tight(r, t)));
      const fp = rep.filter((r) => !c.truth.some((t) => r.page === t.page && inter(r, t, 4) && tight(r, t)));
      // 範囲の外の変更を出していないか：範囲だけ → 枠が範囲から 0.5mm を超えてはみ出す／除く → 枠の中心が除いた範囲の中。出してはいけない場所（forbid）に重なる枠も数える
      const A = c.area, E = 0.5;
      const outside = !A ? [] : rep.filter((r) => A.mode === 'in'
        ? (r.x < A.x - E || r.y < A.y - E || r.x + r.w > A.x + A.w + E || r.y + r.h > A.y + A.h + E)
        : (r.x + r.w / 2 > A.x && r.x + r.w / 2 < A.x + A.w && r.y + r.h / 2 > A.y && r.y + r.h / 2 < A.y + A.h));
      const forbid = rep.filter((r) => (c.forbid || []).some((t) => inter(r, t, 0)));
      const summary = (d.getElementById('summary').textContent || '').replace(/\s+/g, ' ').trim();
      const err = (d.getElementById('err').textContent || '').trim(), warn = (d.getElementById('warn').textContent || '').trim();
      results.push({ name, desc: c.desc, area: c.area || null, outside: outside.length, forbid: forbid.length, truth: c.truth.length, hit: found.filter(Boolean).length, fp: fp.length, reported: rep.length, ms, summary, err, warn, rep, fpList: fp });
      fs.writeFileSync(path.join(OUT, name + '.csv'), rows.map((r) => r.join(',')).join('\n'));
      if (process.env.REPORT) {   // 差分レポート（PDF）も作れるか
        const before = w.__downloads.length; d.getElementById('dlPdf').click();
        await until(() => w.__downloads.length > before || /作れません/.test(d.getElementById('pdfStatus').textContent), 300000, 'report');
        const t = w.__downloads.slice(before).find((x) => /\.pdf$/.test(x.name));
        if (t) fs.writeFileSync(path.join(OUT, name + '_report.pdf'), Buffer.from(await w.__blobs.get(t.href).arrayBuffer()));
        console.log(`     差分レポート：${d.getElementById('pdfStatus').textContent}`);
      }
      if (process.env.CLOUD && rep.length) {   // 雲マーク付き注釈PDF（版5.3）を書き出して保存
        const shaBefore = require('crypto').createHash('sha256').update(fs.readFileSync(path.join(BENCH, `${c.files || name}_new.${c.ext || 'pdf'}`))).digest('hex');
      const before = w.__downloads.length, tc = Date.now(); d.getElementById('dlCloud').click();
        await until(() => w.__downloads.length > before || /作れません/.test(d.getElementById('pdfStatus').textContent), 120000, 'cloud');
        const t = w.__downloads.slice(before).find((x) => /\.pdf$/.test(x.name));
        if (t) { fs.writeFileSync(path.join(OUT, name + '_cloud.pdf'), Buffer.from(await w.__blobs.get(t.href).arrayBuffer())); fs.writeFileSync(path.join(OUT, name + '_cloud.json'), JSON.stringify({ ...(w.__zdcLastCloud || {}), files: c.files || name, ms: Date.now() - tc, src_sha: require('crypto').createHash('sha256').update(fs.readFileSync(path.join(BENCH, `${c.files || name}_new.${c.ext || 'pdf'}`))).digest('hex'), src_sha_before: shaBefore })); console.log(`     雲マーク付きPDF：${d.getElementById('pdfStatus').textContent}`); }
        else console.log(`     雲マーク付きPDF 失敗：${d.getElementById('pdfStatus').textContent}`);
      }
      const tb = d.getElementById('dlTextCsv');
      if (tb) { const before = w.__downloads.length; tb.click(); await sleep(300); const t = w.__downloads.slice(before).find((x) => /\.csv$/.test(x.name));
        if (t) { const tr = parseCsv(await w.__blobs.get(t.href).text()); fs.writeFileSync(path.join(OUT, name + '_text.csv'), tr.map((r) => r.join(',')).join('\n'));
          const tl = tr.slice(1).filter((r) => r.length > 3 && r[2] !== '文字の変更なし'); if (tl.length) console.log(`     文字の変更一覧 ${tl.length}件: ` + tl.map((r) => `${r[2]}[${r[3]}→${r[4]}]`).join(' ')); } }
      console.log(`${name.padEnd(12)} 正解${c.truth.length} 検出${found.filter(Boolean).length} 余計${fp.length} 報告${rep.length}${A ? ` 範囲外${outside.length + forbid.length}` : ''} ${(ms / 1000).toFixed(1)}s | ${c.desc}${err ? ' | エラー:' + err : ''}`);
      if (process.env.STAT && w.__zdcStat) console.log('     STAT ' + JSON.stringify(w.__zdcStat));
      for (const r of rep) console.log(`     ${r.pageLabel} ${r.kind} (${r.x},${r.y}) ${r.w}x${r.h} ${r.note}`);
    } catch (e) {
      console.log(`${name.padEnd(12)} 失敗 ${e.message} ${logs.slice(-3).join(' / ')}`);
      results.push({ name, desc: c.desc, failed: e.message });
    }
    w.close();
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
  process.exit(0);
})();

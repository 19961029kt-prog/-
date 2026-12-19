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

(async () => {
  const results = [];
  for (const [name, c] of Object.entries(truth)) {
    if (ONLY && !ONLY.includes(name)) continue;
    const { dom, logs } = mkDom(); const w = dom.window, d = w.document;
    try {
      await until(() => w.ZDC && w.ZDC.shell && d.querySelectorAll('.kind').length === 6, 30000, 'start');
      w.ZDC.shell.go('drawing');
      for (const [id, side] of [['fileOld', 'old'], ['fileNew', 'new']]) {
        const f = new w.File([fs.readFileSync(path.join(BENCH, `${name}_${side}.pdf`))], `${name}_${side}.pdf`);
        const inp = d.getElementById(id); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); inp.dispatchEvent(new w.Event('change'));
      }
      await until(() => !d.getElementById('run').disabled, 30000, 'load');
      await sleep(500);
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
      const found = c.truth.map((t) => rep.some((r) => (r.page === t.page) && inter(r, t, M)));
      const fp = rep.filter((r) => !c.truth.some((t) => r.page === t.page && inter(r, t, 4)));
      const summary = (d.getElementById('summary').textContent || '').replace(/\s+/g, ' ').trim();
      const err = (d.getElementById('err').textContent || '').trim(), warn = (d.getElementById('warn').textContent || '').trim();
      results.push({ name, desc: c.desc, truth: c.truth.length, hit: found.filter(Boolean).length, fp: fp.length, reported: rep.length, ms, summary, err, warn, rep, fpList: fp });
      fs.writeFileSync(path.join(OUT, name + '.csv'), rows.map((r) => r.join(',')).join('\n'));
      const tb = d.getElementById('dlTextCsv');
      if (tb) { const before = w.__downloads.length; tb.click(); await sleep(300); const t = w.__downloads.slice(before).find((x) => /\.csv$/.test(x.name));
        if (t) { const tr = parseCsv(await w.__blobs.get(t.href).text()); fs.writeFileSync(path.join(OUT, name + '_text.csv'), tr.map((r) => r.join(',')).join('\n'));
          const tl = tr.slice(1).filter((r) => r.length > 3 && r[2] !== '文字の変更なし'); if (tl.length) console.log(`     文字の変更一覧 ${tl.length}件: ` + tl.map((r) => `${r[2]}[${r[3]}→${r[4]}]`).join(' ')); } }
      console.log(`${name.padEnd(12)} 正解${c.truth.length} 検出${found.filter(Boolean).length} 余計${fp.length} 報告${rep.length} ${(ms / 1000).toFixed(1)}s | ${c.desc}${err ? ' | エラー:' + err : ''}`);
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

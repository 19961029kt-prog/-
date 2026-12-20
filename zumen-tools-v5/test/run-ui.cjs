// 1ファイル版を jsdom + node-canvas で動かして、6種類の比較を一通り試す（本物のブラウザではない）
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs'), path = require('path');
const DIST = process.argv[2] || path.join(__dirname, '..', 'dist', '図面差分チェッカー_v5.0.html');
const OUT = process.argv[3] || '/tmp/v5out';
const only = process.argv[4] || '';
fs.mkdirSync(OUT, { recursive: true });
const S = path.join(__dirname, '..', 'samples');
const vc = new VirtualConsole(); const logs = [];
for (const k of ['error', 'warn', 'log', 'info']) vc.on(k, (...a) => logs.push(k + ': ' + a.map(String).join(' ')));
vc.on('jsdomError', (e) => logs.push('jsdomError: ' + (e.message || e)));
// SPFx 版を試すときは、DIST に SharePoint 版のビルド結果のフォルダ（ClientSideAssets）を渡す
const SPFX = fs.statSync(DIST).isDirectory();
const dom = new JSDOM(SPFX ? '<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>テスト用ページ</title></head><body><div id="host"></div></body></html>' : fs.readFileSync(DIST, 'utf8'), {
  url: SPFX ? 'file://' + path.join(DIST, 'page.html') + (process.env.ZDC_WORKER ? '?zdcWorker=' + process.env.ZDC_WORKER : '') : 'file:///tmp/zdc.html', runScripts: 'dangerously', resources: SPFX ? 'usable' : undefined, pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(window) {
    const blobs = new Map(); let n = 0;
    const web = require('stream/web');
    for (const k of ['ReadableStream', 'WritableStream', 'TransformStream']) if (!window[k]) window[k] = web[k];
    window.TextDecoder = TextDecoder; window.TextEncoder = TextEncoder;
    window.ImageData = require('canvas').ImageData;
    window.__blobs = blobs; window.__downloads = []; window.__opened = [];
    const rd = (b, how) => new Promise((res, rej) => { const fr = new window.FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr[how](b); });
    window.Blob.prototype.arrayBuffer = function () { return rd(this, 'readAsArrayBuffer'); };
    window.Blob.prototype.text = function () { return rd(this, 'readAsText'); };
    window.URL.createObjectURL = (b) => { const u = 'blob:harness/' + (++n); blobs.set(u, b); return u; };
    window.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () { window.__downloads.push({ href: this.href, name: this.download }); };
    window.Element.prototype.scrollIntoView = function () {};
    window.scrollTo = () => {};
    window.open = () => null;
    window.eval(`window.structuredClone = function sc(v) { const seen = new Map(); const c = (x) => { if (x === null || typeof x !== 'object') return x; if (seen.has(x)) return seen.get(x); let r;
      if (ArrayBuffer.isView(x)) { const C = globalThis[x.constructor.name]; r = new C(x); } else if (x instanceof ArrayBuffer) r = x.slice(0);
      else if (Array.isArray(x)) { r = []; seen.set(x, r); for (const e of x) r.push(c(e)); return r; }
      else if (x instanceof Map) { r = new Map(); seen.set(x, r); for (const [k, e] of x) r.set(c(k), c(e)); return r; }
      else { r = {}; seen.set(x, r); for (const k of Object.keys(x)) r[k] = c(x[k]); return r; } seen.set(x, r); return r; }; return c(v); };`);
    // Worker の代わり：小さい（起動確認用）と PDF.js のものは「使えない」扱い、図面の画像処理は同じウィンドウで動かす
    window.__readBlob = (u) => blobs.get(u).text();
    window.__blobSize = (u) => (blobs.get(u) ? blobs.get(u).size : 0);
    window.eval(`window.Worker = class {
      constructor(u) {
        if (!String(u).startsWith('blob:') || __blobSize(u) < 200 || __blobSize(u) > 400000) throw new Error('no worker');
        this.q = []; this.onmessage = null; this.onerror = null;
        const self = { postMessage: (d) => setTimeout(() => this.onmessage && this.onmessage({ data: structuredClone(d) }), 0), onmessage: null };
        this.self = self;
        __readBlob(u).then((src) => { (0, eval)('(function (self) {' + src + '\\n})')(self); this.ready = true; for (const m of this.q) this.postMessage(m); this.q = []; });
      }
      addEventListener(t, f) { if (t === 'message') this.onmessage = f; }
      removeEventListener() {}
      postMessage(d) { if (!this.ready) { this.q.push(d); return; } setTimeout(() => { try { this.self.onmessage({ data: structuredClone(d) }); } catch (e) { this.onerror && this.onerror({ message: String(e) }); } }, 0); }
      terminate() {}
    };`);
  },
});
const w = dom.window, d = w.document;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms, label) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = f(); if (v) return v; } catch (e) {} await sleep(100); } throw new Error('timeout: ' + label); }
const file = (p) => new w.File([fs.readFileSync(p)], path.basename(p), { lastModified: Date.now() });
const setInput = (input, f) => { Object.defineProperty(input, 'files', { value: [f], configurable: true }); input.dispatchEvent(new w.Event('change')); };
const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
async function saveDownloads(prefix) {
  for (const dl of w.__downloads.splice(0)) {
    const buf = Buffer.from(await w.__blobs.get(dl.href).arrayBuffer());
    const fn = path.join(OUT, prefix + '_' + dl.name.replace(/[\/\\]/g, '_'));
    fs.writeFileSync(fn, buf); console.log('  保存:', path.basename(fn), buf.length, 'bytes');
  }
}
async function docMode(id, a, b) {
  console.log(`\n=== ${id} ===`);
  w.ZDC.shell.go(id);
  const root = d.getElementById('view-' + id);
  setInput(root.querySelector('[data-file="a"]'), file(path.join(S, a)));
  setInput(root.querySelector('[data-file="b"]'), file(path.join(S, b)));
  await until(() => !root.querySelector('[data-act="run"]').disabled, 60000, id + ' load');
  console.log('  読込:', txt(root.querySelector('[data-info="a"]')), '/', txt(root.querySelector('[data-info="b"]')));
  root.querySelector('[data-act="run"]').click();
  await until(() => root.querySelector('[data-el="res"]').classList.contains('on') && !root.querySelector('[data-el="prog"]').classList.contains('on'), 120000, id + ' run');
  await sleep(300);
  console.log('  集計:', txt(root.querySelector('[data-el="summary"]')));
  const err = txt(root.querySelector('[data-el="err"].on')); if (err) console.log('  エラー:', err);
  const warn = txt(root.querySelector('[data-el="warn"].on')); if (warn) console.log('  注意:', warn);
  const list = [...root.querySelectorAll('[data-el="dlist"] tr[data-no]')].map((tr) => txt(tr));
  console.log('  一覧:', list.length, '件'); for (const l of list.slice(0, 12)) console.log('   -', l);
  // 1件目を選ぶ・確認済みにする
  const tr = root.querySelector('[data-el="dlist"] tr[data-no]');
  if (tr) { tr.click(); await sleep(800); console.log('  選択:', txt(root.querySelector('[data-el="selbox"]')).slice(0, 160)); const ck = root.querySelector('[data-el="selbox"] input[type=checkbox]'); ck.checked = true; ck.dispatchEvent(new w.Event('change')); await sleep(400); console.log('  進み:', txt(root.querySelector('[data-el="ckprog"]'))); }
  root.querySelector('[data-act="csv"]').click(); root.querySelector('[data-act="report"]').click();
  await saveDownloads(id);
  fs.writeFileSync(path.join(OUT, id + '_body.html'), root.querySelector('[data-el="body"]').innerHTML);
  return root;
}
(async () => {
  if (SPFX) {
    w.define = (id, deps, factory) => {
      class BaseClientSideWebPart { }
      const mod = factory({ Version: { parse: () => ({}) } }, { BaseClientSideWebPart });
      const wp = new mod.default(); wp.domElement = d.getElementById('host'); wp.render();
    };
    const main = fs.readdirSync(DIST).find((f) => /^zumen-diff-checker-web-part_.*\.js$/.test(f));
    const sc = d.createElement('script'); sc.src = 'file://' + path.join(DIST, main); d.head.appendChild(sc);
    await until(() => d.querySelector('.zdc-root') && d.querySelector('.zdc-root').dataset.zdcMode, 60000, 'spfx env');
    console.log('SPFx:', d.querySelector('.zdc-foot').textContent);
  }
  await until(() => w.ZDC && w.ZDC.env && d.querySelectorAll('.kind').length === 6, 30000, 'start');
  console.log('起動: mode=', w.ZDC.env.mode, '| 種類のボタン:', [...d.querySelectorAll('.kind b')].map((b) => b.textContent).join('・'));
  const cases = { pdftext: ['old_text.pdf', 'new_text.pdf'], word: ['old.docx', 'new.docx'], excel: ['old.xlsx', 'new.xlsx'], ppt: ['old.pptx', 'new.pptx'], pdfslides: ['old_slides.pdf', 'new_slides.pdf'] };
  for (const [id, [a, b]] of Object.entries(cases)) if (!only || only === id) await docMode(id, a, b);
  if (!only || only === 'csv') await docMode('excel', 'old.csv', 'new.csv');
  if (!only || only === 'wrong') {
    console.log('\n=== 違う種類のファイル ===');
    w.ZDC.shell.go('word'); const root = d.getElementById('view-word');
    setInput(root.querySelector('[data-file="a"]'), file(path.join(S, 'old.xlsx'))); await sleep(300);
    console.log('  ', txt(root.querySelector('[data-el="err"]')));
  }
  if (!only || only === 'drawing') {
    console.log('\n=== drawing（版4.4） ===');
    w.ZDC.shell.go('drawing');
    setInput(d.getElementById('fileOld'), file(path.join(__dirname, 'pdf', 'old.pdf')));
    setInput(d.getElementById('fileNew'), file(path.join(__dirname, 'pdf', 'new.pdf')));
    await until(() => !d.getElementById('run').disabled, 30000, 'drawing load');
    d.getElementById('run').click();
    await until(() => d.getElementById('result').classList.contains('on') && !w.document.title.includes('%') && !d.getElementById('run').disabled, 300000, 'drawing run');
    await sleep(1500);
    console.log('  集計:', txt(d.getElementById('summary')).slice(0, 200));
    d.getElementById('dlCsv').click(); await sleep(300); d.getElementById('dlPdf').click();
    await until(() => w.__downloads.some((x) => /\.pdf$/.test(x.name)), 120000, 'drawing pdf');
    await saveDownloads('drawing');
    console.log('  エラー:', txt(d.getElementById('err')) || '(なし)');
  }
  if (!only || only === 'quick') {
    console.log('\n=== トップに2つ置く（種類の見分け） ===');
    for (const [a, b] of [['old_text.pdf', 'new_text.pdf'], ['old_slides.pdf', 'new_slides.pdf'], ['old.pptx', 'new.pptx'], [path.join('..', 'test', 'pdf', 'old.pdf'), path.join('..', 'test', 'pdf', 'new.pdf')]]) {
      w.ZDC.shell.go('home'); const inp = d.getElementById('quickFile');
      Object.defineProperty(inp, 'files', { value: [file(path.join(S, b)), file(path.join(S, a))], configurable: true }); inp.dispatchEvent(new w.Event('change'));
      await until(() => w.ZDC.shell.current() !== 'home', 20000, 'quick ' + a);
      const cur = w.ZDC.shell.current();
      const note = cur === 'drawing' ? txt(d.getElementById('drawAuto')) : txt(d.querySelector(`#view-${cur} [data-el="auto"]`));
      console.log(`  ${a} → ${cur}：${note.slice(0, 120)}`);
      await sleep(1500);
    }
  }
  if (!only || only === 'dxf') {   // 版5.5：DXF
    console.log('\n=== DXF（版5.5） ===');
    const B = path.join(__dirname, '..', 'bench_dxf');
    w.ZDC.shell.go('home'); const inp = d.getElementById('quickFile');
    Object.defineProperty(inp, 'files', { value: [file(path.join(B, 'd_text_new.dxf')), file(path.join(B, 'd_text_old.dxf'))], configurable: true }); inp.dispatchEvent(new w.Event('change'));
    await until(() => w.ZDC.shell.current() !== 'home', 20000, 'quick dxf');
    console.log(`  トップに2つのDXF → ${w.ZDC.shell.current()}：${txt(d.getElementById('drawAuto')).slice(0, 80)}`);
    await until(() => /d_text_old\.dxf（DXF/.test(txt(d.getElementById('nameOld'))) && /d_text_new\.dxf（DXF/.test(txt(d.getElementById('nameNew'))) && !d.getElementById('run').disabled, 30000, 'dxf load');
    await sleep(1500);
    console.log(`  旧版：${txt(d.getElementById('nameOld'))}／新版：${txt(d.getElementById('nameNew'))}`);
    d.getElementById('run').click();
    await until(() => d.getElementById('result').classList.contains('on') && !w.document.title.includes('%') && !d.getElementById('run').disabled, 120000, 'dxf run');
    await sleep(800);
    console.log(`  結果：${txt(d.getElementById('summary')).slice(0, 100)}`);
    console.log(`  一覧：${txt(d.querySelector('#list tbody, #list')).slice(0, 160)}`);
    const junkp = (n, bytes) => { const p = path.join(OUT, n); fs.writeFileSync(p, bytes); return p; };
    for (const [label, p] of [['DWG', junkp('図面.dwg', Buffer.concat([Buffer.from('AC1032'), Buffer.alloc(2000)]))], ['バイナリDXF', junkp('bin.dxf', Buffer.concat([Buffer.from('AutoCAD Binary DXF\r\n\x1a\x00'), Buffer.alloc(500)]))],
      ['空のDXF', junkp('empty.dxf', Buffer.from('  0\nSECTION\n  2\nENTITIES\n  0\nENDSEC\n  0\nEOF\n'))], ['壊れたDXF', junkp('broken.dxf', Buffer.from('これはDXFではありません'))]]) {
      d.getElementById('err').classList.remove('on');
      setInput(d.getElementById('fileNew'), file(p)); await sleep(1500);
      console.log(`  ${label}：${txt(d.getElementById('err')).slice(0, 140) || '(エラーなし)'}`);
    }
    // レイアウト（版5.7）：ページの名前がファイル名の横とページの選択欄に出るか
    { const P = path.join(__dirname, '..', 'bench_paper'); setInput(d.getElementById('fileOld'), file(path.join(P, 'p_detail_old.dxf'))); setInput(d.getElementById('fileNew'), file(path.join(P, 'p_detail_new.dxf')));
      await until(() => /p_detail_new\.dxf（DXF/.test(txt(d.getElementById('nameNew'))) && !d.getElementById('run').disabled, 30000, 'paper load'); await sleep(1500);
      console.log(`  レイアウト：${txt(d.getElementById('nameOld'))}／ページの選択欄：${[...d.getElementById('page').options].map((o) => o.text).join('・')}`);
      console.log(`  位置合わせの説明：${txt(d.getElementById('alState'))}`); }
    // DXF と PDF の組み合わせ（PDFに戻したときに DXF の枠が残らないか）
    setInput(d.getElementById('fileOld'), file(path.join(B, 'd_same_old.dxf'))); setInput(d.getElementById('fileNew'), file(path.join(__dirname, 'pdf', 'old.pdf')));
    await sleep(3000); console.log(`  DXFとPDF：旧版 ${txt(d.getElementById('nameOld')).slice(0, 50)}／新版 ${txt(d.getElementById('nameNew')).slice(0, 40)}／比較ボタン ${d.getElementById('run').disabled ? '押せない' : '押せる'}`);
  }
  if (only === 'edge') {
    const tmp = fs.mkdtempSync('/tmp/zdc-edge-');
    const junk = (name, n) => { const f = path.join(tmp, name); fs.writeFileSync(f, n ? Buffer.from(Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256)) : Buffer.alloc(0)); return f; };
    const cases = { pdftext: 'old_text.pdf', pdfslides: 'old_slides.pdf', word: 'old.docx', excel: 'old.xlsx', ppt: 'old.pptx' };
    const ext = { pdftext: 'pdf', pdfslides: 'pdf', word: 'docx', excel: 'xlsx', ppt: 'pptx' };
    for (const [id, f] of Object.entries(cases)) {
      for (const [label, a, b] of [['同じファイル', path.join(S, f), path.join(S, f)], ['壊れたファイル', path.join(S, f), junk('broken.' + ext[id], 5000)], ['空のファイル', path.join(S, f), junk('empty.' + ext[id], 0)], ['パスワード付き', path.join(S, f), (() => { const p2 = path.join(tmp, 'locked.' + ext[id]); fs.writeFileSync(p2, Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(4000)])); return p2; })()]]) {
        w.ZDC.shell.go(id); const root = d.getElementById('view-' + id);
        root.querySelector('[data-el="err"]').classList.remove('on');
        setInput(root.querySelector('[data-file="a"]'), file(a)); setInput(root.querySelector('[data-file="b"]'), file(b));
        const t0 = Date.now();
        await until(() => !root.querySelector('[data-act="run"]').disabled || root.querySelector('[data-el="err"]').classList.contains('on') || Date.now() - t0 > 20000, 25000, 'edge ' + id);
        let out;
        if (!root.querySelector('[data-act="run"]').disabled) {
          root.querySelector('[data-act="run"]').click();
          await until(() => root.querySelector('[data-el="res"]').classList.contains('on') && !root.querySelector('[data-el="prog"]').classList.contains('on'), 60000, 'edge run ' + id);
          out = '結果：' + txt(root.querySelector('[data-el="summary"]')).slice(0, 60);
        } else out = 'エラー：' + txt(root.querySelector('[data-el="err"]')) + ' / 比較ボタン：' + (root.querySelector('[data-act="run"]').disabled ? '押せない' : '押せる') + ' / ' + txt(root.querySelector('[data-el="hint"]'));
        console.log(`  ${id} ${label}：${out}`);
      }
    }
    // 図面：同じファイル・壊れたファイル
    for (const [label, b] of [['同じファイル', path.join(__dirname, 'pdf', 'old.pdf')], ['壊れたファイル', junk('broken.pdf', 5000)]]) {
      w.ZDC.shell.go('drawing'); d.getElementById('err').classList.remove('on');
      setInput(d.getElementById('fileOld'), file(path.join(__dirname, 'pdf', 'old.pdf'))); setInput(d.getElementById('fileNew'), file(b));
      await sleep(3000);
      if (!d.getElementById('run').disabled && label === '同じファイル') {
        d.getElementById('run').click();
        await until(() => d.getElementById('result').classList.contains('on') && !w.document.title.includes('%') && !d.getElementById('run').disabled, 120000, 'drawing same');
        await sleep(1000);
        console.log(`  drawing ${label}：結果：${txt(d.getElementById('summary')).slice(0, 60)}`);
      } else console.log(`  drawing ${label}：エラー：${txt(d.getElementById('err'))} / 比較ボタン：${d.getElementById('run').disabled ? '押せない' : '押せる'}`);
    }
  }
  const bad = logs.filter((l) => /error|Error/.test(l) && !/Not implemented|scrollTo|Could not parse CSS/.test(l));
  console.log('\nログの中のエラー:', bad.length); for (const l of bad.slice(0, 20)) console.log('  ', l.slice(0, 300));
  process.exit(0);
})().catch((e) => { console.error('FAILED', e); console.error(logs.slice(-25).join('\n')); process.exit(1); });

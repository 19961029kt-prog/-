// 版5を1つの HTML ファイルにまとめる（オフラインで動く。外部のサイトには何も取りに行かない）
//   node tools/build.mjs [出力先]
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = '5.40', DATE = '2026-12-24';
// DWG=acadrust：DWG を読む試作版（acadrust、MPL-2.0。tools/dwg-wasm-rs を先に cargo build）
// DWG=libredwg：比べるための対照の試作版（LibreDWG を WebAssembly にした @mlightcad/libredwg-web、GPL-3.0）。どちらも本体とは別のファイル
const DWG = process.env.DWG === '1' ? 'libredwg' : (process.env.DWG || '');
if (DWG && !['acadrust', 'libredwg'].includes(DWG)) throw new Error('DWG は acadrust か libredwg');
const out = process.argv[2] || join(root, 'dist', DWG === 'acadrust' ? `SABUN_v${VERSION}_DWG試作.html` : DWG === 'libredwg' ? `SABUN_v${VERSION}_DWG試作_LibreDWG対照.html` : `SABUN_v${VERSION}.html`);
const nm = (p) => join(root, 'node_modules', p);
const rd = (p) => readFileSync(p, 'utf8');
const between = (s, a, b) => { const i = s.indexOf(a); if (i < 0) throw new Error('見つからない: ' + a); const j = s.indexOf(b, i + a.length); if (j < 0) throw new Error('見つからない: ' + b); return s.slice(i + a.length, j); };
const once = (s, from, to, label) => { const n = s.split(from).length - 1; if (n !== 1) throw new Error(`置き換え「${label}」の対象が ${n} か所`); return s.replace(from, () => to); };
const safe = (s) => s.replace(/<\/script/gi, '<\\/script');

// ---------- 版4.4（図面の比較）を取り出す ----------
const v44 = rd(join(root, 'src', 'v44.html'));
const css44 = between(v44, '<style>', '</style>');
let markup = between(v44, '<main>', '</main>');
markup = once(markup, between(markup, '', '</h1>') + '</h1>', '', '見出し（版の表示）');
markup = once(markup, '<li><b>Word・Excelなどの文書</b>：1行増えると後ろが全部ずれて、全部「変更」になります</li>',
  '<li><b>Word・Excel・PowerPoint・文章のPDF</b>：この画面では1行増えると後ろが全部ずれます。<button type="button" class="linkbtn" data-goto="home">トップ</button>で種類を選ぶと、文書に合った比べ方ができます</li>', '苦手なこと（文書）');
const workerSrc = between(v44, '<script id="workerSrc" type="text/plain">', '</script>');
let main44 = between(v44, "<script>\n'use strict';\n(() => {", '})();\n</script>\n</body>');
main44 = once(main44, "const PDFJS = 'vendor/pdfjs-3.11.174/';\n  pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.js`;",
  'const pdfjsLib = window.ZDC.env.pdfjsLib;   // 同梱の PDF.js（起動のしかたは ZDC.env が決める）', 'PDF.js');
main44 = once(main44, "      cMapUrl: new URL(`${PDFJS}cmaps/`, location.href).href, cMapPacked: true,\n      standardFontDataUrl: new URL(`${PDFJS}standard_fonts/`, location.href).href,\n",
  '      ...window.ZDC.env.docOptions,   // 日本語の文字の対応表と標準フォントは同梱のもの\n', 'CMap と標準フォント');
{
  const a = main44.indexOf('  let pdfLibReady = null;\n  function loadPdfLib() {'), endMark = '    return pdfLibReady;\n  }\n', b = main44.indexOf(endMark, a);
  if (a < 0 || b < 0) throw new Error('loadPdfLib が見つかりません');
  main44 = main44.slice(0, a) + '  function loadPdfLib() { return window.ZDC.env.loadPdfLib(); }   // 同梱の pdf-lib\n' + main44.slice(b + endMark.length);
}
main44 = once(main44, '  // @@DXF@@\n', rd(join(root, 'src', 'dxf.js')), 'DXF');   // 版5.5：DXF を読む
for (const bad of ['PDFJS', 'vendor/']) if (main44.includes(bad)) throw new Error('置き換え漏れ: ' + bad);

// ---------- 同梱する部品 ----------
const pdfjs = nm('pdfjs-dist');
const pack = (dir, re, strip) => { const o = {}; for (const f of readdirSync(dir).sort()) if (re.test(f)) o[strip ? f.replace(re, '') : f] = readFileSync(join(dir, f)).toString('base64'); return o; };
// 版5.40：PDFの日本語の字。IPAex明朝（ipaexm.ttf、IPAフォントライセンスv1.0）を、名前も中身も変えずに入れる（運ぶ間だけ deflate で縮め、使うときに元に戻す）。許諾書も一緒に入れる
const { deflateSync } = await import('fflate');
const ipaexB64 = Buffer.from(deflateSync(readFileSync(join(root, 'vendor', 'ipaexfont', 'ipaexm.ttf')), { level: 9 })).toString('base64');
const cmaps = pack(join(pdfjs, 'cmaps'), /\.bcmap$/, true);
const fonts = pack(join(pdfjs, 'standard_fonts'), /\.(pfb|ttf)$/, false);

const JS = ['00-core', '10-diff', '21-docx', '22-xlsx', '23-pptx', '24-pdftext', '25-pdfvisual', '30-compare', '31-annotate', '40-ui', '41-mode-text', '42-mode-slides', '43-mode-excel', '44-word-out', '50-shell']
  .map((f) => `// ===== ${f}.js =====\n` + rd(join(root, 'src', 'js', f + '.js'))).join('\n');
const appCss = rd(join(root, 'src', 'css', 'app.css'));
const boot = rd(join(root, 'src', 'boot.js'));
const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/><path d="M5.5 9h3M5.5 12h3M15.5 9h3M15.5 12h3" /><path d="M15.5 15h3" stroke="#e60000"/><path d="M5.5 15h3" stroke="#005ae6"/></svg>';
const views = ['pdftext', 'pdfslides', 'word', 'excel', 'ppt'].map((id) => `  <section class="view" id="view-${id}" hidden></section>`).join('\n');

let dwgScript = '';
if (DWG === 'libredwg') {
  const pkg = nm('@mlightcad/libredwg-web'), pj = JSON.parse(rd(join(pkg, 'package.json')));
  let glue = rd(join(pkg, 'wasm', 'libredwg-web.js')).replace(/import\.meta\.url/g, '"https://localhost/"');
  glue = once(glue, 'export default createModule;', 'window.__libredwgCreate = createModule;', 'libredwg の書き出し');
  const wasm = readFileSync(join(pkg, 'wasm', 'libredwg-web.wasm')).toString('base64');
  dwgScript = `<script>
/* ${pj.name} ${pj.version}（${pj.license}）: ${pj.repository && pj.repository.url}
   GNU LibreDWG（GPL-3.0）を WebAssembly にしたもの。ソース：https://github.com/mlightcad/libredwg-web 、https://www.gnu.org/software/libredwg/ */
window.__LIBREDWG_WASM_B64 = "${wasm}";
${safe(glue)}
${safe(rd(join(root, 'src', 'dwg.js')))}
</script>
`;
}
if (DWG === 'acadrust') {
  const wasm = readFileSync(join(root, 'tools', 'dwg-wasm-rs', 'target', 'wasm32-unknown-unknown', 'release', 'acadrust_dwg2dxf.wasm')).toString('base64');
  dwgScript = `<script>
/* acadrust 0.4.1（MPL-2.0、https://docs.rs/crate/acadrust/0.4.1 、ソース：https://crates.io/crates/acadrust ）を WebAssembly にしたもの。
   包む部分のソースは tools/dwg-wasm-rs/src/lib.rs。MPL-2.0 の本文：https://www.mozilla.org/en-US/MPL/2.0/ */
window.__ACADRUST_WASM_B64 = "${wasm}";
${safe(rd(join(root, 'src', 'dwg-acadrust.js')))}
</script>
`;
}
const html0 = `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>SABUN</title>
<meta name="description" content="図面・文章のPDF・スライドのPDF・Word・Excel・PowerPoint の旧版と新版を比べ、違う所に色を付けて示します。処理はすべてブラウザ内で行い、ファイルは送信されません。">
<style>${css44}
${appCss}</style>
</head>
<body>
<header class="appbar"><div class="appbar-in">
  <button class="brand" id="goHome" title="トップ（種類を選ぶ）に戻る">${ICON}SABUN <small>版 ${VERSION}（${DATE}）</small></button>
  <nav class="modetabs" id="modeTabs" aria-label="比べるファイルの種類"></nav>
</div></header>
<main>
  <section class="view" id="view-home"></section>
  <section class="view" id="view-drawing" hidden>
  <button class="backlink" id="drawBack">← ファイルの種類を選び直す</button>
  <div class="mhead"><span class="ico c-drawing" id="drawIco"></span><h1>図面（PDF・DXF）の比較<small>.pdf / .dxf</small></h1></div>
  <div class="autonote" id="drawAuto"></div>
${markup}
  </section>
${views}
</main>
<datalist id="zdcMemo"><option value="改正どおり"><option value="問題なし"><option value="要問い合わせ"><option value="要修正"><option value="変更ではない（誤検出）"></datalist>
<script>${safe(rd(join(pdfjs, 'build', 'pdf.min.js')))}</script>
<script type="text/plain" id="pdfWorkerSrc">${safe(rd(join(pdfjs, 'build', 'pdf.worker.min.js')))}</script>
<script type="application/json" id="cmapData">${JSON.stringify(cmaps)}</script>
<script type="application/json" id="fontData">${JSON.stringify(fonts)}</script>
<script type="text/plain" id="pdfLibSrc">${safe(rd(nm('pdf-lib/dist/pdf-lib.min.js')))}</script>
<script type="text/plain" id="fontkitSrc">${safe(rd(nm('@pdf-lib/fontkit/dist/fontkit.umd.min.js')))}</script>
<script type="text/plain" id="ipaexmFont">${ipaexB64}</script>
<script type="text/plain" id="ipaexmLicense">${safe(rd(join(root, 'vendor', 'ipaexfont', 'IPA_Font_License_and_copyright.txt')))}</script>
<script>${safe(rd(nm('fflate/umd/index.js')))}</script>
<script>${safe(boot)}</script>
<script id="workerSrc" type="text/plain">${workerSrc}</script>
${dwgScript}<script>
'use strict';
(() => {${main44}})();
</script>
<script>
${safe(JS)}
ZDC.VERSION = '${VERSION}';
ZDC.shell.start();
</script>
</body>
</html>
`;
const DWG_NOTE = DWG === 'acadrust'
  ? 'DWGを読む<b>試作版</b>です（DWGに対応した版ではありません）。DWGはこの中でacadrust（MPL-2.0のオープンソースの部品）を使ってDXFに変換してから比べます（ファイルはどこにも送りません）。読めない図形があるかもしれないので、大事な図面はCADでDXFに保存し直したものと見比べてください。'
  : '比べるための<b>対照の試作版</b>です（本体・社内での利用には使いません）。DWGはこの中でLibreDWG（GPL-3.0の自由ソフトウェア）を使ってDXFに変換してから比べます（ファイルはどこにも送りません）。';
const html = DWG ? once(html0, '<h1>図面（PDF・DXF）の比較<small>.pdf / .dxf</small></h1></div>',
  `<h1>図面（PDF・DXF・DWG）の比較<small>.pdf / .dxf / .dwg（試作）</small></h1></div>\n  <p class="dwgnote" style="margin:6px 0 0;font-size:13px;line-height:1.6;color:#7a4b00;background:#fff6e0;border:1px solid #f0d28c;border-radius:6px;padding:6px 10px">${DWG_NOTE}</p>`, 'DWG の見出し') : html0;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
// SharePoint 版（SPFx）用の部品：見た目・画面・文書の比較の処理（版4.4 の処理と PDF.js などは SPFx 側で用意する）
{
  const shellMarkup = between(html, '<body>\n', '\n<script>');
  writeFileSync(join(dirname(out), 'spfx-parts.json'), JSON.stringify({ version: VERSION, date: DATE, css: css44 + '\n' + appCss, markup: shellMarkup, docJs: JS }));
}
console.log('built', out, (html.length / 1048576).toFixed(2) + ' MB', 'cmaps', Object.keys(cmaps).length, 'fonts', Object.keys(fonts).length);

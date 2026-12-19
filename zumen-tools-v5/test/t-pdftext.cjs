const fs = require('fs'); const G = globalThis;
for (const f of ['00-core', '10-diff', '24-pdftext', '30-compare']) require('../src/js/' + f + '.js');
const Z = G.ZDC; const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js'); G.pdfjsLib = pdfjsLib;
const open = (n) => pdfjsLib.getDocument({ data: new Uint8Array(fs.readFileSync(__dirname + '/../samples/' + n)), cMapUrl: __dirname + '/../node_modules/pdfjs-dist/cmaps/', cMapPacked: true, standardFontDataUrl: __dirname + '/../node_modules/pdfjs-dist/standard_fonts/' }).promise;
(async () => {
  const a = await Z.pdfPagesText(await open(process.argv[2] || 'old_text.pdf')), b = await Z.pdfPagesText(await open(process.argv[3] || 'new_text.pdf'));
  const A = Z.pdfBlocks(a, {}), B = Z.pdfBlocks(b, {});
  console.log('blocks', A.blocks.length, B.blocks.length, 'hidden', A.hidden, B.hidden);
  console.log(A.blocks.slice(0, 6).map((x) => x.loc + ' ' + x.text).join('\n'));
  const r = Z.compareBlocks(A.blocks, B.blocks, { ws: true });
  for (const it of r.items) console.log(it.no, it.label, it.where, '|', it.summary);
})();

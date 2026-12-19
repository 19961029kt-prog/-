// pdf.js（Firefox の PDF 表示の部品）で開き、注釈の数と、注釈の見た目の描画命令が作れるかを数える
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
(async () => {
  const data = new Uint8Array(require('fs').readFileSync(process.argv[2]));
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  let sq = 0, ft = 0, drawn = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i), an = await p.getAnnotations();
    sq += an.filter((a) => a.subtype === 'Square').length; ft += an.filter((a) => a.subtype === 'FreeText').length;
    const ol = await p.getOperatorList({ annotationMode: pdfjs.AnnotationMode.ENABLE });
    drawn += ol.fnArray.filter((f) => f === pdfjs.OPS.beginAnnotation).length;
  }
  console.log(`pages=${doc.numPages} square=${sq} freetext=${ft} drawn=${drawn}`);
})().catch((e) => { console.log('error ' + e.message); });

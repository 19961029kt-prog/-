const fs = require('fs'); const G = globalThis; G.fflate = require('fflate');
for (const f of ['00-core', '10-diff', '21-docx', '22-xlsx', '23-pptx']) require('../src/js/' + f + '.js');
const Z = G.ZDC; const S = (n) => new Uint8Array(fs.readFileSync(__dirname + '/../samples/' + n));
const d1 = Z.parseDocx(S('old.docx')), d2 = Z.parseDocx(S('new.docx'));
console.log(d1.info, d1.blocks.map((b) => `${b.loc}: ${b.text}`).join('\n'));
const n = Z.normalizer({ ws: true });
const rows = Z.diffBlocks(d1.blocks.map((b) => ({ key: n(b.text) })), d2.blocks.map((b) => ({ key: n(b.text) })));
console.log(rows.filter((r) => r.t !== 'eq').map((r) => r.t + ' ' + (r.a >= 0 ? d1.blocks[r.a].text : '') + ' | ' + (r.b >= 0 ? d2.blocks[r.b].text : '')).join('\n'));
for (const f of ['old.xlsx', 'new.xlsx', 'old.csv']) { const x = Z.parseXlsx(S(f), f); for (const s of x.sheets) console.log(f, s.name, s.nRows, s.nCols, [...s.cells.entries()].slice(0, 12).map(([k, v]) => k + '=' + v.v + (v.f ? '(' + v.f + ')' : '')).join(' ')); }
const p = Z.parsePptx(S('new.pptx'));
console.log(p.W, p.H); for (const s of p.slides) console.log(s.no, s.title, '|', s.shapes.map((h) => `${h.kind}:${h.name}@${h.box ? Z.emuToCm(h.box.x) + ',' + Z.emuToCm(h.box.y) : '-'}[${h.text.join('/')}]${h.img ? h.img.hash : ''}`).join(' ; '), '| notes:', s.notes.join('/'));
console.log(Z.shiftFormula('SUM(A1:B$2)+$C3*Sheet2!D4+"A1"', 2, 1));

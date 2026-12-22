// 書き換えの「同じ文字の割合」の一覧を作る1ファイルのHTML（ツール本体の計算部品 00-core・10-diff をそのまま埋め込む）
//   node tools/mkratiosheet.mjs [出力先]
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const code = ['00-core', '10-diff'].map((f) => fs.readFileSync(path.join(root, 'src/js', f + '.js'), 'utf8')).join('\n;\n');
const out = process.argv[2] || path.join(root, 'dist', 'ratio-list_v5.16.html');
fs.writeFileSync(out, fs.readFileSync(path.join(root, 'tools/ratio-sheet/page.html'), 'utf8').replace('/*CODE*/', () => code));
console.log('built', out);

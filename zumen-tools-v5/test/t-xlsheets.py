# 版5.32 の確かめ：tools/mkxlsheets.py の組を、配布HTMLの中のプログラム（harness.cjs）で比べて採点する。
# 使い方：python3 test/t-xlsheets.py HTML harness.cjs フォルダ（mkxlsheets.py の出力）
import sys, json, subprocess, csv, os, tempfile, re
from openpyxl import load_workbook
html, harness, root = sys.argv[1:4]; dirs = sorted(d for d in os.listdir(root) if os.path.isdir(f'{root}/{d}'))
tmp = tempfile.mkdtemp(); json.dump([dict(name=d, mode='excel', a=f'{root}/{d}/old.xlsx', b=f'{root}/{d}/new.xlsx') for d in dirs], open(f'{tmp}/p.json', 'w'), ensure_ascii=False)
subprocess.run(['node', harness, html, f'{tmp}/p.json', f'{tmp}/out'], cwd=os.path.dirname(harness), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
Z = lambda s: re.sub(r'[\s｜|／]', '', str(s or ''))
tot = [0, 0, 0, 0, 0]
for d in dirs:
    T = json.load(open(f'{root}/{d}/truth.json')); rows = list(csv.DictReader(open(f'{tmp}/out/{d}.csv', encoding='utf-8-sig')))
    used = set(); miss = []; cellok = cellall = 0; longest = max([len(r['旧版']) for r in rows] + [len(r['新版']) for r in rows] + [0])
    for e in T['items']:
        k = next((i for i, r in enumerate(rows) if i not in used and r['種類'].startswith(e['label']) and r['シート'] == e['sheet']), None)
        if k is None: miss.append(e); continue
        used.add(k)
        if e.get('many'): used |= {i for i, r in enumerate(rows) if r['種類'].startswith(e['label'] + '（続き') and r['シート'] == e['sheet']}
        if e.get('cells'):
            side = '旧版' if e['cells'] == 'old' else '新版'; H = ''.join(Z(r[side]) for r in rows if r['シート'] == e['sheet'])
            ws = load_workbook(f'{root}/{d}/{e["cells"]}.xlsx')[e['sheet']]
            for row in ws.iter_rows(values_only=True):
                for v in row:
                    if v is None or v == '': continue
                    cellall += 1; cellok += Z(v) in H or (str(v).startswith('=') and True)
    extra = [r for i, r in enumerate(rows) if i not in used]
    tot[0] += len(T['items']); tot[1] += len(T['items']) - len(miss); tot[2] += len(extra); tot[3] += cellok; tot[4] += cellall
    print(f"{d:11} 行{len(rows):3} 正解{len(T['items'])} 見つけた{len(T['items']) - len(miss)} 余計{len(extra)} セル{cellok}/{cellall} 一番長い欄{longest}")
    for e in miss: print('    見落とし：', e)
    for r in extra[:4]: print('    余計：', r['シート'], r['種類'], r['場所'], r['旧版'][:30], '→', r['新版'][:30])
print('合計 正解', tot[0], '見つけた', tot[1], '余計', tot[2], 'シートの中のセル', f'{tot[3]}/{tot[4]}')

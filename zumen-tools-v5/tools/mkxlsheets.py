# 版5.32 の確かめ：Excelのシートの追加・削除・名前の変更・順番の入れ替えの組（中身はすべて架空）。
# 使い方：python3 tools/mkxlsheets.py 出力フォルダ
#   add＝シートを1枚足す／del＝まん中のシートを1枚消す／rename＝名前だけ変える／renamechg＝名前を変えてセルを2つ書き換える
#   reorder＝2枚の順番を入れ替える（変更なし）／reorderchg＝入れ替えて、セルを1つ書き換える
#   replace＝1枚消して、同じ位置に同じ形（同じ見出し）で中身の違うシートを足す（削除と追加）
#   big＝3,000行のシートを足す（3万文字を超えるので「続き」の行に分かれる）／formula＝数式の入ったシートを足す／empty＝空のシートを足す
#   renamegrow＝名前を変えて、行を5割ふやす
#   版5.33で足した型：renamecol＝名前を変えて、列を1つ足し、全部の行の数を変える（名前の変更とセルの変更）
#   samekey＝日付の列だけが同じで、ほかの列が全部違う別のシートに替える（削除と追加）
import sys, os, json, random, copy
from openpyxl import Workbook
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
R = random.Random(532)
def table(title, head, n, seed):
    r = random.Random(seed); items = ['ほうき', 'ちりとり', 'ぞうきん', 'バケツ', 'たわし', 'スポンジ', '軍手', 'ごみ袋', 'はさみ', 'ひも']
    return [[title], head] + [[f'{items[(k + seed) % len(items)]}{k + 1}', r.randint(1, 90), r.choice(['北', '南', '東', '西']), f'{r.randint(1, 12)}月{r.randint(1, 28)}日'] for k in range(n)]
BASE = [('掃除の道具', table('掃除の道具の数', ['品', '数', '置き場', '買った日'], 12, 1)), ('当番', table('当番の表', ['名前', '回数', '組', '始めた日'], 10, 2)),
        ('買い物', table('買い物の記録', ['品', '値段', '店', '買った日'], 14, 3)), ('貸し出し', table('貸し出しの記録', ['品', '日数', '組', '返した日'], 11, 4))]
def save(sheets, path):
    wb = Workbook(); wb.remove(wb.active)
    for name, rows in sheets:
        ws = wb.create_sheet(name)
        for row in rows: ws.append(row)
    wb.save(path)
def case(kind, new, truth):
    d = f'{out}/{kind}'; os.makedirs(d, exist_ok=True); save(BASE, f'{d}/old.xlsx'); save(new, f'{d}/new.xlsx')
    json.dump({'kind': kind, 'items': truth}, open(f'{d}/truth.json', 'w'), ensure_ascii=False)
def cp(): return copy.deepcopy(BASE)
n = cp(); add = ('点検', table('点検の記録', ['所', '回', '組', '見た日'], 12, 9)); n.append(add)
case('add', n, [{'label': 'シートの追加', 'sheet': '点検', 'cells': 'new'}])
n = cp(); gone = n.pop(1); case('del', n, [{'label': 'シートの削除', 'sheet': '当番', 'cells': 'old'}])
n = cp(); n[2] = ('買い物の記録', n[2][1]); case('rename', n, [{'label': 'シート名の変更', 'sheet': '買い物の記録'}])
n = cp(); rows = n[2][1]; rows[3][1] = 999; rows[7][2] = '中'; n[2] = ('買い物の記録', rows)
case('renamechg', n, [{'label': 'シート名の変更', 'sheet': '買い物の記録'}, {'label': '値の変更', 'sheet': '買い物の記録'}, {'label': '値の変更', 'sheet': '買い物の記録'}])
n = cp(); n[1], n[3] = n[3], n[1]; case('reorder', n, [])
n = cp(); n[1], n[3] = n[3], n[1]; n[1][1][5][1] = 123; case('reorderchg', n, [{'label': '値の変更', 'sheet': '貸し出し'}])
n = cp(); n[1] = ('当番（秋）', table('当番の表', ['名前', '回数', '組', '始めた日'], 10, 7))
case('replace', n, [{'label': 'シートの削除', 'sheet': '当番', 'cells': 'old'}, {'label': 'シートの追加', 'sheet': '当番（秋）', 'cells': 'new'}])
n = cp(); n.append(('大きな台帳', table('大きな台帳', ['品', '数', '置き場', '買った日'], 3000, 11)))
case('big', n, [{'label': 'シートの追加', 'sheet': '大きな台帳', 'cells': 'new', 'many': True}])
n = cp(); f = table('合計の表', ['品', '数', '置き場', '買った日'], 5, 12) + [['合計', '=SUM(B3:B7)', '', '']]; n.append(('合計', f))
case('formula', n, [{'label': 'シートの追加', 'sheet': '合計', 'cells': 'new'}])
n = cp(); n.append(('メモ', [])); case('empty', n, [{'label': 'シートの追加', 'sheet': 'メモ'}])
n = cp(); rows = n[0][1] + table('', ['品', '数', '置き場', '買った日'], 6, 13)[2:]; n[0] = ('道具の数', rows)
case('renamegrow', n, [{'label': 'シート名の変更', 'sheet': '道具の数'}] + [{'label': '行の追加', 'sheet': '道具の数'}] * 6)
n = cp(); rows = [r + (['しるし'] if k == 1 else ['済'] if k > 1 else []) for k, r in enumerate(n[2][1])]
for r in rows[2:]: r[1] = r[1] + 1000
n[2] = ('買い物（新）', rows)
case('renamecol', n, [{'label': 'シート名の変更', 'sheet': '買い物（新）'}, {'label': '列の追加', 'sheet': '買い物（新）'}] + [{'label': '値の変更', 'sheet': '買い物（新）'}] * 14)
r2 = random.Random(5); n = cp(); old = n[1][1]
new = [old[0], old[1]] + [[f'{k + 1}月{k + 1}日', r2.choice(['雨', '晴れ', 'くもり']), r2.randint(1, 9), r2.choice(['米', '麦'])] for k in range(10)]
o2 = [old[0], old[1]] + [[f'{k + 1}月{k + 1}日', r2.choice(['雨', '晴れ']), r2.randint(10, 19), r2.choice(['そば', '豆'])] for k in range(10)]
B2 = copy.deepcopy(BASE); B2[1] = ('東の当番', o2); n = copy.deepcopy(B2); n[1] = ('西の当番', new)
d = f'{out}/samekey'; os.makedirs(d, exist_ok=True); save(B2, f'{d}/old.xlsx'); save(n, f'{d}/new.xlsx')
json.dump({'kind': 'samekey', 'items': [{'label': 'シートの削除', 'sheet': '東の当番', 'cells': 'old'}, {'label': 'シートの追加', 'sheet': '西の当番', 'cells': 'new'}]}, open(f'{d}/truth.json', 'w'), ensure_ascii=False)
print('made', out)

# 版5.21 の確かめ：同じ表で列の追加と削除が重なる、架空の台帳（旧版・新版の xlsx と csv）を作る。中身はすべて架空。
# 使い方：python3 tools/mkxlcols.py 出力フォルダ 種(数) 型
#   addel＝1列足して別の1列を消す（列の数は同じ）／front＝先頭寄りの列を消して末尾に足す／two＝2列足して2列消す
#   rename＝見出しの名前を変えただけ（列は動かない）／csv＝addel と同じ変更を CSV で
import sys, os, random, json, csv
from openpyxl import Workbook
out, seed, kind = sys.argv[1], int(sys.argv[2]), sys.argv[3]; R = random.Random(seed); os.makedirs(out, exist_ok=True)
COLS = ['管理番号', '機器名', '区間', '設置年', '製造者', '形式', '点検周期', '担当']
n = R.randint(25, 45)
rows = []
for i in range(n):
    rows.append({'管理番号': f'K-{seed:03d}-{i + 1:03d}', '機器名': R.choice(['継電器', '制御盤', '表示器', '電源装置', '検知器']) + f' {i + 1}号', '区間': R.choice(['北浜〜東栄', '東栄〜若松台', '新港構内', '川口〜中町']),
                 '設置年': R.randint(1998, 2024), '製造者': R.choice(['甲電機', '乙信号', '丙製作所', '丁工業']), '形式': R.choice('ABCD') + f'-{R.randint(100, 999)}',
                 '点検周期': R.choice([6, 12, 24]), '担当': R.choice(['設備課', '信号区', '電力区']), '耐用年数': R.choice([15, 20, 25]), '更新予定': R.randint(2027, 2035), '備考': R.choice(['', '', '予備あり', '要更新'])})
old_cols = COLS[:]
if kind in ('addel', 'csv'): new_cols = COLS[:4] + ['耐用年数'] + [c for c in COLS[4:] if c != '形式']
elif kind == 'front': new_cols = [c for c in COLS if c != '区間'] + ['更新予定']
elif kind == 'two': new_cols = COLS[:3] + ['耐用年数'] + [c for c in COLS[3:] if c not in ('形式', '点検周期')] + ['備考']
elif kind == 'rename': new_cols = COLS[:]
added = [c for c in new_cols if c not in old_cols]; deleted = [c for c in old_cols if c not in new_cols]
# 値の変更2か所（両方にある列）
k1, k2 = R.randint(2, n // 2), R.randint(n // 2 + 1, n - 2)
newrows = [dict(r) for r in rows]
newrows[k1]['製造者'] = '戊電子' if rows[k1]['製造者'] != '戊電子' else '甲電機'
newrows[k2]['担当'] = '保守センター'
hdr_new = {c: c for c in new_cols}
if kind == 'rename': hdr_new['製造者'] = 'メーカー'
def write(cols, data, hdr, path_base):
    if kind == 'csv':
        with open(path_base + '.csv', 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.writer(f); w.writerow([hdr.get(c, c) for c in cols]); [w.writerow([r[c] for c in cols]) for r in data]
    else:
        wb = Workbook(); ws = wb.active; ws.title = '設備台帳'
        ws.append(['設備台帳（架空）']); ws.append([]); ws.append([hdr.get(c, c) for c in cols]); [ws.append([r[c] for c in cols]) for r in data]; wb.save(path_base + '.xlsx')
write(old_cols, rows, {}, f'{out}/cols_old'); write(new_cols, newrows, hdr_new, f'{out}/cols_new')
truth = {'kind': kind, 'added': added, 'deleted': deleted, 'values': [rows[k1]['管理番号'], rows[k2]['管理番号']], 'header_renamed': kind == 'rename'}
json.dump(truth, open(f'{out}/truth.json', 'w'), ensure_ascii=False)
print(out, kind, '足した列', added, '消した列', deleted)

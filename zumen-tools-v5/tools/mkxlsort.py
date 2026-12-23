# 版5.23 の確かめ：行を並べ替えた表（中身はすべて架空）。旧版は番号の順、新版は別の列の順に並べ替え、そのうえで値の変更・行の追加・削除を混ぜる。
# 使い方：python3 tools/mkxlsort.py 出力フォルダ 種(数) 型
#   full＝全部並べ替え／dup＝同じ中身の行が複数ある表を全部並べ替え／noid＝番号の列のない表を全部並べ替え／partial＝4行だけ別の所へ動かす
#   renum＝全部並べ替えたあと、番号を上から振り直す（番号の列は全部の行で変わる）／desc＝数の大きい順に並べ替える
#   cols＝全部並べ替え＋列の追加と削除／formula＝行ごとの数式と合計の行がある表を全部並べ替え／none＝並べ替えない（今までどおり）／csv＝full を CSV で
import sys, os, random, json, csv, subprocess, shutil
from openpyxl import Workbook
out, seed, kind = sys.argv[1], int(sys.argv[2]), sys.argv[3]; R = random.Random(seed); os.makedirs(out, exist_ok=True)
n = R.randint(30, 60)
places = ['北の倉庫', '南の倉庫', '東の棚', '西の棚', '中庭']; groups = ['A', 'B', 'C', 'D']
rows = []
for i in range(n):
    rows.append({'番号': str(1000 + i * 7), '品名': R.choice(['ねじ', 'ボルト', '座金', 'ナット', '釘', '金具']) + f' {R.randint(1, 30)}', '置き場': R.choice(places), '班': R.choice(groups),
                 '数': R.randint(1, 80), '単価': R.choice([20, 35, 50, 80, 120]), '担当': R.choice(['佐藤', '鈴木', '高橋', '田中']), '備考': R.choice(['', '', '要補充', '点検済み'])})
if kind == 'dup':
    for k in R.sample(range(n), 6): rows.append(dict(rows[k]))  # 同じ中身の行を足す（番号も同じ）
if kind == 'noid':
    cols = ['班', '置き場', '品名', '数', '担当']
elif kind == 'formula':
    cols = ['番号', '品名', '置き場', '数', '単価', '金額']
else:
    cols = ['番号', '品名', '置き場', '班', '数', '担当', '備考']
old = sorted(rows, key=lambda r: (r['番号'], r['品名'])) if kind != 'noid' else rows[:]
new = [dict(r) for r in old]
truth = []
def T(label, o='', nw=''): truth.append({'label': label, 'old': str(o), 'neu': str(nw)})
# 値の変更2か所・行の削除1・行の追加1（none・partial でも同じ）
idx = list(range(len(new))); a, b, c = R.sample(idx, 3)
new[a]['数'] = old[a]['数'] + R.randint(3, 40); T('値の変更', old[a]['数'], new[a]['数'])
fld = '担当' if '担当' in cols else '品名'; nv = '中村' if fld == '担当' else new[b]['品名'] + '（大）'
T('値の変更', new[b][fld], nv); new[b][fld] = nv
gone = new[c]
addr = {'番号': '9999', '品名': 'ばね 9', '置き場': '中庭', '班': 'D', '数': 12, '単価': 50, '担当': '田中', '備考': '新しく入れた'}
if kind == 'formula':
    T('計算結果の変化', old[a]['数'] * old[a]['単価'], new[a]['数'] * new[a]['単価'])
new = [r for r in new if r is not gone] + [addr]
key = {'full': '置き場', 'dup': '置き場', 'noid': '置き場', 'cols': '置き場', 'formula': '置き場', 'csv': '置き場', 'renum': '置き場'}.get(kind)
if key: new = sorted(new, key=lambda r: (r[key], r['班'], r['番号']))
elif kind == 'desc': new = sorted(new, key=lambda r: -r['数'])
if kind == 'renum':
    for q, r in enumerate(new): r['番号'] = str(1000 + q * 7)
elif kind == 'partial':
    moved = R.sample(range(5, len(new) - 5), 4); mv = [new[k] for k in moved]; new = [r for r in new if not any(r is x for x in mv)]
    for x in mv: new.insert(R.randint(1, len(new) - 1), x)
ncols = cols[:]
if kind == 'cols': ncols = [c for c in cols if c != '班'] + ['入れた日']; [r.setdefault('入れた日', f'12/{R.randint(1, 28)}') for r in new]; T('列の削除', '班'); T('列の追加', '', '入れた日')
def line(r, cs): return [r['数'] * r['単価'] if c == '金額' else r.get(c, '') for c in cs]
T('行の削除', ' ｜ '.join(str(v) for v in line(gone, cols) if v != '')[:80], ''); T('行の追加', '', ' ｜ '.join(str(v) for v in line(addr, ncols) if v != '')[:80])
if kind in ('full', 'dup', 'noid', 'cols', 'formula', 'csv', 'renum', 'desc'): T('行の並べ替え', '*', '*')
if kind == 'formula':
    so, sn = sum(r['数'] * r['単価'] for r in old), sum(r['数'] * r['単価'] for r in new)
    T('計算結果の変化', so, sn)
def save(cs, data, base):
    if kind == 'csv':
        with open(base + '.csv', 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.writer(f); w.writerow(cs); [w.writerow(line(r, cs)) for r in data]
        return
    wb = Workbook(); ws = wb.active; ws.title = '在庫'; ws.append(cs)
    for k, r in enumerate(data):
        rr = k + 2; v = line(r, cs)
        if kind == 'formula': v[cs.index('金額')] = f'=D{rr}*E{rr}'
        ws.append(v)
    if kind == 'formula': ws.append(['合計', '', '', '', '', f'=SUM(F2:F{len(data) + 1})'])
    tmp = base + '_raw.xlsx'; wb.save(tmp); d = base + '_lo'; os.makedirs(d, exist_ok=True)
    subprocess.run(['soffice', '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', d, tmp], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    shutil.move(os.path.join(d, os.path.basename(tmp)), base + '.xlsx'); os.remove(tmp); os.rmdir(d)
save(cols, old, f'{out}/st_old'); save(ncols, new, f'{out}/st_new')
if kind == 'partial': truth += [{'label': '行の移動', 'old': '*', 'neu': '*'} for _ in range(4)]
json.dump({'kind': kind, 'ext': 'csv' if kind == 'csv' else 'xlsx', 'items': truth}, open(f'{out}/truth.json', 'w'), ensure_ascii=False)
print(out, kind, len(truth))

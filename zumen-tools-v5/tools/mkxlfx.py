# 版5.22 の確かめ：列を足したり消したりした表の「合計の数式」と、同じ位置の列の入れ替わり。中身はすべて架空。
# 使い方：python3 tools/mkxlfx.py 出力フォルダ 種(数) 型
#   fsum    ＝合計の列の手前で列を1つ消し、合計の範囲の外に1つ足す。合計の数式は範囲の中身が同じ（出ないのが正しい）。別のシートの月の合計も同じ
#   frange  ＝fsum に加えて、合計の範囲を本当に変えた行・関数を変えた行・書き方だけ変えた行と、月の合計の範囲を変えた所（どれも出るのが正しい）
#   replace ＝消した列と同じ位置に、中身の違う新しい列（列の削除＋列の追加が正しい）
#   rename  ＝見出しの名前だけ変えて、中身の値を2か所変えた（見出しの値の変更1件＋値の変更2件が正しい）
#   allchg  ＝見出しは同じで、1つの列の値が全部の行で変わった（行ごとの値の変更が正しい）
#   csvrep  ＝replace を CSV で
# 正解は truth.json（label・old・neu）。合計の値は LibreOffice で計算し直して保存する
import sys, os, random, json, csv, subprocess, shutil
from openpyxl import Workbook
from openpyxl.utils import get_column_letter as L
out, seed, kind = sys.argv[1], int(sys.argv[2]), sys.argv[3]; R = random.Random(seed); os.makedirs(out, exist_ok=True)
n = R.randint(40, 70); top = R.choice([0, 2])  # 見出しの上に表題を置くか
days = [f'12/{d + 1:02d}' if d < 31 else f'1/{d - 30:02d}' for d in range(n)]
data = [{'日付': days[i], '曜日': '月火水木金土日'[i % 7], '天気': R.choice(['晴', '曇', '雨']), '来館': R.randint(150, 700), '貸出': R.randint(80, 400), '返却': R.randint(80, 400),
         '予約': R.randint(0, 40), '備考': R.choice(['', '', '', '行事あり', '点検'])} for i in range(n)]
new = [dict(r) for r in data]
truth = []
def T(label, old='', neu=''): truth.append({'label': label, 'old': str(old), 'neu': str(neu)})
if kind in ('fsum', 'frange'):
    oc = ['日付', '曜日', '天気', '来館', '貸出', '返却', '合計', '備考']; nc = ['日付', '曜日', '来館', '貸出', '返却', '予約', '合計', '備考']
    T('列の削除', '天気'); T('列の追加', '', '予約')
elif kind in ('replace', 'csvrep'):
    oc = ['日付', '曜日', '天気', '来館', '貸出', '返却', '備考']; nc = ['日付', '曜日', '受付の方法', '来館', '貸出', '返却', '備考']
    for r in new: r['受付の方法'] = R.choice(['アプリ', '窓口 ', '電話']) + f' {R.randint(9, 20)}:{R.randint(0, 59):02d}'
    T('列の削除', '天気'); T('列の追加', '', '受付の方法')
elif kind == 'rename':
    oc = ['日付', '曜日', '天気', '来館', '貸出', '返却', '備考']; nc = oc[:]
    T('値の変更', '天気', '天候')
elif kind == 'allchg':
    oc = ['日付', '曜日', '天気', '来館', '貸出', '返却', '備考']; nc = oc[:]
    for i, r in enumerate(new): r['返却'] = data[i]['返却'] + 10; T('値の変更', data[i]['返却'], r['返却'])
# 値の変更2か所（来館の列）
k1, k2 = R.sample(range(3, n - 3), 2)
for k in (k1, k2): new[k]['来館'] = data[k]['来館'] + R.randint(5, 90); T('値の変更', data[k]['来館'], new[k]['来館'])
if kind == 'rename':
    k3 = R.choice([x for x in range(3, n - 3) if x not in (k1, k2)]); new[k3]['天気'] = '雪' if data[k3]['天気'] != '雪' else '晴'; T('値の変更', data[k3]['天気'], new[k3]['天気'])
hdr_new = {c: c for c in nc}
if kind == 'rename': hdr_new['天気'] = '天候'
H = top + 1  # 見出しの行（1始まり）
def tot(r, cols): return sum(r[c] for c in cols)
spec = {}  # 新の行ごとの合計の数式（frange で変える）
if kind in ('fsum', 'frange'):
    for i in (k1, k2): T('計算結果の変化', tot(data[i], ['来館', '貸出', '返却']), tot(new[i], ['来館', '貸出', '返却']))
    if kind == 'frange':
        rest = [x for x in range(3, n - 3) if x not in (k1, k2)]; a, b, c, d = R.sample(rest, 4)
        spec[a] = ('range', ['来館', '貸出']); spec[b] = ('max', None); spec[c] = ('plus', None); spec[d] = ('range', ['来館', '貸出'])
        for x, (t, _) in spec.items():
            o = tot(data[x], ['来館', '貸出', '返却'])
            if t == 'range': T('数式と値の変更', o, tot(new[x], ['来館', '貸出']))
            elif t == 'max': T('数式と値の変更', o, max(new[x]['来館'], new[x]['貸出'], new[x]['返却']))
            elif t == 'plus': T('数式の変更', o, o)
def write(cols, rows, hdr, base, is_new):
    if kind == 'csvrep':
        with open(base + '.csv', 'w', newline='', encoding='utf-8-sig') as f:
            w = csv.writer(f); w.writerow([hdr.get(c, c) for c in cols]); [w.writerow([r[c] for c in cols]) for r in rows]
        return
    wb = Workbook(); ws = wb.active; ws.title = '日別'
    if top: ws.append(['利用の記録（架空）']); ws.append([])
    ws.append([hdr.get(c, c) for c in cols])
    ci = {c: i + 1 for i, c in enumerate(cols)}
    for k, r in enumerate(rows):
        rr = H + 1 + k; line = []
        for c in cols:
            if c == '合計':
                s = spec.get(k) if is_new else None
                a1, a3 = f'{L(ci["来館"])}{rr}', f'{L(ci["返却"])}{rr}'
                if not s: line.append(f'=SUM({a1}:{a3})')
                elif s[0] == 'range': line.append(f'=SUM({a1}:{L(ci["貸出"])}{rr})')
                elif s[0] == 'max': line.append(f'=MAX({a1}:{a3})')
                else: line.append(f'={a1}+{L(ci["貸出"])}{rr}+{a3}')
            else: line.append(r[c])
        ws.append(line)
    if kind in ('fsum', 'frange'):
        m = wb.create_sheet('月計'); m.append(['月', '来館の合計', '貸出の合計'])
        r1, r2 = H + 1, H + min(31, n)
        last2 = r2 - (1 if (is_new and kind == 'frange') else 0)
        m.append(['12月', f'=SUM(日別!{L(ci["来館"])}{r1}:{L(ci["来館"])}{last2})', f'=SUM(日別!{L(ci["貸出"])}{r1}:{L(ci["貸出"])}{r2})'])
        if n > 31: m.append(['1月', f'=SUM(日別!{L(ci["来館"])}{r2 + 1}:{L(ci["来館"])}{H + n})', f'=SUM(日別!{L(ci["貸出"])}{r2 + 1}:{L(ci["貸出"])}{H + n})'])
    tmp = base + '_raw.xlsx'; wb.save(tmp)
    d = base + '_lo'; os.makedirs(d, exist_ok=True)
    subprocess.run(['soffice', '--headless', '--calc', '--convert-to', 'xlsx', '--outdir', d, tmp], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    shutil.move(os.path.join(d, os.path.basename(tmp)), base + '.xlsx'); os.remove(tmp); os.rmdir(d)
write(oc, data, {}, f'{out}/fx_old', False); write(nc, new, hdr_new, f'{out}/fx_new', True)
if kind in ('fsum', 'frange'):
    r31 = min(31, n)
    def ms(rows, col, a, b): return sum(rows[i][col] for i in range(a, b))
    for col in ('来館', '貸出'):
        for a, b in ([(0, r31)] + ([(r31, n)] if n > 31 else [])):
            o = ms(data, col, a, b); b2 = b - 1 if (kind == 'frange' and col == '来館' and a == 0) else b; v = ms(new, col, a, b2)
            if kind == 'frange' and col == '来館' and a == 0: T('数式と値の変更', o, v)
            elif o != v: T('計算結果の変化', o, v)
json.dump({'kind': kind, 'ext': 'csv' if kind == 'csvrep' else 'xlsx', 'items': truth}, open(f'{out}/truth.json', 'w'), ensure_ascii=False)
print(out, kind, len(truth))

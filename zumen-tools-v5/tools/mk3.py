# 3つの版の重ね合わせ（版5.6）の検証用ダミー。版1→版2（1回目の改訂）・版2→版3（2回目の改訂）の答えと、重ね図の色（どの版に線があるか）を truth.json に書く
# 色の番号：1＝3つ目の版だけ 2＝新版だけ 3＝新版と3つ目 4＝旧版だけ 5＝旧版と3つ目 6＝旧版と新版 7＝すべて
import sys, os, json, random
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
F = 'HeiseiMin-W3'; MM = 72 / 25.4
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
W, H = landscape(A3); PH = 297
def base(c, seed=1, skip=(), text='地上子 8k427', lines=(), page=1):
    r = random.Random(seed + page * 100)
    c.setLineWidth(0.5); c.rect(10 * MM, 10 * MM, W - 20 * MM, H - 20 * MM); c.setLineWidth(0.35)
    for y in (H * 0.35, H * 0.5, H * 0.65): c.line(20 * MM, y, W - 20 * MM, y)
    x = 30 * MM; n = 0
    while x < W - 40 * MM:
        n += 1; km = r.randint(100, 999); y = (H * 0.35, H * 0.5, H * 0.65)[n % 3]
        if n not in skip:
            c.circle(x, y + 6 * MM, 2.2 * MM); c.line(x, y, x, y + 4 * MM); c.rect(x - 1.5 * MM, y - 6 * MM, 3 * MM, 2 * MM)
        c.setFont(F, 2.5 * MM * 0.8); c.drawString(x - 4 * MM, y + 10 * MM, f'{page}-{n}k{km}')
        x += 28 * MM
    c.rect(300 * MM, 12 * MM, 108 * MM, 30 * MM); c.setFont(F, 3 * MM * 0.8); c.drawString(305 * MM, 34 * MM, f'表題欄（ダミー）{page}')
    c.setFont(F, 2.5 * MM * 0.8); c.drawString(150 * MM, 40 * MM, text)
    for (x0, y0, x1, y1) in lines: c.line(x0 * MM, y0 * MM, x1 * MM, y1 * MM)
def sym(n):   # 記号 n の範囲（左上原点の mm）
    x = 30 + 28 * (n - 1); y = (PH * 0.35, PH * 0.5, PH * 0.65)[n % 3]
    return {'page': 1, 'x': x - 4, 'y': PH - (y + 9), 'w': 8, 'h': 16}
def lbox(x0, y0, x1, page=1): return {'page': page, 'x': x0 - 1, 'y': PH - y0 - 1.5, 'w': x1 - x0 + 2, 'h': 3}
TXT = {'page': 1, 'x': 149, 'y': PH - 44, 'w': 28, 'h': 6}
L1, L2 = (200, 60, 260, 60), (120, 75, 180, 75)
def ovbox(b, cls, k=1): return {'k': k, 'x': b['x'], 'y': b['y'], 'w': b['w'], 'h': b['h'], 'cls': cls}
def pdf(path, pages, shift=(0, 0)):
    c = canvas.Canvas(path, pagesize=(W, H))
    for i, kw in enumerate(pages):
        c.saveState(); c.translate(shift[0] * MM, shift[1] * MM); base(c, page=i + 1, **kw); c.restoreState(); c.showPage()
    c.save()
cases = {}
def case(name, desc, v1, v2, v3, t1, t2, ov=(), both=None, shift3=(0, 0)):
    pdf(f'{OUT}/{name}_v1.pdf', v1); pdf(f'{OUT}/{name}_v2.pdf', v2); pdf(f'{OUT}/{name}_v3.pdf', v3, shift3)
    cases[name] = {'desc': desc, 'files': name, 'three': True, 'truth1': t1, 'truth2': t2, 'ov': list(ov), 'both': both, 'truth': t1 + t2}
case('t_basic', '1回目で線を追加、2回目で記号を削除', [{}], [{'lines': [L1]}], [{'lines': [L1], 'skip': (5,)}],
     [lbox(200, 60, 260)], [sym(5)], [ovbox(lbox(200, 60, 260), 3), ovbox(sym(5), 6)], both=0)
case('t_twice', '同じ文字を2回書き換え（8k427→8k437→8k447）', [{}], [{'text': '地上子 8k437'}], [{'text': '地上子 8k447'}], [TXT], [TXT], both=1)
case('t_revert', '1回目で線を追加し、2回目でその線を消した', [{}], [{'lines': [L1]}], [{}], [lbox(200, 60, 260)], [lbox(200, 60, 260)], [ovbox(lbox(200, 60, 260), 2)], both=1)
case('t_restore', '1回目で記号を消し、2回目で元に戻した', [{}], [{'skip': (5,)}], [{}], [sym(5)], [sym(5)], [ovbox(sym(5), 5)], both=1)
case('t_shift', '3つ目の版は全体が右へ5mm・上へ3mmずれた上で線を追加（1回目も線を追加）', [{}], [{'lines': [L1]}], [{'lines': [L1, L2]}],
     [lbox(200, 60, 260)], [lbox(120, 75, 180)], [ovbox(lbox(200, 60, 260), 3), ovbox(lbox(120, 75, 180), 1)], both=0, shift3=(5, 3))
case('t_same', '3つとも変更なし（作り直しただけ）', [{}], [{}], [{}], [], [], both=0)
case('t_pages', '2ページの図面：1回目は2ページ目に線を追加、2回目は1ページ目に線を追加', [{}, {}], [{}, {'lines': [L1]}], [{'lines': [L2]}, {'lines': [L1]}],
     [lbox(200, 60, 260, page=2)], [lbox(120, 75, 180)], [ovbox(lbox(200, 60, 260), 3, k=2), ovbox(lbox(120, 75, 180), 1, k=1)], both=0)
# DXF の3つの版（3つ目で枠の外に図形を足し、図面の範囲が広がる）
import ezdxf
def dxf(path, add_line=False, text='地上子 8k427', outside=False):
    d = ezdxf.new('R2010', setup=True); d.header['$INSUNITS'] = 4; m = d.modelspace()
    m.add_lwpolyline([(0, 0), (420, 0), (420, 297), (0, 297)], close=True)
    r = random.Random(4)
    for k, y in enumerate((100, 150, 200)):
        m.add_line((20, y), (400, y))
        for j in range(8): x = 30 + 45 * j + k * 7; m.add_circle((x, y + 6), 2.2); m.add_line((x, y), (x, y + 4)); m.add_text(f'{k}-{j}k{r.randint(100, 999)}', dxfattribs={'height': 2.5}).set_placement((x - 4, y + 10))
    m.add_text(text, dxfattribs={'height': 2.5}).set_placement((150, 60))
    if add_line: m.add_line((200, 250), (260, 250))
    if outside: m.add_lwpolyline([(430, 20), (470, 20), (470, 40), (430, 40)], close=True)
    d.saveas(path)
dxf(f'{OUT}/t_dxf_v1.dxf'); dxf(f'{OUT}/t_dxf_v2.dxf', add_line=True); dxf(f'{OUT}/t_dxf_v3.dxf', add_line=True, text='地上子 8k437', outside=True)
M = 10   # 描き直した紙の余白。3つ目の版で右に広がるので、上下左右の位置は変わらない（x0=0, y1=297）
db = lambda x0, y0, x1, y1: {'page': 1, 'x': x0 + M, 'y': 297 + M - y1, 'w': x1 - x0, 'h': y1 - y0}
cases['t_dxf'] = {'desc': 'DXFの3つの版：1回目で線を追加、2回目で文字の書き換えと枠の外に四角を追加（図面の範囲が広がる）', 'files': 't_dxf', 'ext': 'dxf', 'three': True,
                  'truth1': [db(199, 249, 261, 251)], 'truth2': [db(149, 59, 180, 63.5), db(429, 19, 471, 41)],
                  'ov': [{'k': 1, **{k: v for k, v in db(199, 249, 261, 251).items() if k != 'page'}, 'cls': 3}, {'k': 1, **{k: v for k, v in db(429, 19, 471, 41).items() if k != 'page'}, 'cls': 1}], 'both': 0}
for v in cases.values(): v['truth'] = v['truth1'] + v['truth2']
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

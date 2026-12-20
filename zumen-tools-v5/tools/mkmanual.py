# 手動の位置合わせ（版5.4）の検証用ダミー。旧版と新版の対応する点（だいたいの位置＝わざと1〜1.5mmずらしたクリック）と答えを truth.json に書く
import sys, os, json, math, random, shutil
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
F = 'HeiseiMin-W3'; MM = 72 / 25.4
OUT, BENCH = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
W, H = landscape(A3); A3W_mm, A3H_mm = W / MM, H / MM
def base(c, seed=1, skip=None, m=10):
    r = random.Random(seed)
    c.setLineWidth(0.5); c.rect(m * MM, m * MM, W - 2 * m * MM, H - 2 * m * MM)
    c.setLineWidth(0.35)
    for y in (H * 0.35, H * 0.5, H * 0.65): c.line((m + 10) * MM, y, W - (m + 10) * MM, y)
    x = 30 * MM; n = 0
    while x < W - 40 * MM:
        n += 1; km = r.randint(100, 999); y = (H * 0.35, H * 0.5, H * 0.65)[n % 3]
        if skip and n in skip: x += 28 * MM; continue
        c.circle(x, y + 6 * MM, 2.2 * MM); c.line(x, y, x, y + 4 * MM); c.rect(x - 1.5 * MM, y - 6 * MM, 3 * MM, 2 * MM)
        c.setFont(F, 2.5 * MM * 0.8); c.drawString(x - 4 * MM, y + 10 * MM, f'{n}k{km}')
        x += 28 * MM
    c.rect(300 * MM, 12 * MM, 108 * MM, 30 * MM); c.setFont(F, 3 * MM * 0.8); c.drawString(305 * MM, 34 * MM, '表題欄（ダミー）')
def box(x, ytop, w, h, kind=''): return {'page': 1, 'x': x, 'y': ytop, 'w': w, 'h': h, 'kind': kind}
ERR = [(1.2, -0.9), (-1.0, 1.3), (0.8, 1.1)]   # わざとずらしたクリック（mm）
# 対応点に使う目印（旧版の左上からの mm）：枠の左上・右下の角、右上の記号
MARKS = [(10, 10), (410, 287), (30 + 28 * 12, 297 - 297 * 0.5 - 6)]
cases = {}
def pairs(f, n=3, marks=None):
    out = []
    for (x, y), (ex, ey) in list(zip(marks or MARKS, ERR))[:n]:
        nx, ny = f(x, y); out.append({'o': [x, y], 'n': [round(nx + ex, 2), round(ny + ey, 2)]})
    return out
# 1) 既存のダミーを手動で合わせる（自動でも合う組。手動にしても結果が変わらないか）
for name in ('shift_5', 'scale', 'scan', 'shift_01', 'line_add'):
    for side in ('old', 'new'): shutil.copy(f'{BENCH}/{name}_{side}.pdf', f'{OUT}/{name}_{side}.pdf')
T = json.load(open(f'{BENCH}/truth.json', encoding='utf-8'))
s = 297 / 420
sc_rad = math.radians(0.3); cxp, cyp = 2480 / 2, 1754 / 2; px = 25.4 / 150
def scanmap(x, y):
    dx, dy = x / px - cxp, y / px - cyp
    return ((cxp + dx * math.cos(sc_rad) + dy * math.sin(sc_rad)) * px + 6 * px, (cyp - dx * math.sin(sc_rad) + dy * math.cos(sc_rad)) * px)
for name, f, nw, nh in (('shift_5', lambda x, y: (x + 5, y + 3), A3W_mm, A3H_mm), ('scale', lambda x, y: (x * s, y * s), 297, 210),
                        ('scan', scanmap, A3W_mm, A3H_mm), ('shift_01', lambda x, y: (x + 0.1, y + 0.1), A3W_mm, A3H_mm), ('line_add', lambda x, y: (x, y), A3W_mm, A3H_mm)):
    cases['m_' + name] = {'desc': f"手動で合わせる：{T[name]['desc']}", 'files': name, 'truth': T[name]['truth'], 'manual': pairs(f), 'newW_mm': nw, 'newH_mm': nh}
# 2) 大きくずれた・回転した新版（2.0°回転＋25mm・10mmずれ）で線を1本追加と文字の書き換え
def put(c, tx, ty, deg, sc, add, skip=None):
    c.translate(tx * MM, ty * MM); c.rotate(deg); c.scale(sc, sc); base(c, 1, skip)
    c.setFont(F, 2.5 * MM * 0.8); c.drawString(150 * MM, 40 * MM, '地上子 8k437' if add else '地上子 8k427')
    if add: c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
def mapper(tx, ty, deg, sc):
    a = math.radians(deg)
    def f(x, y):   # 旧版の左上 mm → 新版の左上 mm
        X, Y = x, A3H_mm - y
        Xn, Yn = tx + sc * (X * math.cos(a) - Y * math.sin(a)), ty + sc * (X * math.sin(a) + Y * math.cos(a))
        return Xn, A3H_mm - Yn
    return f
def save(name, fo, fn):
    for side, fnc in (('old', fo), ('new', fn)):
        c = canvas.Canvas(f'{OUT}/{name}_{side}.pdf', pagesize=(W, H)); fnc(c); c.save()
save('m_rot', lambda c: put(c, 0, 0, 0, 1, False), lambda c: put(c, 8, -12, 1.5, 1, True))
cases['m_rot'] = {'desc': '新版が1.5°回転・8mm/12mmずれ：線を1本追加と文字の書き換え', 'files': 'm_rot',
    'truth': [box(200, 297 - 61, 60, 2, '追加'), box(150, 297 - 43, 25, 4, '変更')], 'manual': pairs(mapper(8, -12, 1.5, 1)), 'newW_mm': A3W_mm, 'newH_mm': A3H_mm}
# 3) 縮小（92%）・-1.2°回転・ずれ：記号を1つ削除
save('m_scalerot', lambda c: put(c, 0, 0, 0, 1, False), lambda c: put(c, 15, 12, -1.2, 0.92, False, skip={5}))
cases['m_scalerot'] = {'desc': '新版が92%に縮小・-1.2°回転・ずれ：記号を1つ削除', 'files': 'm_scalerot',
    'truth': [box(30 + 28 * 4 - 5, 297 - (297 * 0.65 / 1 - 12 + 26) * 1, 10, 26, '削除')], 'manual': pairs(mapper(15, 12, -1.2, 0.92)), 'newW_mm': A3W_mm, 'newH_mm': A3H_mm}
# 3b) 文字の無い図面が大きくずれた（右へ45mm・上へ30mm）：線を1本追加。文字で位置を合わせられない場合
def notext(c, tx, ty, add):
    c.translate(tx * MM, ty * MM); r = random.Random(7)
    c.setLineWidth(0.5); c.rect(60 * MM, 50 * MM, 280 * MM, 200 * MM); c.setLineWidth(0.35)
    for k in range(9):
        y = (70 + 20 * k) * MM; c.line(70 * MM, y, 330 * MM, y)
        for j in range(r.randint(2, 5)):
            x = r.uniform(80, 320) * MM; c.circle(x, y + 5 * MM, 2 * MM); c.line(x, y, x, y + 3 * MM)
    if add: c.line(150 * MM, 160 * MM, 210 * MM, 160 * MM)
save('m_far', lambda c: notext(c, 0, 0, False), lambda c: notext(c, 45, 30, True))
cases['m_far'] = {'desc': '文字の無い図面が右へ45mm・上へ30mmずれた：線を1本追加', 'files': 'm_far', 'truth': [box(150, 297 - 161, 60, 2, '追加')],
    'manual': pairs(lambda x, y: (x + 45, y - 30), marks=[(60, 47), (340, 247), (200, 147)]), 'newW_mm': A3W_mm, 'newH_mm': A3H_mm}
# 4) 大きく傾いたスキャン図面（3°・ずれ約3.4mm、ノイズ入り）で線を1本追加。自動の位置合わせが苦手な場合
import io, subprocess, tempfile
from PIL import Image, ImageFilter
from reportlab.lib.utils import ImageReader
def raster(src_pdf, dst_pdf, angle, dx_px, seed):
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-r', '150', '-gray', '-png', src_pdf, f'{td}/p'], check=True)
        im = Image.open(sorted(f'{td}/{f}' for f in os.listdir(td))[0]).convert('L')
        im = im.rotate(angle, resample=Image.BICUBIC, fillcolor=255, translate=(dx_px, 0))
        rr = random.Random(seed); px = im.load()
        for _ in range(im.size[0] * im.size[1] // 400):
            x, y = rr.randrange(im.size[0]), rr.randrange(im.size[1]); px[x, y] = rr.choice((0, 90, 160))
        im = im.filter(ImageFilter.GaussianBlur(0.6))
        b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0)
        c = canvas.Canvas(dst_pdf, pagesize=(W, H)); c.drawImage(ImageReader(b), 0, 0, W, H); c.save()
for side, add in (('old', False), ('new', True)):
    c = canvas.Canvas(f'{OUT}/_t.pdf', pagesize=(W, H)); base(c, 5, m=25)
    if add: c.setLineWidth(0.5 * MM); c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
    c.save(); raster(f'{OUT}/_t.pdf', f'{OUT}/m_scan3_{side}.pdf', 0 if side == 'old' else 3.0, 0 if side == 'old' else 20, 1 if side == 'old' else 2)
os.remove(f'{OUT}/_t.pdf')
r3 = math.radians(3.0)
def scan3(x, y):
    dx, dy = x / px - cxp, y / px - cyp
    return ((cxp + dx * math.cos(r3) + dy * math.sin(r3)) * px + 20 * px, (cyp - dx * math.sin(r3) + dy * math.cos(r3)) * px)
cases['m_scan3'] = {'desc': '大きく傾いたスキャン図面（3°・ずれ約3.4mm）で線を1本追加', 'files': 'm_scan3', 'truth': [box(200, 297 - 62, 60, 4, '追加')], 'manual': pairs(scan3, marks=[(25, 25), (395, 272), (366, 142.5)]), 'newW_mm': A3W_mm, 'newH_mm': A3H_mm}
for v in cases.values(): v['pageW_mm'], v['pageH_mm'] = A3W_mm, A3H_mm
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

# 図面の差分検出の検証用：答え（どこが変わったか）の分かっているダミー図面の組を作る（実図面は使わない）
import sys, os, json, random, io
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.lib.utils import ImageReader
pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
F = 'HeiseiMin-W3'
MM = 72 / 25.4
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)

def base(c, W, H, seed, skip=None):
    """線路・信号機・キロ程の文字が並んだ、配線図らしいダミーの背景"""
    r = random.Random(seed)
    c.setLineWidth(0.5); c.rect(10 * MM, 10 * MM, W - 20 * MM, H - 20 * MM)
    c.setLineWidth(0.35)
    for k, y in enumerate((H * 0.35, H * 0.5, H * 0.65)):
        c.line(20 * MM, y, W - 20 * MM, y)
    x = 30 * MM; n = 0
    while x < W - 40 * MM:
        n += 1
        km = r.randint(100, 999)
        if skip and n in skip: x += 28 * MM; continue
        y = (H * 0.35, H * 0.5, H * 0.65)[n % 3]
        c.circle(x, y + 6 * MM, 2.2 * MM); c.line(x, y, x, y + 4 * MM)
        c.rect(x - 1.5 * MM, y - 6 * MM, 3 * MM, 2 * MM)
        c.setFont(F, 2.5 * MM * 0.8); c.drawString(x - 4 * MM, y + 10 * MM, f'{n}k{km}')
        c.setFont(F, 1.8 * MM * 0.8); c.drawString(x - 4 * MM, y - 10 * MM, f'S{n:03d}')
        x += 28 * MM
    c.setFont(F, 3.5 * MM * 0.8); c.drawString(20 * MM, H - 20 * MM, 'ダミー配線図（検証用・実在しない）')

cases = {}
def case(name, desc, W, H, draw_old, draw_new, truth, pages=1):
    p_old, p_new = f'{OUT}/{name}_old.pdf', f'{OUT}/{name}_new.pdf'
    for path, fn in ((p_old, draw_old), (p_new, draw_new)):
        c = canvas.Canvas(path, pagesize=(W, H)); fn(c, W, H); c.save()
    cases[name] = {'desc': desc, 'truth': truth, 'pageW_mm': W / MM, 'pageH_mm': H / MM}

A3W, A3H = landscape(A3)
def box(xpt, ypt, wpt, hpt, H, page=1, kind=''):  # PDF 座標（左下）→ 左上からの mm
    return {'page': page, 'x': xpt / MM, 'y': (H - ypt - hpt) / MM, 'w': wpt / MM, 'h': hpt / MM, 'kind': kind}

# 1) 変更なし（同じ内容を作り直しただけ）→ 0 件のはず
case('same', '変更なし（作り直しただけ）', A3W, A3H, lambda c, W, H: base(c, W, H, 1), lambda c, W, H: base(c, W, H, 1), [])
# 2) 線を1本追加
def add_line(c, W, H): base(c, W, H, 1); c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
case('line_add', '線を1本追加（60mm）', A3W, A3H, lambda c, W, H: base(c, W, H, 1), add_line, [box(200 * MM, 59 * MM, 60 * MM, 2 * MM, A3H, kind='追加')])
# 3) 記号を1つ削除
case('symbol_del', '記号（信号機）を1つ削除', A3W, A3H, lambda c, W, H: base(c, W, H, 1), lambda c, W, H: base(c, W, H, 1, skip={5}), [box((30 + 28 * 4 - 5) * MM, A3H * 0.65 - 12 * MM, 10 * MM, 26 * MM, A3H, kind='削除')])
# 4) 小さい文字（2.5mm）の書き換え 1文字
def txt(c, W, H, s, size):
    base(c, W, H, 1); c.setFont(F, size * MM * 0.8); c.drawString(150 * MM, 40 * MM, s)
case('text_25', '2.5mmの文字の1文字書き換え（8k427→8k437）', A3W, A3H, lambda c, W, H: txt(c, W, H, '地上子 8k427', 2.5), lambda c, W, H: txt(c, W, H, '地上子 8k437', 2.5), [box(150 * MM, 39 * MM, 25 * MM, 4 * MM, A3H, kind='変更')])
case('text_15', '1.5mmの極小文字の1文字書き換え', A3W, A3H, lambda c, W, H: txt(c, W, H, '測点 No.128', 1.5), lambda c, W, H: txt(c, W, H, '測点 No.129', 1.5), [box(150 * MM, 39 * MM, 15 * MM, 3 * MM, A3H, kind='変更')])
# 5) 色だけの変更
def col(c, W, H, red):
    base(c, W, H, 1)
    if red: c.setStrokeColorRGB(1, 0, 0)
    c.line(300 * MM, 80 * MM, 360 * MM, 80 * MM); c.setStrokeColorRGB(0, 0, 0)
case('color', '線の色だけ変更（黒→赤）', A3W, A3H, lambda c, W, H: col(c, W, H, False), lambda c, W, H: col(c, W, H, True), [box(300 * MM, 79 * MM, 60 * MM, 2 * MM, A3H, kind='色')])
# 6) わずかな移動（0.3 / 0.5 / 1.0 mm）
for d in (0.3, 0.5, 1.0):
    def mv(c, W, H, dx):
        base(c, W, H, 1); c.rect((250 + dx) * MM, 230 * MM, 8 * MM, 5 * MM)
    case(f'move_{str(d).replace(".", "")}', f'四角を{d}mm 右へ移動', A3W, A3H, lambda c, W, H: mv(c, W, H, 0), (lambda dd: (lambda c, W, H: mv(c, W, H, dd)))(d), [box(249 * MM, 229 * MM, 11 * MM, 7 * MM, A3H, kind='移動')])
# 7) まとまりの移動（別の場所へ 80mm）
def grp(c, W, H, x):
    base(c, W, H, 1); c.rect(x * MM, 200 * MM, 20 * MM, 12 * MM); c.circle((x + 10) * MM, 206 * MM, 3 * MM); c.setFont(F, 2.5 * MM * 0.8); c.drawString(x * MM, 214 * MM, '機器箱 B-12')
case('group_move', '記号のまとまりを80mm移動', A3W, A3H, lambda c, W, H: grp(c, W, H, 60), lambda c, W, H: grp(c, W, H, 140), [box(59 * MM, 199 * MM, 22 * MM, 20 * MM, A3H, kind='移動元'), box(139 * MM, 199 * MM, 22 * MM, 20 * MM, A3H, kind='移動先')])
# 8) ほかの線とぴったり重なった線の追加（苦手のはず）
def ovl(c, W, H, add):
    base(c, W, H, 1)
    if add: c.line(100 * MM, A3H * 0.5, 140 * MM, A3H * 0.5)
case('overlap', '既存の線にぴったり重なる線を追加（見えない変更）', A3W, A3H, lambda c, W, H: ovl(c, W, H, False), lambda c, W, H: ovl(c, W, H, True), [])
# 9) 超長尺（5m）の端の変更
LW, LH = 5000 * MM, 297 * MM
def lng(c, W, H, add):
    base(c, W, H, 2)
    if add: c.setFont(F, 2.5 * MM * 0.8); c.drawString(4900 * MM, 40 * MM, '追加 9k999')
case('long', '長さ5mの図面の右端に文字を追加', LW, LH, lambda c, W, H: lng(c, W, H, False), lambda c, W, H: lng(c, W, H, True), [box(4900 * MM, 39 * MM, 18 * MM, 4 * MM, LH, kind='追加')])
# 10) A3 → A4 に縮小して出力し、1か所変更
def scaled(c, W, H, s, add):
    c.scale(s, s); base(c, A3W, A3H, 3)
    if add: c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
A4W, A4H = landscape(A4); sc = A4W / A3W
p_old, p_new = f'{OUT}/scale_old.pdf', f'{OUT}/scale_new.pdf'
c = canvas.Canvas(p_old, pagesize=(A3W, A3H)); scaled(c, A3W, A3H, 1, False); c.save()
c = canvas.Canvas(p_new, pagesize=(A4W, A4H)); scaled(c, A4W, A4H, sc, True); c.save()
cases['scale'] = {'desc': 'A3の旧版、A4に縮小した新版で線を1本追加', 'truth': [box(200 * MM, 59 * MM, 60 * MM, 2 * MM, A3H, kind='追加')], 'pageW_mm': A3W / MM, 'pageH_mm': A3H / MM}  # 結果は旧版の座標で出る
# 11) ページの入れ替え（3ページ → 新版は 2,1,3 の順）と、3ページ目の1か所変更
def pages(c, W, H, order, add):
    for k in order:
        base(c, W, H, 10 + k); c.setFont(F, 5 * MM * 0.8); c.drawString(30 * MM, 30 * MM, f'第{k}葉')
        if add and k == 3: c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
        c.showPage()
p_old, p_new = f'{OUT}/reorder_old.pdf', f'{OUT}/reorder_new.pdf'
c = canvas.Canvas(p_old, pagesize=(A3W, A3H)); pages(c, A3W, A3H, [1, 2, 3], False); c.save()
c = canvas.Canvas(p_new, pagesize=(A3W, A3H)); pages(c, A3W, A3H, [2, 1, 3], True); c.save()
cases['reorder'] = {'desc': '3ページの順番入れ替え（2,1,3）＋第3葉に線を追加', 'truth': [box(200 * MM, 59 * MM, 60 * MM, 2 * MM, A3H, page=3, kind='追加')], 'pageW_mm': A3W / MM, 'pageH_mm': A3H / MM}
# 12) 全体が 0.1mm ずれただけ（CADの出し直し）→ 0 件のはず
def shifted(c, W, H, dx, dy, add=False):
    c.translate(dx * MM, dy * MM); base(c, W, H, 4)
    if add: c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
case('shift_01', '全体が0.1mmずれただけ（出し直し）', A3W, A3H, lambda c, W, H: shifted(c, W, H, 0, 0), lambda c, W, H: shifted(c, W, H, 0.1, -0.1), [])
case('shift_5', '全体が5mmずれた上で線を1本追加', A3W, A3H, lambda c, W, H: shifted(c, W, H, 0, 0), lambda c, W, H: shifted(c, W, H, 5, -3, True), [box(200 * MM, 59 * MM, 60 * MM, 2 * MM, A3H, kind='追加')])
# 13) 線の太さだけ・実線→破線
def thick(c, W, H, lw=0.35, dash=None):
    base(c, W, H, 1); c.setLineWidth(lw)
    if dash: c.setDash(dash)
    c.line(300 * MM, 80 * MM, 360 * MM, 80 * MM); c.setDash(); c.setLineWidth(0.35)
case('thick', '線の太さだけ変更（0.35→0.7mm）', A3W, A3H, lambda c, W, H: thick(c, W, H, 0.35 * MM), lambda c, W, H: thick(c, W, H, 0.7 * MM), [box(300 * MM, 79 * MM, 60 * MM, 2 * MM, A3H, kind='太さ')])
case('dash', '実線を破線に変更', A3W, A3H, lambda c, W, H: thick(c, W, H, 0.35 * MM), lambda c, W, H: thick(c, W, H, 0.35 * MM, [3 * MM, 1.5 * MM]), [box(300 * MM, 79 * MM, 60 * MM, 2 * MM, A3H, kind='線種')])
# 14) 線で描いた文字（文字の情報なし）の数字1つの書き換え
SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg'}
def seg7(c, x, y, s, h=2.5 * MM):
    w = h * 0.55
    P = {'a': ((0, h), (w, h)), 'b': ((w, h), (w, h / 2)), 'c': ((w, h / 2), (w, 0)), 'd': ((0, 0), (w, 0)), 'e': ((0, 0), (0, h / 2)), 'f': ((0, h / 2), (0, h)), 'g': ((0, h / 2), (w, h / 2))}
    for ch in s:
        for k in SEG.get(ch, ''): (x0, y0), (x1, y1) = P[k]; c.line(x + x0, y + y0, x + x1, y + y1)
        x += w * 1.6
def vt(c, W, H, s): base(c, W, H, 1); c.setLineWidth(0.25 * MM); seg7(c, 150 * MM, 40 * MM, s)
case('vectext', '線で描いた数字の1文字書き換え（427→437）', A3W, A3H, lambda c, W, H: vt(c, W, H, '427'), lambda c, W, H: vt(c, W, H, '437'), [box(150 * MM, 39 * MM, 8 * MM, 4 * MM, A3H, kind='変更')])
# 15) スキャン図面（画像。ノイズ・0.3°の傾き・1mmのずれ）＋線を1本追加
try:
    import fitz
except ImportError:
    fitz = None
from PIL import Image, ImageFilter
import subprocess, tempfile
def raster(src_pdf, dst_pdf, angle, dx_px, seed):
    with tempfile.TemporaryDirectory() as td:
        subprocess.run(['pdftoppm', '-r', '150', '-gray', '-png', src_pdf, f'{td}/p'], check=True)
        im = Image.open(sorted(os.listdir(td) and [f'{td}/{f}' for f in os.listdir(td)])[0]).convert('L')
        im = im.rotate(angle, resample=Image.BICUBIC, fillcolor=255, translate=(dx_px, 0))
        rr = random.Random(seed); px = im.load()
        for _ in range(im.size[0] * im.size[1] // 400):
            x, y = rr.randrange(im.size[0]), rr.randrange(im.size[1]); px[x, y] = rr.choice((0, 90, 160))
        im = im.filter(ImageFilter.GaussianBlur(0.6))
        b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0)
        c = canvas.Canvas(dst_pdf, pagesize=(A3W, A3H)); c.drawImage(ImageReader(b), 0, 0, A3W, A3H); c.save()
tmp_o, tmp_n = f'{OUT}/_v_old.pdf', f'{OUT}/_v_new.pdf'
for path, add in ((tmp_o, False), (tmp_n, True)):
    c = canvas.Canvas(path, pagesize=(A3W, A3H)); base(c, A3W, A3H, 5)
    if add: c.setLineWidth(0.5 * MM); c.line(200 * MM, 60 * MM, 260 * MM, 60 * MM)
    c.save()
raster(tmp_o, f'{OUT}/scan_old.pdf', 0, 0, 1); raster(tmp_n, f'{OUT}/scan_new.pdf', 0.3, 6, 2)
os.remove(tmp_o); os.remove(tmp_n)
cases['scan'] = {'desc': 'スキャン図面（ノイズ・0.3°傾き・1mmずれ）で線を1本追加', 'truth': [box(200 * MM, 58 * MM, 60 * MM, 4 * MM, A3H, kind='追加')], 'pageW_mm': A3W / MM, 'pageH_mm': A3H / MM}
# 16) 塗りの色だけの変更・塗りの追加・ハッチングの変更
def fillc(c, W, H, col):
    base(c, W, H, 1)
    if col: c.setFillColorRGB(*col); c.rect(320 * MM, 200 * MM, 30 * MM, 15 * MM, stroke=1, fill=1); c.setFillColorRGB(0, 0, 0)
    else: c.rect(320 * MM, 200 * MM, 30 * MM, 15 * MM, stroke=1, fill=0)
case('fill_color', '塗りの色だけ変更（灰→赤）', A3W, A3H, lambda c, W, H: fillc(c, W, H, (0.6, 0.6, 0.6)), lambda c, W, H: fillc(c, W, H, (0.9, 0.1, 0.1)), [box(320 * MM, 200 * MM, 30 * MM, 15 * MM, A3H, kind='塗り')])
case('fill_add', '枠の中を塗りつぶした（塗りの追加）', A3W, A3H, lambda c, W, H: fillc(c, W, H, None), lambda c, W, H: fillc(c, W, H, (0.6, 0.6, 0.6)), [box(320 * MM, 200 * MM, 30 * MM, 15 * MM, A3H, kind='塗り')])
def hatch(c, W, H, step):
    base(c, W, H, 1); c.rect(120 * MM, 180 * MM, 40 * MM, 20 * MM)
    p = c.beginPath(); p.rect(120 * MM, 180 * MM, 40 * MM, 20 * MM); c.saveState(); c.clipPath(p, stroke=0)
    x = 100
    while x < 170: c.line(x * MM, 180 * MM, (x + 20) * MM, 200 * MM); x += step
    c.restoreState()
case('hatch', 'ハッチングの間隔を変更（3mm→2mm）', A3W, A3H, lambda c, W, H: hatch(c, W, H, 3), lambda c, W, H: hatch(c, W, H, 2), [box(120 * MM, 180 * MM, 40 * MM, 20 * MM, A3H, kind='ハッチング')])
# 17) 文字だけの追加・削除（離れた2か所）
def tad(c, W, H, a, b):
    base(c, W, H, 1); c.setFont(F, 2.5 * MM * 0.8)
    if a: c.drawString(60 * MM, 250 * MM, '撤去予定 A-3')
    if b: c.drawString(330 * MM, 40 * MM, '新設 B-7')
case('text_adddel', '文字の削除1か所と追加1か所（離れた場所）', A3W, A3H, lambda c, W, H: tad(c, W, H, True, False), lambda c, W, H: tad(c, W, H, False, True),
     [box(60 * MM, 249 * MM, 22 * MM, 4 * MM, A3H, kind='文字削除'), box(330 * MM, 39 * MM, 15 * MM, 4 * MM, A3H, kind='文字追加')])
# 18) 既存の線に重なる線の追加（色違い：赤い線を黒い線の上に）
def ovc(c, W, H, add):
    base(c, W, H, 1)
    if add: c.setStrokeColorRGB(1, 0, 0); c.line(100 * MM, A3H * 0.5, 140 * MM, A3H * 0.5); c.setStrokeColorRGB(0, 0, 0)
case('overlap_color', '既存の黒い線の上に赤い線を重ねて追加（見た目は赤に変わる）', A3W, A3H, lambda c, W, H: ovc(c, W, H, False), lambda c, W, H: ovc(c, W, H, True), [box(100 * MM, A3H * 0.5 - 1 * MM, 40 * MM, 2 * MM, A3H, kind='重なり')])
json.dump(cases, open(f'{OUT}/truth.json', 'w'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

# 「比べる範囲の指定」の検証用ダミー図面（版5.3）。答えと範囲を truth.json に書く（実図面は使わない）
import sys, os, json, random, shutil
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
F = 'HeiseiMin-W3'; MM = 72 / 25.4
OUT = sys.argv[1]; BENCH = sys.argv[2] if len(sys.argv) > 2 else None
os.makedirs(OUT, exist_ok=True)
W, H = landscape(A3)
def base(c, seed=1):
    r = random.Random(seed)
    c.setLineWidth(0.5); c.rect(10 * MM, 10 * MM, W - 20 * MM, H - 20 * MM)
    c.setLineWidth(0.35)
    for y in (H * 0.35, H * 0.5, H * 0.65): c.line(20 * MM, y, W - 20 * MM, y)
    x = 30 * MM; n = 0
    while x < W - 40 * MM:
        n += 1; km = r.randint(100, 999); y = (H * 0.35, H * 0.5, H * 0.65)[n % 3]
        c.circle(x, y + 6 * MM, 2.2 * MM); c.line(x, y, x, y + 4 * MM); c.rect(x - 1.5 * MM, y - 6 * MM, 3 * MM, 2 * MM)
        c.setFont(F, 2.5 * MM * 0.8); c.drawString(x - 4 * MM, y + 10 * MM, f'{n}k{km}')
        x += 28 * MM
    # 表題欄らしい枠（右下）
    c.rect(300 * MM, 12 * MM, 108 * MM, 30 * MM); c.setFont(F, 3 * MM * 0.8); c.drawString(305 * MM, 34 * MM, '表題欄（ダミー）')
def box(x, ytop, w, h, kind=''):   # 左上からの mm
    return {'page': 1, 'x': x, 'y': ytop, 'w': w, 'h': h, 'kind': kind}
def pdf_y(ytop_mm): return (297 - ytop_mm) * MM   # 左上からの mm → PDF の y
R = {'x': 100, 'y': 150, 'w': 150, 'h': 110}       # 比べる範囲（左上からの mm）
cases = {}
def save(name, fn_old, fn_new):
    for side, fn in (('old', fn_old), ('new', fn_new)):
        c = canvas.Canvas(f'{OUT}/{name}_{side}.pdf', pagesize=(W, H)); fn(c); c.save()
def text_at(c, x, ytop, s, size=2.5):
    c.setFont(F, size * MM * 0.8); c.drawString(x * MM, pdf_y(ytop) - size * MM * 0.8, s)

# 1) 範囲の中と外に変更が混ざった図面
def mix(c, new):
    base(c)
    text_at(c, 200, 230, '地上子 8k437' if new else '地上子 8k427')          # 中：文字の書き換え
    text_at(c, 30, 60, '測点 No.129' if new else '測点 No.128')              # 外：文字の書き換え
    if new:
        c.line(120 * MM, pdf_y(240), 170 * MM, pdf_y(240))                   # 中：線の追加
        c.line(300 * MM, pdf_y(120), 350 * MM, pdf_y(120))                   # 外：線の追加
        c.setFillColorRGB(0.6, 0.6, 0.6); c.rect(320 * MM, pdf_y(100), 30 * MM, 20 * MM, stroke=1, fill=1); c.setFillColorRGB(0, 0, 0)  # 外：塗り
        c.setStrokeColorRGB(1, 0, 0)
    c.line(20 * MM, pdf_y(280), 80 * MM, pdf_y(280)); c.setStrokeColorRGB(0, 0, 0)  # 外：色だけ変更
    if not new: c.rect(320 * MM, pdf_y(100), 30 * MM, 20 * MM)
save('area_mix', lambda c: mix(c, False), lambda c: mix(c, True))
inside = [box(120, 239, 50, 2, '追加'), box(200, 229, 25, 4, '変更')]
outside = [box(300, 119, 50, 2, '追加'), box(30, 59, 25, 4, '変更'), box(320, 80, 30, 20, '塗り'), box(20, 279, 60, 2, '色変更')]
cases['area_in'] = {'desc': '範囲だけ比べる：中に2か所、外に4か所の変更', 'files': 'area_mix', 'area': {'mode': 'in', **R}, 'truth': inside}
cases['area_out'] = {'desc': '範囲を除いて比べる：同じ図面で、外の4か所だけ', 'files': 'area_mix', 'area': {'mode': 'out', **R}, 'truth': outside}
cases['area_all'] = {'desc': '範囲の指定なし：同じ図面で6か所すべて', 'files': 'area_mix', 'truth': inside + outside}

cases['area_drag'] = {'desc': '図の上をドラッグして範囲を囲む（範囲だけ比べる）', 'files': 'area_mix', 'area': {'mode': 'in', 'drag': True, **R}, 'truth': inside}

# 2) 範囲の境目にかかる変更
def cross(c, new):
    base(c)
    text_at(c, 180, 146, 'KM-10' if not new else 'KM-11')     # 中心が範囲の外（上の境目 150mm のすぐ外）→ 示さない
    text_at(c, 180, 152, 'S-20' if not new else 'S-21')       # 中心が範囲の内（境目のすぐ内）→ 示す
    if new:
        c.line(70 * MM, pdf_y(247), 130 * MM, pdf_y(247))     # 左の境目 100mm をまたぐ線 → 100〜130mm の部分だけ
        c.setFillColorRGB(0.5, 0.5, 0.5); c.rect(200 * MM, pdf_y(275), 30 * MM, 25 * MM, stroke=0, fill=1); c.setFillColorRGB(0, 0, 0)  # 下の境目 260mm をまたぐ塗り → 250〜260mm の部分だけ
save('area_cross', lambda c: cross(c, False), lambda c: cross(c, True))
cases['area_cross'] = {'desc': '範囲の境目をまたぐ線・塗り、境目のすぐ外と内の文字', 'files': 'area_cross', 'area': {'mode': 'in', **R},
    'truth': [box(100, 246, 30, 2, '追加'), box(200, 250, 30, 10, '塗り'), box(180, 152, 10, 3, '変更')],
    'forbid': [box(180, 146, 10, 3)]}

# 3) 全体が 0.1mm ずれただけ（境目に線が重なる）→ 0件
def edge(c, dx):
    c.translate(dx * MM, dx * MM); base(c)
    c.line(100 * MM, pdf_y(140), 100 * MM, pdf_y(270)); c.line(80 * MM, pdf_y(150), 270 * MM, pdf_y(150))   # 範囲の境目と同じ位置の線
save('area_edge', lambda c: edge(c, 0), lambda c: edge(c, 0.1))
cases['area_edge'] = {'desc': '境目に線が重なる図面を0.1mmずらしただけ（変更なし）', 'files': 'area_edge', 'area': {'mode': 'in', **R}, 'truth': []}

# 4) スキャン図面（画像で比べる）で、変更のある所を除く → 0件
if BENCH and os.path.exists(f'{BENCH}/scan_old.pdf'):
    for side in ('old', 'new'): shutil.copy(f'{BENCH}/scan_{side}.pdf', f'{OUT}/area_scan_{side}.pdf')
    cases['area_scan'] = {'desc': 'スキャン図面：変更のある所（線の追加）を範囲から除く', 'files': 'area_scan', 'area': {'mode': 'out', 'x': 190, 'y': 225, 'w': 80, 'h': 25}, 'truth': []}
    cases['area_scan_in'] = {'desc': 'スキャン図面：変更のある所を含む範囲だけ比べる', 'files': 'area_scan', 'area': {'mode': 'in', 'x': 150, 'y': 200, 'w': 150, 'h': 60},
        'truth': [{'page': 1, 'x': 200, 'y': 297 - 62, 'w': 60, 'h': 4, 'kind': '追加'}]}
# 5) 90°回転したページ（CADのPDFによくある）で線を1本追加。雲と番号が正しい位置・向きに付くかを見る
if BENCH and os.path.exists(f'{BENCH}/line_add_old.pdf'):
    import pypdf
    for side in ('old', 'new'):
        rd = pypdf.PdfReader(f'{BENCH}/line_add_{side}.pdf'); wr = pypdf.PdfWriter()
        for pg in rd.pages: pg.rotate(90); wr.add_page(pg)
        wr.write(f'{OUT}/rot90_{side}.pdf')
    cases['rot90'] = {'desc': '90°回転したページで線を1本追加', 'files': 'rot90', 'truth': [{'page': 1, 'x': 59, 'y': 200, 'w': 2, 'h': 60, 'kind': '追加'}], 'rotated': True}
for v in cases.values():
    v['pageW_mm'], v['pageH_mm'] = (H / MM, W / MM) if v.get('rotated') else (W / MM, H / MM)
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

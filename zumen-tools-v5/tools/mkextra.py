# 版5.4 の追加検証：長い線（約380mm）と、図面の離れた所の3本をまとめて重ね描きした場合も「重ね描き」として見つかるか
import sys, os, json, random
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
pdfmetrics.registerFont(UnicodeCIDFont('HeiseiMin-W3'))
MM = 72 / 25.4; OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
W, H = landscape(A3)
def base(c):
    r = random.Random(1); c.setLineWidth(0.5); c.rect(10 * MM, 10 * MM, W - 20 * MM, H - 20 * MM); c.setLineWidth(0.35)
    for y in (H * 0.35, H * 0.5, H * 0.65): c.line(20 * MM, y, W - 20 * MM, y)
    x = 30 * MM; n = 0
    while x < W - 40 * MM:
        n += 1; y = (H * 0.35, H * 0.5, H * 0.65)[n % 3]
        c.circle(x, y + 6 * MM, 2.2 * MM); c.line(x, y, x, y + 4 * MM); c.rect(x - 1.5 * MM, y - 6 * MM, 3 * MM, 2 * MM)
        c.setFont('HeiseiMin-W3', 2.5 * MM * 0.8); c.drawString(x - 4 * MM, y + 10 * MM, f'{n}k{r.randint(100, 999)}'); x += 28 * MM
cases = {}
def save(name, fo, fn):
    for side, f in (('old', fo), ('new', fn)):
        c = canvas.Canvas(f'{OUT}/{name}_{side}.pdf', pagesize=(W, H)); f(c); c.save()
def long1(c): base(c); c.setLineWidth(0.35); c.line(20 * MM, H * 0.5, W - 20 * MM, H * 0.5)
save('overlap_long', base, long1)
yt = 297 - 297 * 0.5
cases['overlap_long'] = {'desc': '長い線（約380mm）に同じ線をぴったり重ねて追加', 'truth': [{'page': 1, 'x': 20, 'y': yt - 1, 'w': 380, 'h': 2, 'kind': '重ね描き'}]}
def three(c): base(c); c.setLineWidth(0.35); [c.line(20 * MM, y, W - 20 * MM, y) for y in (H * 0.35, H * 0.5, H * 0.65)]
save('overlap_three', base, three)
cases['overlap_three'] = {'desc': '離れた3本の長い線（各約380mm）に同じ線を重ねて追加', 'truth': [{'page': 1, 'x': 20, 'y': 297 - 297 * f - 1, 'w': 380, 'h': 2, 'kind': '重ね描き'} for f in (0.35, 0.5, 0.65)]}
for v in cases.values(): v['pageW_mm'], v['pageH_mm'] = W / MM, H / MM
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

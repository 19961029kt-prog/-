# 自動の位置合わせが外れる組（版5.4の追加検証）。大きな回転・縮尺違い・切り取り・共通図形が少ない・90°回して縦向き。
# 文字を入れない（または少ない）ので、文字の位置では合わせられない。旧版→新版の対応点（わざと約1〜1.5mmずらしたクリック）と答えを truth.json に書く
import sys, os, json, math, random
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A3, A4, landscape, portrait
MM = 72 / 25.4
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
W, H = landscape(A3); PW, PH = W / MM, H / MM   # 420 × 297
ERR = [(1.2, -0.9), (-1.0, 1.3), (0.8, 1.1)]
def drawing(c, add=None, skip=None, sparse=False, seed=7):
    """文字の無い配線図ふうの図（座標は旧版の紙の mm、原点は左下）"""
    r = random.Random(seed)
    c.setLineWidth(0.5); c.rect(60 * MM, 50 * MM, 280 * MM, 200 * MM); c.setLineWidth(0.35)
    rows = range(0, 9, 4) if sparse else range(9)
    n = 0
    for k in rows:
        y = (70 + 20 * k) * MM; c.line(70 * MM, y, 330 * MM, y)
        for j in range(2 if sparse else r.randint(3, 5)):
            n += 1; x = r.uniform(80, 320) * MM
            if skip and n in skip: continue
            c.circle(x, y + 5 * MM, 2 * MM); c.line(x, y, x, y + 3 * MM); c.rect(x - 1.5 * MM, y - 5 * MM, 3 * MM, 2 * MM)
    if add == 'line': c.setLineWidth(0.35); c.line(150 * MM, 160 * MM, 210 * MM, 160 * MM)
    if add == 'block':   # 新しい区画（記号12個）を追加
        c.setLineWidth(0.35); c.line(80 * MM, 120 * MM, 320 * MM, 120 * MM)
        for j in range(12):
            x = (90 + 20 * j) * MM; c.circle(x, 125 * MM, 2 * MM); c.line(x, 120 * MM, x, 123 * MM)
    return n
def symbol_pos(seed=7, sparse=False):
    r = random.Random(seed); out = []
    for k in (range(0, 9, 4) if sparse else range(9)):
        y = 70 + 20 * k
        for j in range(2 if sparse else r.randint(3, 5)): out.append((r.uniform(80, 320), y))
    return out
def mk(name, size_old, size_new, f_old, f_new):
    for side, size, f in (('old', size_old, f_old), ('new', size_new, f_new)):
        c = canvas.Canvas(f'{OUT}/{name}_{side}.pdf', pagesize=size); f(c); c.save()
def sim(deg, sc, tx, ty, cxy=(PW / 2, PH / 2), newH=PH):
    """旧版の左下 mm 座標を、中心 cxy まわりに deg 回して sc 倍し (tx, ty) ずらす → 新版の左下 mm。返すのは左上基準の写像"""
    a = math.radians(deg); cx, cy = cxy
    def p(X, Y): dx, dy = X - cx, Y - cy; return cx + tx + sc * (dx * math.cos(a) - dy * math.sin(a)), cy + ty + sc * (dx * math.sin(a) + dy * math.cos(a))
    def tl(x, y): X, Y = p(x, PH - y); return X, newH - Y
    def tf(c): c.translate((cx + tx) * MM, (cy + ty) * MM); c.rotate(deg); c.scale(sc, sc); c.translate(-cx * MM, -cy * MM)
    return tl, tf
def pairs(f, marks):
    return [{'o': [x, y], 'n': [round(f(x, y)[0] + ex, 2), round(f(x, y)[1] + ey, 2)]} for (x, y), (ex, ey) in zip(marks, ERR)]
def box(x, ytop, w, h, kind=''): return {'page': 1, 'x': x, 'y': ytop, 'w': w, 'h': h, 'kind': kind}
CORNERS = [(60, 47), (340, 247), (340, 47)]   # 枠の左上・右下・右上（旧版の左上からの mm）
LINE = box(150, PH - 161, 60, 2, '追加')
cases = {}
def case(name, desc, truth, f, nw, nh, marks=CORNERS, area=None):
    cases[name] = {'desc': desc, 'files': name, 'truth': truth, 'manual': pairs(f, marks), 'newW_mm': nw, 'newH_mm': nh, 'pageW_mm': PW, 'pageH_mm': PH}
    if area: cases[name]['area'] = area
# 1) 10°回転（自動は±1.5°までしか探さない）
f, tf = sim(10, 1, 0, 0)
mk('h_rot10', (W, H), (W, H), lambda c: drawing(c), lambda c: (tf(c), drawing(c, 'line')))
case('h_rot10', '文字の無い図面が10°回転した新版：線を1本追加', [LINE], f, PW, PH)
# 2) 同じA3の紙で75%に縮小（紙の大きさが同じなので自動は縮尺を探さない）＋記号を1つ削除
f, tf = sim(0, 0.75, 0, 0); sx, sy = symbol_pos()[4]
mk('h_scale75', (W, H), (W, H), lambda c: drawing(c), lambda c: (tf(c), drawing(c, skip={5})))
case('h_scale75', '同じA3の紙に75%で縮めて出した新版：記号を1つ削除', [box(sx - 4, PH - (sy + 9), 8, 16, '削除')], f, PW, PH)
# 3) 切り取り：新版はA4横に、旧版の一部（横140〜437mm…のうち紙に入る所）を原寸で切り出した図。範囲指定で重なる所だけ比べる
cx0, cy0 = 100, 60   # 旧版の左下 mm のうち、新版の左下に来る点
mk('h_crop', (W, H), landscape(A4), lambda c: drawing(c), lambda c: (c.translate(-cx0 * MM, -cy0 * MM), drawing(c, 'line')))
SP = [(x, PH - y) for x, y in symbol_pos() if 115 < x < 320 and 75 < y < 255]
CROPMARKS = [(340, 47), SP[0], SP[-1]]   # 枠の右上の角と、記号2つ（旧版の左上からの mm）
fcrop = lambda x, y: (x - cx0, 210 - ((PH - y) - cy0))
case('h_crop', '旧版の一部をA4に原寸で切り出した新版（範囲指定で重なる所だけ比べる）：線を1本追加', [LINE], fcrop, 297, 210,
     marks=CROPMARKS, area={'mode': 'in', 'x': cx0 + 2, 'y': PH - (cy0 + 210) + 2, 'w': 297 - 4, 'h': 210 - 4})
# 4) 共通の図形が少ない：まばらな旧版を右へ70mm・下へ50mmずらし、新しい区画（記号12個）を足した
def few_new(c): c.translate(70 * MM, -40 * MM); drawing(c, 'block', sparse=True)
mk('h_few', (W, H), (W, H), lambda c: drawing(c, sparse=True), few_new)
case('h_few', '共通の図形が少ない（まばらな図が右へ70mm・下へ40mmずれ、新しい区画を追加）', [box(76, PH - 130, 250, 15, '追加')], lambda x, y: (x + 70, y + 40), PW, PH,
     marks=[(60, 47), (340, 247), (60, 247)])
# 3b) 切り取り＋拡大：旧版の一部（左下 140,80 から 210×148.5mm）を2倍にしてA3いっぱいに出した詳細図。範囲指定で重なる所だけ比べる
def crop2(c): c.scale(2, 2); c.translate(-140 * MM, -80 * MM); drawing(c, 'line')
mk('h_crop2x', (W, H), (W, H), lambda c: drawing(c), crop2)
SP2 = [(x, PH - y) for x, y in symbol_pos() if 150 < x < 340 and 90 < y < 220]
case('h_crop2x', '旧版の一部を2倍に拡大してA3に出した詳細図（範囲指定で重なる所だけ比べる）：線を1本追加', [LINE],
     lambda x, y: (2 * (x - 140), PH - 2 * ((PH - y) - 80)), PW, PH, marks=[SP2[0], SP2[len(SP2) // 2], SP2[-1]],
     area={'mode': 'in', 'x': 142, 'y': PH - (80 + 148.5) + 2, 'w': 206, 'h': 144.5})
# 4b) 共通の図形が少ない上に、3°回って少しずれた新版（新しい区画を追加）
f, tf = sim(3, 1, 20, -15)
mk('h_few_rot', (W, H), (W, H), lambda c: drawing(c, sparse=True), lambda c: (tf(c), drawing(c, 'block', sparse=True)))
case('h_few_rot', '共通の図形が少なく、3°回って右へ20mm・下へ15mmずれた新版：新しい区画を追加', [box(76, PH - 130, 250, 15, '追加')], f, PW, PH,
     marks=[(60, 47), (340, 247), (60, 247)])
# 5) 90°回して縦向きのA3に出した新版
def rot90(c): c.translate(H, 0); c.rotate(90); drawing(c, 'line')
mk('h_rot90', (W, H), portrait(A3), lambda c: drawing(c), rot90)
case('h_rot90', '90°回して縦向きのA3に出した新版（文字なし）：線を1本追加', [LINE], lambda x, y: (y, PW - x), PH, PW)
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
auto = {k: {kk: vv for kk, vv in v.items() if kk != 'manual'} for k, v in cases.items()}
os.makedirs(OUT + '_auto', exist_ok=True)
for k in cases:
    for s in ('old', 'new'):
        src = f'{OUT}/{k}_{s}.pdf'; dst = f'{OUT}_auto/{k}_{s}.pdf'
        open(dst, 'wb').write(open(src, 'rb').read())
json.dump(auto, open(f'{OUT}_auto/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

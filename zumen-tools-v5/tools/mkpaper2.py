# DXF のペーパー空間の残り（版5.8）の検証用ダミー：回転したビューポート・3Dの向きのビューポート・四角以外の切り抜き・R12形式のビューポート・透視のビューポート
# 答えの分かっている旧版・新版の組と truth.json を作る（実図面は使わない）。ページ：1＝モデル空間、2＝レイアウト（R12 は「ペーパー空間」）
# 答えの四角は、ツールと同じ求め方（見る向きは任意軸のきまり、ねじれ角は反時計回り）で計算する。この求め方が CAD の表示と同じかは実図面で未確認
import sys, os, json, math, random
import ezdxf
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
M = 10
def poly(L, pts, dxfattribs=None, close=True):
    if L.doc.dxfversion < 'AC1015': return L.add_polyline2d(pts, close=close, dxfattribs=dxfattribs or {})
    return L.add_lwpolyline(pts, close=close, dxfattribs=dxfattribs or {})
def model(m, mod):
    r = random.Random(2)
    poly(m, [(0, 0), (800, 0), (800, 400), (0, 400)])
    for y in (100, 200, 300):
        m.add_line((20, y), (780, y))
        for j in range(12):
            x = 40 + 60 * j + (y // 100) * 5
            km = r.randint(100, 999)
            m.add_circle((x, y + 8), 4); m.add_line((x, y), (x, y + 4)); m.add_text(f'{y // 100}-{j}k{km}', dxfattribs={'height': 5, 'layer': '注記'}).set_placement((x - 8, y + 16))
    for (x0, y0, x1, y1) in mod.get('lines', []): m.add_line((x0, y0), (x1, y1))
def paper(L, title='改訂 A'):
    poly(L, [(0, 0), (420, 0), (420, 297), (0, 297)])
    poly(L, [(10, 10), (410, 10), (410, 287), (10, 287)])
    poly(L, [(290, 12), (408, 12), (408, 52), (290, 52)], {'layer': '表題'})
    L.add_text('図番 S-002', dxfattribs={'height': 4, 'layer': '表題'}).set_placement((295, 40))
    L.add_text(title, dxfattribs={'height': 4, 'layer': '表題'}).set_placement((295, 30))
# ビューポートの決め方（ツールの dxf.js と同じ式）
def axes(d):
    n = math.sqrt(sum(c * c for c in d)); N = [c / n for c in d]
    cr = lambda a, b: [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    nz = lambda a: [c / math.sqrt(sum(q * q for q in a)) for c in a]
    Ax = nz(cr([0, 1, 0], N) if abs(N[0]) < 1 / 64 and abs(N[1]) < 1 / 64 else cr([0, 0, 1], N))
    return Ax, nz(cr(N, Ax))
class VP:
    def __init__(s, center, size, vh, twist=0.0, d=(0, 0, 1), look=(400, 200)):
        s.c, s.size, s.vh, s.tw, s.d = center, size, vh, twist, d
        s.Ax, s.Ay = axes(d); u, v = s.dcs(*look); s.vc = (u, v)   # 見たいモデルの点を、ビューポートの真ん中に
    def dcs(s, x, y):
        u, v = x * s.Ax[0] + y * s.Ax[1], x * s.Ay[0] + y * s.Ay[1]; t = math.radians(s.tw)
        return u * math.cos(t) - v * math.sin(t), u * math.sin(t) + v * math.cos(t)
    def paper(s, x, y):
        k = s.size[1] / s.vh; u, v = s.dcs(x, y)
        return s.c[0] + k * (u - s.vc[0]), s.c[1] + k * (v - s.vc[1])
    def add(s, L, **kw):
        v = L.add_viewport(center=s.c, size=s.size, view_center_point=s.vc, view_height=s.vh)
        v.dxf.view_twist_angle = s.tw; v.dxf.view_direction_vector = s.d
        for a, b in kw.items(): setattr(v.dxf, a, b)
        return v
    def box(s, x0, y0, x1, y1, page=2, pad=1):   # モデルの四角 → レイアウトのページ（四隅を写した外接の四角）
        P = [s.paper(x, y) for x in (x0, x1) for y in (y0, y1)]
        X0, X1 = min(p[0] for p in P) - pad, max(p[0] for p in P) + pad; Y0, Y1 = min(p[1] for p in P) - pad, max(p[1] for p in P) + pad
        return {'page': page, 'x': X0 + M, 'y': 297 + M - Y1, 'w': X1 - X0, 'h': Y1 - Y0, 'kind': ''}
def pm(x0, y0, x1, y1, kind=''):   # 1ページ目（モデル空間）
    return {'page': 1, 'x': x0 - 1 + M, 'y': 400 + M - y1 - 1, 'w': x1 - x0 + 2, 'h': y1 - y0 + 2, 'kind': kind}
def pp(x0, y0, x1, y1, page=2):
    return {'page': page, 'x': x0 + M, 'y': 297 + M - y1, 'w': x1 - x0, 'h': y1 - y0, 'kind': ''}
ROT = VP((200, 160), (360, 220), 420, twist=30)
ISO = VP((200, 160), (360, 220), 520, d=(1, -1, 1))
FRONT = VP((200, 160), (360, 220), 420, d=(0, -1, 2))
CLIP = VP((200, 160), (360, 220), 420)          # 切り抜きの形：左下が欠けたL字（ビューポートの四角 20〜380 × 50〜270）
LSHAPE = [(20, 160), (200, 160), (200, 50), (380, 50), (380, 270), (20, 270)]
PERSP = VP((200, 160), (360, 220), 420)
def doc(V, mod=None, clip=False, persp=False):
    mod = mod or {}
    d = ezdxf.new('R2010', setup=True); d.header['$INSUNITS'] = 4
    d.layers.add('注記', color=7); d.layers.add('表題', color=7); d.layers.add('切り抜き', color=8)
    model(d.modelspace(), mod)
    A = d.layouts.get('Layout1'); d.layouts.rename('Layout1', 'A3図面'); paper(A)
    v = V.add(A)
    if clip:
        b = poly(A, LSHAPE, {'layer': '切り抜き'})
        v.dxf.clipping_boundary_handle = b.dxf.handle; v.dxf.flags = v.dxf.flags | 0x10000
    if persp: v.dxf.flags = v.dxf.flags | 1
    return d
cases = {}
def case(name, desc, V, mod, truth, **kw):
    doc(V, None, **kw).saveas(f'{OUT}/{name}_old.dxf'); doc(V, mod, **kw).saveas(f'{OUT}/{name}_new.dxf')
    cases[name] = {'desc': desc, 'files': name, 'ext': 'dxf', 'truth': truth, 'pageW_mm': 440, 'pageH_mm': 317}
def ln(x0, y0, x1, y1): return {'lines': [(x0, y0, x1, y1)]}
case('q_rot_same', '回転したビューポート（ねじれ角30°）：変更なし', ROT, {}, [])
case('q_rot_line', '回転したビューポート（30°）の中に入るモデルの所に線を追加：モデル空間と、回して描いたレイアウトに出る', ROT, ln(300, 250, 460, 250),
     [pm(300, 250, 460, 250), ROT.box(300, 250, 460, 250)])
# ねじれ角だけ変える（30°→34°）：ビューポートの中が全部変わる
def case_tw():
    R2 = VP((200, 160), (360, 220), 420, twist=34); R2.vc = ROT.vc
    doc(ROT).saveas(f'{OUT}/q_rot_twist_old.dxf'); doc(R2).saveas(f'{OUT}/q_rot_twist_new.dxf')
    cases['q_rot_twist'] = {'desc': 'ビューポートのねじれ角だけ変更（30°→34°）：レイアウトのビューポートの中だけが変わる', 'files': 'q_rot_twist', 'ext': 'dxf', 'truth': [pp(20, 50, 380, 270)], 'pageW_mm': 440, 'pageH_mm': 317}
case_tw()
case('q_iso_same', '3Dの向きのビューポート（南東から見下ろす向き）：変更なし', ISO, {}, [])
case('q_iso_line', '3Dの向き（南東から）のビューポートで、モデルに線を追加：斜めに投影した位置に出る', ISO, ln(300, 250, 460, 250),
     [pm(300, 250, 460, 250), ISO.box(300, 250, 460, 250)])
case('q_front_line', '3Dの向き（手前斜め上から）のビューポートで、モデルの記号の横に線を追加：縦が縮んだ位置に出る', FRONT, ln(100, 130, 260, 130),
     [pm(100, 130, 260, 130), FRONT.box(100, 130, 260, 130)])
case('q_clip_same', '四角以外の切り抜き（L字のポリライン）のビューポート：変更なし', CLIP, {}, [], clip=True)
# L字の中：紙の (220〜340, 200) あたり → モデル x = 400 + (X-200)/k、k = 220/420
def m_of(X, Y): k = 220 / 420; return 400 + (X - 200) / k, 200 + (Y - 160) / k
(a0, b0), (a1, _) = m_of(230, 210), m_of(340, 210)
case('q_clip_in', 'L字の切り抜きの中に入るモデルの所に線を追加：モデル空間とレイアウトに出る', CLIP, ln(a0, b0, a1, b0),
     [pm(a0, b0, a1, b0), CLIP.box(a0, b0, a1, b0)], clip=True)
(c0, e0), (c1, _) = m_of(40, 80), m_of(170, 80)
case('q_clip_out', 'ビューポートの四角の中だが、L字の切り抜きの外（欠けた左下）に線を追加：モデル空間にだけ出る（レイアウトには出ないのが正しい）', CLIP, ln(c0, e0, c1, e0),
     [pm(c0, e0, c1, e0)], clip=True)
case('q_persp_line', '透視（遠近法）のビューポート：描かない（種類と件数を画面に出す）。モデルの線の追加はモデル空間にだけ出る', PERSP, ln(300, 250, 460, 250),
     [pm(300, 250, 460, 250)], persp=True)
# R12 形式：ペーパー空間のビューポート（拡張データ ACAD / MVIEW）
R12V = VP((200, 160), (360, 220), 420)
def r12(mod=None, title='改訂 A'):
    d = ezdxf.new('R12'); d.layers.add('注記'); d.layers.add('表題'); model(d.modelspace(), mod or {})
    P = d.layouts.get('Layout1'); paper(P, title); R12V.add(P)
    return d
r12().saveas(f'{OUT}/q_r12_same_old.dxf'); r12().saveas(f'{OUT}/q_r12_same_new.dxf')
cases['q_r12_same'] = {'desc': 'AutoCAD R12 形式のビューポート：変更なし', 'files': 'q_r12_same', 'ext': 'dxf', 'truth': [], 'pageW_mm': 440, 'pageH_mm': 317}
r12().saveas(f'{OUT}/q_r12_line_old.dxf'); r12(ln(300, 250, 460, 250)).saveas(f'{OUT}/q_r12_line_new.dxf')
cases['q_r12_line'] = {'desc': 'AutoCAD R12 形式：ビューポートの中に入るモデルの所に線を追加：モデル空間とペーパー空間に出る', 'files': 'q_r12_line', 'ext': 'dxf',
                       'truth': [pm(300, 250, 460, 250), R12V.box(300, 250, 460, 250)], 'pageW_mm': 440, 'pageH_mm': 317}
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

# DXF のペーパー空間（レイアウト）の検証用ダミー（版5.7）。答えの分かっている旧版・新版の組と truth.json を作る（実図面は使わない）
# ページ：1＝モデル空間、2＝レイアウト「A3図面」（全体のビューポート 1/2）、3＝レイアウト「詳細図」（部分のビューポート 2倍）
import sys, os, json, random
import ezdxf
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
M = 10
VP_MAIN = dict(center=(200, 165), size=(360, 200), view_center_point=(400, 200), view_height=400)   # 縮尺 1/2：モデルの x 40〜760・y 0〜400
VP_DET = dict(center=(210, 150), size=(300, 200), view_center_point=(600, 300), view_height=100)    # 縮尺 2：モデルの x 525〜675・y 250〜350
def poly(L, pts, dxfattribs=None):
    if L.doc.dxfversion < 'AC1015': return L.add_polyline2d(pts, close=True, dxfattribs=dxfattribs or {})
    return L.add_lwpolyline(pts, close=True, dxfattribs=dxfattribs or {})
def model(m, mod):
    r = random.Random(2)
    poly(m, [(0, 0), (800, 0), (800, 400), (0, 400)])
    for y in (100, 200, 300):
        m.add_line((20, y), (780, y))
        for j in range(12):
            x = 40 + 60 * j + (y // 100) * 5
            km = r.randint(100, 999)
            if mod.get('sym_del') == (y, j): continue
            m.add_circle((x, y + 8), 4); m.add_line((x, y), (x, y + 4)); m.add_text(f'{y // 100}-{j}k{km}', dxfattribs={'height': 5, 'layer': '注記'}).set_placement((x - 8, y + 16))
    if mod.get('model_line'): m.add_line((100, 60), (300, 60))          # 全体のビューポートの中、詳細図の外
    if mod.get('model_outside'): m.add_line((780, 380), (795, 395))    # どのビューポートにも入らない所（x 760 より右）
    if mod.get('detail'): m.add_circle((600, 280), 10)                  # 詳細図の中
def paper(L, title='改訂 A', note=False, color=7):
    poly(L, [(0, 0), (420, 0), (420, 297), (0, 297)])
    poly(L, [(10, 10), (410, 10), (410, 287), (10, 287)], {'lineweight': 50} if L.doc.dxfversion >= 'AC1015' else {})
    poly(L, [(290, 12), (408, 12), (408, 52), (290, 52)], {'layer': '表題', 'color': color})
    L.add_text('図番 S-001', dxfattribs={'height': 4, 'layer': '表題'}).set_placement((295, 40))
    L.add_text(title, dxfattribs={'height': 4, 'layer': '表題'}).set_placement((295, 30))
    L.add_text('ダミー信号設備 配置図', dxfattribs={'height': 4, 'layer': '表題'}).set_placement((295, 20))
    if note: L.add_line((20, 40), (120, 40))
def doc(mod=None, ver='R2010'):
    mod = mod or {}
    d = ezdxf.new(ver, setup=True); d.header['$INSUNITS'] = 4
    d.layers.add('注記', color=7); d.layers.add('表題', color=7)
    model(d.modelspace(), mod)
    A = d.layouts.get('Layout1'); d.layouts.rename('Layout1', 'A3図面')
    paper(A, mod.get('title', '改訂 A'), mod.get('note'), mod.get('color', 7))
    vm = dict(VP_MAIN);
    if mod.get('vp_scale'): vm['view_height'] = 420
    v = A.add_viewport(**vm)
    if mod.get('frozen'): v.frozen_layers = ['注記']
    D = d.layouts.new('詳細図'); paper(D, '詳細 A'); D.add_viewport(**VP_DET)
    if mod.get('layout_add'): N = d.layouts.new('配線図'); paper(N, '配線 A'); N.add_viewport(center=(200, 150), size=(300, 200), view_center_point=(200, 100), view_height=200)
    return d
cases = {}
def freeze341(path, layer):
    # ezdxf はビューポートで凍結したレイヤ（コード 341）を書き出さないので、A3図面のビューポートに直接書き足す
    L = open(path, encoding='utf-8').read().split('\n')
    h = next(L[i - 8].strip() for i in range(len(L)) if L[i].strip() == layer and L[i - 1].strip() == '2' and 'AcDbLayerTableRecord' in L[i - 2])
    e0 = next(i for i in range(len(L)) if L[i].strip() == 'ENTITIES')   # A3図面（今のレイアウト）のビューポートは ENTITIES にある
    for i in range(e0, len(L) - 1):
        if L[i].strip() == '0' and L[i + 1].strip() == 'VIEWPORT':
            j = i + 2
            while not (L[j].strip() == '69'): j += 2
            L[j + 2:j + 2] = ['341', h]; break
    open(path, 'w', encoding='utf-8').write('\n'.join(L))
def case(name, desc, mod, truth, old=None):
    doc(old).saveas(f'{OUT}/{name}_old.dxf'); doc(mod).saveas(f'{OUT}/{name}_new.dxf')
    if mod.get('frozen'): freeze341(f'{OUT}/{name}_new.dxf', '注記')
    cases[name] = {'desc': desc, 'files': name, 'ext': 'dxf', 'truth': truth, 'pageW_mm': 440, 'pageH_mm': 317}
# 答えの四角：モデル空間の四角を各ページの紙の mm（左上原点）に
def pm(x0, y0, x1, y1, kind=''):   # 1ページ目（モデル空間：枠 0〜800 × 0〜400、余白 10）
    return {'page': 1, 'x': x0 + M, 'y': 400 + M - y1, 'w': x1 - x0, 'h': y1 - y0, 'kind': kind}
def vp(V, x0, y0, x1, y1, page, kind=''):   # ビューポート V から見たモデル空間の四角 → レイアウトのページ
    k = V['size'][1] / V['view_height']; cx, cy = V['center']; vx, vy = V['view_center_point']
    X0, Y0, X1, Y1 = cx + k * (x0 - vx), cy + k * (y0 - vy), cx + k * (x1 - vx), cy + k * (y1 - vy)
    return {'page': page, 'x': X0 + M, 'y': 297 + M - Y1, 'w': X1 - X0, 'h': Y1 - Y0, 'kind': kind}
def pp(x0, y0, x1, y1, page, kind=''):   # レイアウトの紙の四角
    return {'page': page, 'x': x0 + M, 'y': 297 + M - y1, 'w': x1 - x0, 'h': y1 - y0, 'kind': kind}
case('p_same', '変更なし（モデル空間・レイアウト2枚とも）', {}, [])
case('p_title', '表題欄の文字の書き換え（レイアウト「A3図面」：改訂 A→B）', {'title': '改訂 B'}, [pp(294, 29, 320, 35, 2)])
case('p_note', 'レイアウトの紙の上に線を追加（ビューポートの外）', {'note': True}, [pp(19, 39, 121, 41, 2)])
case('p_title_color', '表題欄の枠の色だけ変更（ペーパー空間の図形）', {'color': 1}, [pp(289, 11, 409, 53, 2)])
case('p_model_line', 'モデル空間に線を追加：モデル空間のページと、A3図面のビューポートの中に出る', {'model_line': True}, [pm(99, 59, 301, 61), vp(VP_MAIN, 99, 59, 301, 61, 2)])
case('p_outside', 'モデル空間の、どのビューポートにも入らない所に線を追加：モデル空間のページにだけ出る', {'model_outside': True}, [pm(779, 379, 796, 396)])
case('p_detail', '詳細図に入る所に円を追加：モデル空間・A3図面・詳細図（2倍）の3ページに出る', {'detail': True},
     [pm(589, 269, 611, 291), vp(VP_MAIN, 589, 269, 611, 291, 2), vp(VP_DET, 589, 269, 611, 291, 3)])
case('p_sym_del', 'モデル空間の記号を1つ削除：モデル空間とA3図面に出る', {'sym_del': (200, 5)},
     [pm(340, 196, 362, 224), vp(VP_MAIN, 340, 196, 362, 224, 2)])
case('p_vp_scale', 'A3図面のビューポートの縮尺だけ変更（1/2 → 約1/2.1）：A3図面のビューポートの中だけが変わる', {'vp_scale': True}, [pp(20, 65, 380, 265, 2)])
case('p_frozen', 'A3図面のビューポートで「注記」レイヤを凍結：A3図面のビューポートの中の文字が消える', {'frozen': True}, [pp(20, 65, 380, 265, 2)])
# レイアウトを1枚追加（新版だけ4ページ目「配線図」）
case('p_layout_add', 'レイアウト「配線図」を追加（新版だけにあるページ）', {'layout_add': True}, [{'page': 4, 'kind': 'ページ追加', 'x': 0, 'y': 0, 'w': 0, 'h': 0}])
# AutoCAD R12 形式（レイアウトの情報が無く、ペーパー空間の図形だけが 67=1 で入る）
def r12(title):
    d = ezdxf.new('R12'); d.layers.add('注記'); d.layers.add('表題'); m = d.modelspace(); model(m, {})
    P = d.layouts.get('Layout1'); paper(P, title)
    return d
for side, t in (('old', '改訂 A'), ('new', '改訂 B')): r12(t).saveas(f'{OUT}/p_r12_{side}.dxf')
cases['p_r12'] = {'desc': 'AutoCAD R12 形式のDXF：ペーパー空間の表題欄の文字の書き換え', 'files': 'p_r12', 'ext': 'dxf', 'truth': [pp(294, 29, 320, 35, 2)], 'pageW_mm': 440, 'pageH_mm': 317}
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

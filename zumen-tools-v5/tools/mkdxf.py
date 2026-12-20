# DXF（版5.5）の検証用ダミー。答え（どこが変わったか）の分かっている旧版・新版の DXF の組と truth.json を作る（実図面は使わない）
# 図面は 0〜420 × 0〜297 mm の枠の中に描く。比較の画面では、2つを合わせた範囲に 10mm の余白を付けた紙になる
import sys, os, json, random, math
import ezdxf
from ezdxf.enums import TextEntityAlignment
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
M = 10   # 余白（mm）

def new_doc(ver='R2010'):
    d = ezdxf.new(ver, setup=True)
    d.units = ezdxf.units.MM; d.header['$INSUNITS'] = 4
    for name, col, lt in (('枠', 7, 'CONTINUOUS'), ('線路', 7, 'CONTINUOUS'), ('信号', 1, 'CONTINUOUS'), ('注記', 7, 'CONTINUOUS'), ('破線', 5, 'DASHED'), ('塗り', 8, 'CONTINUOUS'), ('寸法', 3, 'CONTINUOUS'), ('予備', 6, 'CONTINUOUS')):
        d.layers.add(name, color=col, linetype=lt)
    sig = d.blocks.new('SIG')
    sig.add_circle((0, 6), 2.2); sig.add_line((0, 0), (0, 4)); sig.add_lwpolyline([(-1.5, -6), (1.5, -6), (1.5, -4), (-1.5, -4)], close=True)
    sig.add_attdef('NO', (2.5, 8), dxfattribs={'height': 2.0})
    sw = d.blocks.new('SW'); sw.add_line((0, 0), (8, 0)); sw.add_line((0, 0), (7, 3))
    return d

def base(d, mod=None, seed=1, order_seed=None):
    """mod：変える所の名前。図形を描く順番は order_seed で入れ替える（同じ図でも作り方が違う場合）"""
    mod = mod or {}
    r = random.Random(seed); msp = d.modelspace(); jobs = []
    J = lambda f: jobs.append(f)
    J(lambda: msp.add_lwpolyline([(0, 0), (420, 0), (420, 297), (0, 297)], close=True, dxfattribs={'layer': '枠', 'lineweight': 50}))
    J(lambda: msp.add_lwpolyline([(300, 5), (415, 5), (415, 40), (300, 40)], close=True, dxfattribs={'layer': '枠'}))
    J(lambda: msp.add_text('表題欄（ダミー）', dxfattribs={'layer': '注記', 'height': 3.5}).set_placement((305, 30)))
    for y in (100, 150, 200):
        J(lambda y=y: msp.add_line((20, y), (400, y), dxfattribs={'layer': '線路', 'lineweight': 35}))
    x = 30; n = 0
    while x < 390:
        n += 1; y = (100, 150, 200)[n % 3]; km = r.randint(100, 999)
        if not (mod.get('sym_del') == n):
            dx = 0.5 if mod.get('move') == n else 0
            def ins(x=x, y=y, n=n, dx=dx):
                b = msp.add_blockref('SIG', (x + dx, y), dxfattribs={'layer': '信号'})
                b.add_auto_attribs({'NO': (f'S{n:02d}' if not (mod.get('attrib') == n) else f'S{n:02d}A')})
            J(ins)
        J(lambda x=x, y=y, n=n, km=km: msp.add_text(f'{n}k{km}', dxfattribs={'layer': '注記', 'height': 2.5}).set_placement((x - 4, y + 11)))
        x += 28
    # 個別の図形
    J(lambda: msp.add_text('地上子 8k437' if mod.get('text') else '地上子 8k427', dxfattribs={'layer': '注記', 'height': 2.5}).set_placement((150, 60)))
    J(lambda: msp.add_mtext('注意：\\P工事区間は 3k200〜3k450' + ('（変更）' if mod.get('mtext') else ''), dxfattribs={'layer': '注記', 'char_height': 2.5}).set_location((30, 270)))
    J(lambda: msp.add_line((200, 250), (260, 250), dxfattribs={'layer': '線路', 'color': 1 if mod.get('color') else 256}))
    J(lambda: msp.add_line((200, 235), (260, 235), dxfattribs={'layer': '破線' if mod.get('ltype') else '線路'}))
    J(lambda: msp.add_line((200, 220), (260, 220), dxfattribs={'layer': '線路', 'lineweight': 70 if mod.get('lw') else 25}))
    J(lambda: msp.add_circle((120, 240), 3, dxfattribs={'layer': '予備'}))   # 「予備」レイヤ（色の変更・非表示の確認用）
    J(lambda: msp.add_blockref('SW', (60, 60), dxfattribs={'layer': '線路'}))
    J(lambda: msp.add_blockref('SW', (90, 60), dxfattribs={'layer': '線路'}))
    J(lambda: msp.add_arc((350, 250), 11 if mod.get('arc') else 10, 0, 90, dxfattribs={'layer': '線路'}))
    J(lambda: msp.add_ellipse((300, 250), major_axis=(12, 0), ratio=0.5, dxfattribs={'layer': '線路'}))
    J(lambda: msp.add_spline([(320, 60), (330, 75 if mod.get('spline') else 70), (345, 62), (360, 72)], dxfattribs={'layer': '線路'}))
    J(lambda: msp.add_lwpolyline([(200, 60, 0, 0, 0), (230, 60, 0, 0, 0.6 if mod.get('bulge') else 0.3), (250, 75, 0, 0, 0)], format='xyseb', dxfattribs={'layer': '線路'}))
    def hatches():
        h = msp.add_hatch(color=256, dxfattribs={'layer': '塗り'}); h.set_pattern_fill('ANSI31', scale=0.6 if mod.get('pitch') else 1.0)
        h.paths.add_polyline_path([(30, 20), (80, 20), (80, 45), (30, 45)], is_closed=True)
        if mod.get('hatch_add'):
            s = msp.add_hatch(color=256, dxfattribs={'layer': '塗り'}); s.set_solid_fill(color=8)
            s.paths.add_polyline_path([(100, 20), (130, 20), (130, 40), (100, 40)], is_closed=True)
        msp.add_lwpolyline([(100, 20), (130, 20), (130, 40), (100, 40)], close=True, dxfattribs={'layer': '線路'})
    J(hatches)
    def dim():
        L = 55 if mod.get('dim') else 50
        msp.add_line((160, 20), (160 + L, 20), dxfattribs={'layer': '線路'})
        dm = msp.add_linear_dim(base=(160, 30), p1=(160, 20), p2=(160 + L, 20), dxfattribs={'layer': '寸法'}, override={'dimtxt': 2.5, 'dimasz': 2.0})
        dm.render()
    J(dim)
    if mod.get('line_add'): J(lambda: msp.add_line((200, 175), (260, 175), dxfattribs={'layer': '線路'}))
    if mod.get('extra'): J(mod['extra'](msp))
    if order_seed is not None:
        head, rest = jobs[:1], jobs[1:]; random.Random(order_seed).shuffle(rest); jobs = head + rest
    for f in jobs: f()
    return d

def save(d, name, side):
    if d.dxfversion < 'AC1021': d.encoding = 'cp932'
    d.saveas(f'{OUT}/{name}_{side}.dxf')

def box(x0, y0, x1, y1, kind='', fx0=0, fy1=297, div=1):
    """図面の座標（mm、左下原点）の四角 → 比較の画面の紙の mm（左上原点）"""
    return {'page': 1, 'x': round((x0 - fx0) / div + M, 2), 'y': round((fy1 - y1) / div + M, 2), 'w': round((x1 - x0) / div, 2), 'h': round((y1 - y0) / div, 2), 'kind': kind}

cases = {}
def case(name, desc, mod_new, truth, mod_old=None, ver_old='R2010', ver_new='R2010', order_seed=None):
    save(base(new_doc(ver_old), mod_old), name, 'old')
    save(base(new_doc(ver_new), mod_new, order_seed=order_seed), name, 'new')
    cases[name] = {'desc': desc, 'files': name, 'ext': 'dxf', 'truth': truth, 'pageW_mm': 420 + 2 * M, 'pageH_mm': 297 + 2 * M}

def sigx(n): return 30 + 28 * (n - 1)
def sigy(n): return (100, 150, 200)[n % 3]
case('d_same', '変更なし（図形を描く順番だけ違う）', {}, [], order_seed=5)
case('d_version', '変更なし（旧版はAutoCAD 2000形式・Shift_JIS、新版は2010形式・UTF-8で保存）', {}, [], ver_old='R2000')
case('d_line_add', '線を1本追加（60mm）', {'line_add': 1}, [box(200, 174, 260, 176, '追加')])
case('d_sym_del', '信号機のブロックを1つ削除', {'sym_del': 5}, [box(sigx(5) - 3, sigy(5) - 7, sigx(5) + 8, sigy(5) + 10, '削除')])
case('d_move', '信号機のブロックを0.5mm右へ移動', {'move': 8}, [box(sigx(8) - 3, sigy(8) - 7, sigx(8) + 9, sigy(8) + 10, '移動')])
case('d_text', '文字の1文字書き換え（地上子 8k427→8k437）', {'text': 1}, [box(150, 59, 180, 63.5, '変更')])
case('d_mtext', '複数行の文字（MTEXT）の書き足し', {'mtext': 1}, [box(28, 255, 120, 272, '変更')])
case('d_attrib', 'ブロックの属性（信号機の番号）の書き換え S07→S07A', {'attrib': 7}, [box(sigx(7) + 1, sigy(7) + 6, sigx(7) + 14, sigy(7) + 11, '変更')])
case('d_color', '線の色だけ変更（レイヤの色→赤）', {'color': 1}, [box(200, 249, 260, 251, '色')])
case('d_ltype', '実線を破線のレイヤに移す（線種の変更）', {'ltype': 1}, [box(200, 234, 260, 236, '線種')])
case('d_lw', '線の太さだけ変更（0.25→0.70mm）', {'lw': 1}, [box(200, 219, 260, 221, '太さ')])
case('d_arc', '円弧の半径を10→11mm', {'arc': 1}, [box(349, 249, 362, 262, '変更')])
case('d_spline', 'スプライン曲線の制御点を1つ動かす', {'spline': 1}, [box(320, 59, 361, 76, '変更')])
case('d_bulge', 'ポリラインの円弧の部分のふくらみを変更', {'bulge': 1}, [box(228, 59, 251, 76, '変更')])
case('d_hatch_add', '枠の中を塗りつぶした（塗りのハッチを追加）', {'hatch_add': 1}, [box(100, 20, 130, 40, '塗り')])
case('d_pitch', 'ハッチングの間隔を変更（ANSI31 の尺度 1→0.6）', {'pitch': 1}, [box(30, 20, 80, 45, '変更')])
case('d_dim', '線の長さと寸法を変更（50→55mm）', {'dim': 1}, [box(158, 18, 217, 36, '変更')])
# ブロックの定義そのものを変える（同じブロックを使う2か所が両方変わる）
def blockedit(name):
    for side, edit in (('old', False), ('new', True)):
        d = new_doc()
        if edit: d.blocks.get('SW').add_circle((8, 0), 1.0)
        save(base(d, {}), name, side)
    cases[name] = {'desc': 'ブロックの定義を変更（転てつ器の記号に丸を追加、使っている2か所が変わる）', 'files': name, 'ext': 'dxf',
                   'truth': [box(58, 58, 70, 62, '変更'), box(88, 58, 100, 62, '変更')], 'pageW_mm': 440, 'pageH_mm': 317}
blockedit('d_block')
# レイヤの色を変える／レイヤを非表示にする（「予備」レイヤの円が1つ）
def layercase(name, desc, how, kind):
    for side in ('old', 'new'):
        d = new_doc()
        if side == 'new': how(d.layers.get('予備'))
        save(base(d, {}), name, side)
    cases[name] = {'desc': desc, 'files': name, 'ext': 'dxf', 'truth': [box(116, 236, 124, 244, kind)], 'pageW_mm': 440, 'pageH_mm': 317}
layercase('d_layer_color', 'レイヤの色を変更（予備レイヤ：紫→緑）', lambda L: setattr(L.dxf, 'color', 3), '色')
layercase('d_layer_off', 'レイヤを非表示にした（予備レイヤの円が見えなくなる）', lambda L: L.off(), '削除')
# 鏡に映した円弧（押し出し方向が -Z）があっても誤検出しないか＋線の追加
def mirror(msp):
    def f():
        a = msp.add_arc((-380, 270), 8, 0, 120, dxfattribs={'layer': '線路'}); a.dxf.extrusion = (0, 0, -1)
    return f
for side in ('old', 'new'):
    d = new_doc(); save(base(d, {'extra': mirror, 'line_add': side == 'new'}), 'd_mirror', side)
cases['d_mirror'] = {'desc': '鏡に映した円弧（押し出し方向が -Z）がある図面で線を1本追加', 'files': 'd_mirror', 'ext': 'dxf', 'truth': [box(200, 174, 260, 176, '追加')], 'pageW_mm': 440, 'pageH_mm': 317}
# 枠の外（左下）に図形を足して図面の範囲が広がる：ほかの図形の位置がずれないか
def outside(msp):
    def f(): msp.add_lwpolyline([(-60, -40), (-20, -40), (-20, -20), (-60, -20)], close=True, dxfattribs={'layer': '線路'})
    return f
save(base(new_doc(), {}), 'd_extend', 'old'); save(base(new_doc(), {'extra': outside}), 'd_extend', 'new')
cases['d_extend'] = {'desc': '枠の外（左下）に四角を追加して、図面の範囲が広がった', 'files': 'd_extend', 'ext': 'dxf',
                     'truth': [box(-60, -40, -20, -20, '追加', fx0=-60, fy1=297)], 'pageW_mm': 480 + 2 * M, 'pageH_mm': 337 + 2 * M}
# メートル単位の大きな図面（2km × 1km）：縮めて比べる（1/2000）
def meters(name):
    for side in ('old', 'new'):
        d = ezdxf.new('R2010', setup=True); d.header['$INSUNITS'] = 6; msp = d.modelspace()
        msp.add_lwpolyline([(0, 0), (2000, 0), (2000, 1000), (0, 1000)], close=True)
        r = random.Random(3)
        for k in range(1, 10):
            y = 100 * k; msp.add_line((50, y), (1950, y))
            for j in range(6): x = r.uniform(100, 1900); msp.add_circle((x, y + 10), 6); msp.add_text(f'{k}-{j}号', dxfattribs={'height': 8}).set_placement((x - 10, y + 20))
        if side == 'new': msp.add_line((1000, 550), (1200, 550))
        d.saveas(f'{OUT}/{name}_{side}.dxf', encoding='utf-8')
    cases[name] = {'desc': 'メートル単位の大きな図面（2km×1km、1/2000に縮めて比べる）で線を1本追加（200m）', 'files': name, 'ext': 'dxf',
                   'truth': [box(1000 * 1000, 549 * 1000, 1200 * 1000, 551 * 1000, '追加', fy1=1000 * 1000, div=2000)], 'pageW_mm': 1020, 'pageH_mm': 520}
meters('d_meters')
json.dump(cases, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(cases), 'cases')

# DXF どうしの「原点ずれ」の検証用ダミー（版5.8）：新版の図形をすべて (+300, +200) mm ずらし、線を1本追加した組（実図面は使わない）
# DXF どうしは自動の位置合わせをしないので、手動の位置合わせ（図枠の3つの角）で合わせてから比べる
import sys, os, json
import ezdxf
SRC, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
DX, DY, M = 300, 200, 10
old = ezdxf.readfile(os.path.join(SRC, 'd_line_add_old.dxf')); old.saveas(os.path.join(OUT, 'o_shift_old.dxf'))
new = ezdxf.readfile(os.path.join(SRC, 'd_line_add_new.dxf'))
for e in new.modelspace(): e.translate(DX, DY, 0)
new.saveas(os.path.join(OUT, 'o_shift_new.dxf'))
# 2つを合わせた範囲（0〜720 × 0〜497 mm）を、余白 10mm・等倍で描く。紙の mm は左上が原点
W, H = 420 + DX, 297 + DY
pg = lambda x, y: [x + M, H - y + M]
t = json.load(open(os.path.join(SRC, 'truth.json'), encoding='utf-8'))['d_line_add']['truth'][0]
truth = [{**t, 'y': t['y'] + DY}]   # 旧版の位置（旧版の座標で答える）
manual = [{'o': pg(x, y), 'n': pg(x + DX, y + DY)} for (x, y) in ((0, 0), (420, 0), (420, 297))]
cases = {'o_shift': {'desc': 'DXFどうし・新版の原点が (+300, +200)mm ずれた組で線を1本追加：手動の位置合わせ（図枠の3つの角）で比べる', 'files': 'o_shift', 'ext': 'dxf',
                     'truth': truth, 'manual': manual, 'pageW_mm': W + 2 * M, 'pageH_mm': H + 2 * M, 'newW_mm': W + 2 * M, 'newH_mm': H + 2 * M}}
json.dump(cases, open(os.path.join(OUT, 'truth.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(cases)

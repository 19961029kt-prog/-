# DWG 試作版（版5.8）の検証用ダミー：bench_dxf の旧版・新版（自作のダミーDXF）を DWG に直して bench_dwg を作る（実図面は使わない）
# DWG を書くのは acadrust（Rust、MPL-2.0）を使った tools/dxf2dwg-rs。読むのはツールの中の LibreDWG（別の実装）なので、書き手と読み手は別
#   cargo build --release --manifest-path tools/dxf2dwg-rs/Cargo.toml
#   python3 tools/mkdwg.py bench_dxf bench_dwg
import sys, os, json, subprocess
SRC, OUT = sys.argv[1], sys.argv[2]; os.makedirs(OUT, exist_ok=True)
EXE = os.environ.get('DXF2DWG', os.path.join(os.path.dirname(__file__), 'dxf2dwg-rs', 'target', 'release', 'dxf2dwg'))
VERS = ['AC1032', 'AC1018', 'AC1024', 'AC1027']   # 2018・2004・2010・2013 形式を順に使う
T = json.load(open(os.path.join(SRC, 'truth.json'), encoding='utf-8')); O = {}
for i, (name, c) in enumerate(T.items()):
    if c.get('ext') != 'dxf': continue
    v = VERS[i % len(VERS)]; f = c.get('files', name); ok = True
    for side in ('old', 'new'):
        r = subprocess.run([EXE, os.path.join(SRC, f'{f}_{side}.dxf'), os.path.join(OUT, f'w_{f}_{side}.dwg'), v], capture_output=True, text=True)
        if r.returncode: print('失敗', name, side, r.stderr[-200:]); ok = False
    if ok: O['w_' + name] = {**c, 'files': 'w_' + f, 'ext': 'dwg', 'desc': f"{c['desc']}（DWG {v}）", 'dwgver': v}
json.dump(O, open(os.path.join(OUT, 'truth.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(O), 'cases')

# 版5.24 の確かめ：tools/mkslidepdf.py の組を、配布HTMLの中のプログラム（採点の道具 harness.cjs）で比べて採点する。
# 使い方：python3 test/t-slidepdf.py HTML harness.cjs フォルダ…
import sys, json, subprocess, csv, os, tempfile
html, harness, dirs = sys.argv[1], sys.argv[2], sys.argv[3:]
tmp = tempfile.mkdtemp(); pairs = [dict(name=os.path.basename(d), mode='pdfslides', a=f'{d}/sl_old.pdf', b=f'{d}/sl_new.pdf') for d in dirs]
json.dump(pairs, open(f'{tmp}/pairs.json', 'w'), ensure_ascii=False)
subprocess.run(['node', harness, html, f'{tmp}/pairs.json', f'{tmp}/out'], cwd=os.path.dirname(harness), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
tot = [0, 0, 0]
for d in dirs:
    T = json.load(open(f'{d}/truth.json')); rows = list(csv.DictReader(open(f'{tmp}/out/{os.path.basename(d)}.csv', encoding='utf-8-sig')))
    nz = lambda s: (s or '').replace(' ', '').replace('\u3000', '')
    used = set(); miss = []
    for e in T['items']:
        opt = e['label'].endswith('?'); lab = e['label'].rstrip('?')
        k = next((i for i, r in enumerate(rows) if i not in used and r['種類'].startswith(lab) and (e['old'] in ('*', '') or nz(e['old']) in nz(r['旧版'])) and (e['neu'] in ('*', '') or nz(e['neu']) in nz(r['新版']))), None)
        if k is None:
            if not opt: miss.append(e)
        else: used.add(k)
    hit_where = {rows[i]['場所'].split('→')[-1].strip().replace('新 ', '') for i in used}
    extra = [r for i, r in enumerate(rows) if i not in used and not (r['種類'] == '見た目の違い' and r['場所'] in hit_where)]
    need = [e for e in T['items'] if not e['label'].endswith('?')]
    tot[0] += len(need); tot[1] += len(need) - len(miss); tot[2] += len(extra)
    print(f"{os.path.basename(d):7} {T['kind']:8} 行{len(rows):3} 正解{len(need)} 見つけた{len(need) - len(miss)} 余計{len(extra)}")
    for e in miss: print('    見落とし：', e)
    for r in extra[:4]: print('    余計：', r['種類'], r['場所'], r['旧版'][:20], '→', r['新版'][:20])
print('合計 正解', tot[0], '見つけた', tot[1], '余計', tot[2])

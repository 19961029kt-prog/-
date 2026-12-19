# 雲マーク付き注釈PDF（版5.3）の検証：番号の対応、雲と番号札が差分を覆わないこと、元のPDFとの違いが注釈だけであること、
# PDFium（Chrome・Edge の PDF 表示の部品）・poppler・pdf.js で開けて注釈が描けることを、ダミー図面で確かめる
import sys, os, json, csv, hashlib, subprocess, glob
import pypdf, pypdfium2 as pdfium
from PIL import ImageChops
OUT, BENCH = sys.argv[1], sys.argv[2:]
MM = 72 / 25.4
def sha(p): return hashlib.sha256(open(p, 'rb').read()).hexdigest()
def find_src(files):
    for b in BENCH:
        p = os.path.join(b, f'{files}_new.pdf')
        if os.path.exists(p): return p
rows = []
for jf in sorted(glob.glob(os.path.join(OUT, '*_cloud.json'))):
    name = os.path.basename(jf)[:-11]
    J = json.load(open(jf, encoding='utf-8')); src = find_src(J['files']); cp = os.path.join(OUT, name + '_cloud.pdf')
    R = {'case': name, 'clouds': J['n'], 'export_ms': J.get('ms')}
    # 1) 元のPDFとの違いは注釈だけか（ページ数・用紙・ページの中身が同じ）
    A, B = pypdf.PdfReader(src), pypdf.PdfReader(cp)
    same = len(A.pages) == len(B.pages)
    added = 0
    for pa, pb in zip(A.pages, B.pages):
        ca = pa.get_contents().get_data() if pa.get_contents() else b''; cb = pb.get_contents().get_data() if pb.get_contents() else b''
        same &= ca == cb and [float(v) for v in pa.mediabox] == [float(v) for v in pb.mediabox] and pa.get('/Rotate', 0) == pb.get('/Rotate', 0)
        na = len(pa.get('/Annots') or []); nb = len(pb.get('/Annots') or []); added += nb - na
    R['page_content_same'] = same; R['annots_added'] = added
    # 2) 番号の対応：雲の注釈「No.k（種別）内容」が、変更箇所一覧CSVの k 行目と同じか
    csvp = os.path.join(OUT, name + '.csv'); lst = list(csv.reader(open(csvp, encoding='utf-8-sig')))
    head = [h.replace('（旧→新）', '') for h in lst[0]]; ix = {h: i for i, h in enumerate(head)}
    body = [r for r in lst[1:] if len(r) > 4 and r[ix['種別']] not in ('変更なし', 'ページ追加', 'ページ削除', 'エラー')]
    clouds = {}
    for pi, pb in enumerate(B.pages):
        for a in (pb.get('/Annots') or []):
            a = a.get_object()
            if a.get('/Subtype') == '/Square' and str(a.get('/Subj', '')).startswith('変更箇所 '):
                clouds.setdefault(pi + 1, []).append(a)
    matched = 0; total = 0
    by_page = {}
    for r in body: by_page.setdefault(r[ix['ページ']], []).append(r)
    info_by = {}
    for q in J['info']: info_by.setdefault(q['pn'], []).append(q)
    for pn, infos in info_by.items():
        cl = sorted(clouds.get(pn, []), key=lambda a: int(str(a['/Subj']).split()[1]))
        # この新版ページに対応する CSV の行（ページ欄は「2」または「旧2→新3」）
        cand = [k for k in by_page if k == str(pn) or k.endswith(f'新{pn}')]
        rws = by_page.get(cand[0], []) if cand else []
        for a in cl:
            total += 1; k = int(str(a['/Subj']).split()[1]); txt = str(a['/Contents'])
            if k - 1 < len(rws):
                r = rws[k - 1]; want = f"No.{k}（{r[ix['種別']]}）" + (f"：{r[ix['内容（文字・注記の変更）']]}" if r[ix['内容（文字・注記の変更）']] else '')
                if txt.startswith(want): matched += 1
    R['numbers_match'] = f'{matched}/{total}'
    # 3) 雲の内側に変更箇所の枠が収まるか・番号札が変更箇所の枠に重ならないか（PDF 座標）
    inside = sum(1 for q in J['info'] if q['inner'][0] <= q['box'][0] and q['inner'][1] <= q['box'][1] and q['inner'][2] >= q['box'][2] and q['inner'][3] >= q['box'][3])
    hit = lambda a, b: a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]
    tag_over = sum(1 for q in J['info'] for o in J['info'] if o['pn'] == q['pn'] and hit(q['tag'], o['box']))
    R['box_inside_cloud'] = f"{inside}/{len(J['info'])}"; R['tag_over_box'] = tag_over
    # 4) 描いてみて、雲と札が変更箇所の枠の中の画素を1つも変えていないか（PDFium で元のPDFと描き比べる）
    s = 2.0; changed_in = 0; changed_out = 0
    Da, Db = pdfium.PdfDocument(src), pdfium.PdfDocument(cp)
    for pn in info_by:
        ia = Da[pn - 1].render(scale=s, may_draw_forms=True).to_pil().convert('L'); ib = Db[pn - 1].render(scale=s, may_draw_forms=True).to_pil().convert('L')
        H = Db[pn - 1].get_height(); diff = ImageChops.difference(ia, ib).point(lambda v: 255 if v > 40 else 0)
        bb = diff.getbbox(); px = diff.load(); W2, H2 = diff.size
        boxes = [[int(q['box'][0] * s) + 1, int((H - q['box'][3]) * s) + 1, int(q['box'][2] * s) - 1, int((H - q['box'][1]) * s) - 1] for q in info_by[pn]]
        if bb:
            for y in range(bb[1], bb[3]):
                for x in range(bb[0], bb[2]):
                    if px[x, y]:
                        if any(b[0] <= x <= b[2] and b[1] <= y <= b[3] for b in boxes): changed_in += 1
                        else: changed_out += 1
    R['px_changed_inside_boxes'] = changed_in; R['px_changed_outside(clouds)'] = changed_out
    # 5) 開けるか：poppler（pdftoppm）・pdf.js（注釈の描画命令まで）
    pr = subprocess.run(['pdftoppm', '-r', '20', '-f', '1', '-l', '1', '-png', cp, '/tmp/_vc'], capture_output=True, text=True)
    R['poppler_open'] = pr.returncode == 0
    js = subprocess.run(['node', os.path.join(os.path.dirname(__file__), 'pdfjs_annots.cjs'), cp], capture_output=True, text=True)
    R['pdfjs'] = js.stdout.strip() or js.stderr.strip()[-200:]
    R['src_unchanged'] = J.get('src_sha_before') == J.get('src_sha') == sha(src)
    rows.append(R); print(R)
json.dump(rows, open(os.path.join(OUT, 'cloud_verify.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

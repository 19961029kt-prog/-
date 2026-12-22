# 文章のPDF（版5.15）の検証用ダミー その3：疑似実文書テストと同じ条件の架空の文書（内容はすべて架空。実データは使わない）
#   python3 tools/mkdocpdf3.py bench_pdftext3
# 条件：A4・8ページ前後、2段組み、罫線の無い表、図と表が混ざる、段落の区切りのわな。
#       仕込んだ変更は30件（追加8・削除8・書き換え14。書き換えのうち12件は、旧と新で同じ文字が60〜80%になるように作る）。
#       変更の印は（G01）〜（G30）。印の無い段落・セルは、旧版と新版で中身が同じ。
# わな：追加・削除で後ろの段落の位置がずれ、ページや段の切れ目が版ごとに変わる／変更の無い小さな表が段組みのページにある／
#       図の下の短いラベルの並び／行末がちょうど「。」で右端に届く段落／ページをまたぐ段落／ぶら下げの箇条書き
import os, sys, json, random, subprocess
from docx import Document
from docx.shared import Mm, Pt
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.enum.section import WD_SECTION
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
# 別の組（試し直し用）：VAR で文の選び方、FS で文字の大きさ（pt）、GAP で狭い段の間（mm）を変える。何も付けなければ基本の組
OFF = int(os.environ.get('VAR', '0')) * 10007; FS = float(os.environ.get('FS', '10.5')); GAP = float(os.environ.get('GAP', '5'))
WORDS = ['点検用の送信器', '監視盤', '指令所の端末', '保守担当者', '記録装置', '受信器', '表示灯', '制御盤', '予備系の電源', '試験用の治具',
         '計測器', '配線盤', '中継器', '警報器', '点検表', '作業責任者', '連絡用の電話', '巡回担当', '整備記録', '仮設の標識']
VERBS = ['からの信号を受けて', 'の状態を確かめてから', 'の表示を見ながら', 'と照らし合わせて', 'の指示に従って', 'の記録を残したうえで']
ENDS = ['に知らせる。', 'を切り替える。', 'へ連絡する。', 'を点検する。', 'を記録する。', 'の向きを直す。']
def filler(n, seed):
    r = random.Random(seed + OFF); s = ''
    while len(s) < n: s += f'{r.choice(WORDS)}は、{r.choice(WORDS)}{r.choice(VERBS)}{r.choice(WORDS)}{r.choice(ENDS)}'
    return s
def sent(seed):   # 1文
    r = random.Random(seed + OFF); return f'{r.choice(WORDS)}は、{r.choice(WORDS)}{r.choice(VERBS)}{r.choice(WORDS)}{r.choice(ENDS)}'

EDITS = {}
TEXTS = {}   # 印 → [旧の文, 新の文]（採点で、印の無い項目が変更の段落のかけらかどうかを見るため）
def mk(i): return f'（G{i:02d}）'
# 書き換え：前＋入れ替える部分＋後ろ。入れ替える部分の長さで、同じ文字の割合を決める
ALT = ['巡視の結果', '月例の報告', '異常時の手配', '部品の交換', '夜間の立会い', '工程の調整', '仮復旧の判断', '臨時の点検', '設定値の確認', '動作の試験']
def alt(n, seed):   # 書き換えで入れる、別の言い回し（元の文と同じ文字が少ない）
    r = random.Random(seed + OFF); s = ''
    while len(s) < n: s += f'{r.choice(ALT)}で{r.choice(ALT)}'
    return s[:n]
def lcs_ratio(x, y):   # 旧と新で同じ文字の割合のめやす（同じ文字の数 ÷ 長い方の文字数）
    m = [0] * (len(y) + 1)
    for cx in x:
        prev = 0
        for j, cy in enumerate(y):
            cur = m[j + 1]; m[j + 1] = prev + 1 if cx == cy else max(m[j + 1], m[j]); prev = cur
    return m[-1] / max(len(x), len(y))
# 書き換え：前＋入れ替える部分＋後ろ。旧と新で同じ文字の割合が target に近くなるよう、入れ替える部分の長さを選ぶ
def rewrite(i, total, target, seed, kind='書き換え'):
    body = filler(total, seed); best = None
    for cut in range(4, len(body) - 4, 2):
        a = mk(i) + body[: len(body) // 3]
        b_old = body[len(body) // 3: len(body) // 3 + cut]; c = body[len(body) // 3 + cut:]
        b_new = alt(len(b_old), seed + 7)
        o, n = a + b_old + c, a + b_new + c
        q = abs(lcs_ratio(o, n) - target)
        if best is None or q < best[0]: best = (q, o, n)
    _, o, n = best
    EDITS[f'G{i:02d}'] = kind; TEXTS[f'G{i:02d}'] = [o, n]
    return o, n
def small_rewrite(i, total, seed):   # 一語だけの変更（同じ文字の割合が高い）
    o = mk(i) + filler(total, seed); w = o.index('は、') + 2
    EDITS[f'G{i:02d}'] = '書き換え'; TEXTS[f'G{i:02d}'] = [o, o[:w] + 'とくに' + o[w:]]
    return o, o[:w] + 'とくに' + o[w:]
def added(i, n, seed): EDITS[f'G{i:02d}'] = '追加'; TEXTS[f'G{i:02d}'] = ['', mk(i) + filler(n, seed)]; return None, mk(i) + filler(n, seed)
def deleted(i, n, seed): EDITS[f'G{i:02d}'] = '削除'; TEXTS[f'G{i:02d}'] = [mk(i) + filler(n, seed), '']; return mk(i) + filler(n, seed), None
def same(n, seed): t = filler(n, seed); return t, t

def no_borders(tb):
    tblPr = tb._tbl.tblPr; b = OxmlElement('w:tblBorders')
    for e in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        x = OxmlElement(f'w:{e}'); x.set(qn('w:val'), 'nil'); b.append(x)
    tblPr.append(b)
def fix_widths(tb, W, margin_mm=0.8):
    tblPr = tb._tbl.tblPr
    lay = OxmlElement('w:tblLayout'); lay.set(qn('w:type'), 'fixed'); tblPr.append(lay)
    mar = OxmlElement('w:tblCellMar')
    for e in ('left', 'right'):
        x = OxmlElement(f'w:{e}'); x.set(qn('w:w'), str(int(margin_mm * 56.7))); x.set(qn('w:type'), 'dxa'); mar.append(x)
    tblPr.append(mar)
    for gc, w in zip(tb._tbl.tblGrid.findall(qn('w:gridCol')), W): gc.set(qn('w:w'), str(int(w * 56.7)))
    for row in tb.rows:
        for j, c in enumerate(row.cells): c.width = Mm(W[j])
def cols(sec, n=2, space_mm=8):
    c = sec._sectPr.find(qn('w:cols'))
    if c is None: c = OxmlElement('w:cols'); sec._sectPr.append(c)
    c.set(qn('w:num'), str(n)); c.set(qn('w:space'), str(int(space_mm * 56.7)))

def figure(path, labels, seed):
    from PIL import Image, ImageDraw
    r = random.Random(seed); im = Image.new('RGB', (900, 360), 'white'); d = ImageDraw.Draw(im)
    for k in range(len(labels)):
        x = 40 + k * (820 // len(labels)); d.rectangle([x, 120, x + 150, 240], outline='black', width=4)
        if k: d.line([x - (820 // len(labels)) + 150, 180, x, 180], fill='black', width=4)
    d.ellipse([r.randint(300, 600), 20, r.randint(620, 700), 90], outline='black', width=3)
    im.save(path)

# ---------- 文書の中身（旧版と新版を同じ並びで持つ。None はその版に無い） ----------
# 要素：('h', 文) 見出し／('p', 旧, 新) 段落／('li', 旧, 新) ぶら下げの箇条書き／('t', 幅, [[旧,新]…]…) 罫線なしの表（行ごと）
#       ('fig', ラベル) 図／('sec', 段の数, 段の間) 節の切り替え（新しいページ）
def content():
    C = []
    C.append(('h', '架空の設備　保守点検マニュアル（検証用のダミー その3）'))
    C.append(('p',) + same(150, 1))
    C.append(('p',) + rewrite(1, 70, 0.68, 11))                     # 書き換え（帯）
    C.append(('p',) + same(120, 2))
    C.append(('p',) + added(2, 80, 21))                             # 追加
    C.append(('p',) + same(160, 3))
    C.append(('h', '1．点検の対象（架空）'))
    # 罫線なしの表（4列、セルの中で折り返す）。行の追加1・書き換え2
    rows = []
    for k in range(8):
        cells = [f'{k + 1}', f'対象{chr(0x30A2 + 2 * k)}', filler(46 + 9 * (k % 3), 300 + k), f'{k % 3 + 1}か月ごと']
        rows.append([(c, c) for c in cells])
    o, n = rewrite(3, 52, 0.69, 31); rows[2][2] = (o, n)          # 書き換え（帯）
    o, n = small_rewrite(4, 50, 41); rows[5][2] = (o, n)          # 書き換え（帯の外・高い）
    rows.insert(4, [(None, x) for x in ['4の2', '対象（追加）', mk(5) + filler(40, 51), '6か月ごと']]); EDITS['G05'] = '追加'; TEXTS['G05'] = ['', mk(5) + filler(40, 51)]
    C.append(('t', [10, 24, 104, 30], rows))
    C.append(('p',) + same(110, 4))
    # 変更の無い小さな表（2列・3行）
    C.append(('t', [40, 60], [[(a, a), (b, b)] for a, b in [('点検の周期', '3か月ごと'), ('記録の保存', '5年間'), ('担当', '保守担当者（架空）')]]))
    C.append(('p',) + same(130, 5))
    C.append(('fig', ['送信器', '中継器', '受信器', '表示灯']))
    C.append(('p', '図1　架空の設備のつながり（送信器から表示灯まで）', '図1　架空の設備のつながり（送信器から表示灯まで）'))
    C.append(('p',) + deleted(6, 90, 61))                           # 削除
    C.append(('p',) + same(140, 6))
    # ---- 2段組み（3ページ前後） ----
    C.append(('sec', 2, 8))
    C.append(('h', '2．点検の手順（架空）'))
    for k in range(20):
        C.append(('p',) + same(70 + 12 * (k % 5), 700 + k))
        if k == 1: C.append(('p',) + rewrite(7, 80, 0.71, 71))     # 書き換え（帯）
        if k == 3: C.append(('p',) + added(8, 100, 81))            # 追加
        if k == 5:   # 段の中の、変更の無い小さな表
            C.append(('t', [22, 52], [[(a, a), (b, b)] for a, b in [('手順', '内容（架空）'), ('1', '電源を切る'), ('2', '表示を確かめる'), ('3', '記録する')]]))
        if k == 7: C.append(('p',) + deleted(9, 120, 91))          # 削除
        if k == 9: C.append(('p',) + rewrite(10, 90, 0.73, 101))   # 書き換え（帯）
        if k == 11: C.append(('h', '2.1　点検の前に（架空）'))
        if k == 12: C.append(('p',) + rewrite(11, 76, 0.74, 111))  # 書き換え（帯）
        if k == 14:
            C.append(('t', [30, 44], [[(a, a), (b, b)] for a, b in [('区分', '時間'), ('準備', '10分'), ('点検', '30分'), ('片付け', '10分')]]))
        if k == 15: C.append(('p',) + added(12, 90, 121))          # 追加
        if k == 17: C.append(('p',) + deleted(13, 100, 131))       # 削除
        if k == 19: C.append(('p',) + rewrite(14, 300, 0.45, 141)) # 書き換え（大きく違う・帯の外）
    # ---- 1段に戻す：段落の区切りのわな ----
    C.append(('sec', 1, 0))
    C.append(('h', '3．記録のつけ方（架空）'))
    for k in range(12):
        C.append(('p',) + same(80 + 16 * (k % 4), 900 + k))
        if k == 1: C.append(('p',) + rewrite(15, 64, 0.75, 151))   # 書き換え（帯）
        if k == 2: C.append(('p',) + added(16, 70, 161))           # 追加
        if k == 4:
            for q in range(5):
                if q == 2: C.append(('li',) + deleted(17, 60, 171))   # 削除（箇条書き）
                else: C.append(('li',) + tuple('(' + str(q + 1) + ')　' + x for x in same(70 + 11 * q, 940 + q)))
            C.append(('li', None, '(6)　' + mk(18) + filler(60, 181))); EDITS['G18'] = '追加'; TEXTS['G18'] = ['', mk(18) + filler(60, 181)]   # 追加（箇条書き）
        if k == 6: C.append(('p',) + rewrite(19, 84, 0.77, 191))   # 書き換え（帯）
        if k == 8: C.append(('p',) + deleted(20, 110, 201))        # 削除
        if k == 10: C.append(('p',) + rewrite(21, 72, 0.79, 211))  # 書き換え（帯）
    C.append(('fig', ['電源', '制御盤', '記録装置']))
    C.append(('p', '図2　記録の流れ（架空）', '図2　記録の流れ（架空）'))
    C.append(('h', '4．用語と周期（架空）'))
    # 罫線なしの表（3列）。削除1・書き換え1
    rows = [[(c, c) for c in [f'用語{chr(0x30A2 + 2 * k)}', filler(56 + 7 * (k % 3), 1000 + k), f'{(k % 4) + 1}年']] for k in range(7)]
    o, n = rewrite(22, 60, 0.75, 221); rows[1][1] = (o, n)         # 書き換え（帯）
    rows[4] = [(x, None) for x in [f'用語（削除）', mk(23) + filler(50, 231), '2年']]; EDITS['G23'] = '削除'; TEXTS['G23'] = [mk(23) + filler(50, 231), '']
    C.append(('t', [30, 110, 26], rows))
    C.append(('p',) + same(90, 12))
    # ---- 2段組み（段の間が狭い）：箇条書き ----
    C.append(('sec', 2, GAP))
    C.append(('h', '5．確認事項（架空）'))
    for k in range(20):
        t = sent(1100 + k) + (sent(1150 + k) if k % 3 == 0 else ''); C.append(('li', '・' + t, '・' + t))
        if k == 2: C.append(('li',) + tuple(None if x is None else '・' + x for x in added(24, 50, 241)))
        if k == 6: C.append(('li',) + tuple(None if x is None else '・' + x for x in rewrite(25, 56, 0.72, 251)))
        if k == 9:
            C.append(('t', [26, 40], [[(a, a), (b, b)] for a, b in [('記号', '意味'), ('○', '良い'), ('×', '直す')]]))
        if k == 11: C.append(('li',) + tuple(None if x is None else '・' + x for x in deleted(26, 52, 261)))
        if k == 14: C.append(('li',) + tuple(None if x is None else '・' + x for x in rewrite(27, 60, 0.76, 271)))
        if k == 15: C.append(('li',) + tuple(None if x is None else '・' + x for x in added(28, 46, 281)))
        if k == 17: C.append(('li',) + tuple(None if x is None else '・' + x for x in deleted(29, 50, 291)))
        if k == 19: C.append(('li',) + tuple(None if x is None else '・' + x for x in rewrite(30, 58, 0.80, 301)))
    return C

def build(side, path):
    S = 0 if side == 'old' else 1
    d = Document()
    s = d.sections[0]; s.page_width, s.page_height, s.left_margin, s.right_margin, s.top_margin, s.bottom_margin = Mm(210), Mm(297), Mm(20), Mm(20), Mm(25), Mm(25)
    st = d.styles['Normal']; st.font.size = Pt(FS); st.font.name = 'WenQuanYi Zen Hei'
    figno = 0
    for el in content():
        k = el[0]
        if k == 'h': d.add_paragraph(el[1])
        elif k == 'p':
            t = el[1 + S]
            if t is not None: d.add_paragraph('\u3000' + t if not t.startswith('図') else t)
        elif k == 'li':
            t = el[1 + S]
            if t is None: continue
            q = d.add_paragraph(t); q.paragraph_format.left_indent = Mm(6); q.paragraph_format.first_line_indent = Mm(-6)
        elif k == 't':
            W, rows = el[1], [[c[S] for c in r] for r in el[2]]
            rows = [r for r in rows if any(x is not None for x in r)]
            tb = d.add_table(rows=len(rows), cols=len(W)); tb.autofit = False; no_borders(tb)
            for i, r in enumerate(rows):
                for j, v in enumerate(r): tb.rows[i].cells[j].text = v or ''
            fix_widths(tb, W)
        elif k == 'fig':
            figno += 1; png = f'{OUT}/fig{figno}.png'; figure(png, el[1], figno)
            d.add_picture(png, width=Mm(120))
            tb = d.add_table(rows=1, cols=len(el[1])); no_borders(tb)   # 図の下のラベルの並び（変更なし）
            for j, v in enumerate(el[1]): tb.rows[0].cells[j].text = v
            fix_widths(tb, [120 / len(el[1])] * len(el[1]))
        elif k == 'sec':
            sec = d.add_section(WD_SECTION.NEW_PAGE)
            if el[1] > 1: cols(sec, el[1], el[2])
            else: cols(sec, 1, 0)
    d.save(path)

for side in ('old', 'new'):
    EDITS.clear(); TEXTS.clear()
    build(side, f'{OUT}/doc_{side}.docx')
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', OUT, f'{OUT}/doc_{side}.docx'], capture_output=True)
kinds = {}
for v in EDITS.values(): kinds[v] = kinds.get(v, 0) + 1
json.dump({'doc': {'desc': '架空の保守点検マニュアル（A4・2段組み・罫線なし表・図・段落の区切りのわな）。追加8・削除8・書き換え14', 'edits': dict(sorted(EDITS.items())), 'kinds': kinds, 'texts': dict(sorted(TEXTS.items()))}}, open(f'{OUT}/truth.json', 'w'), ensure_ascii=False, indent=1)
print('ok', OUT, kinds)

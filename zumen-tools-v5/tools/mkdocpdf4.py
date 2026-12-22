# 文章のPDF（版5.16）の検証用ダミー その4：段の中の小さな表（文字の高さが本文とずれる）。内容はすべて架空（実データは使わない）
#   python3 tools/mkdocpdf4.py 出力フォルダ [種]
# ReportLab で直接PDFを作る（疑似実文書テストの文書と同じ作り方）。種（SEED）を変えると、文・表の置き場所・文字の大きさ・行の間が変わる。
# 型：2段組みの段の中に、本文と行の間が違う小さな表（罫線なし）がある → 表の行が隣の段の行と高さがずれて並ぶ／
#     セルの縦の位置がそろわない表（1列目は真ん中、ほかの列は上）／変更の無い小さな表（おとり）／段をまたぐ段落／図と説明
# 仕込んだ変更は30件（追加8・削除8・書き換え14）。印は（G01）〜（G30）。
import os, sys, json, random
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Table, TableStyle, Spacer, NextPageTemplate, PageBreak, CondPageBreak
from reportlab.lib.styles import ParagraphStyle
OUT = sys.argv[1]; SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 1; os.makedirs(OUT, exist_ok=True)
# LAYOUT=1：表の置き場所の前の段落の数・1列目の縦のそろえ方・段の間も、種で変える（直したあとに試す組を、直すときに見た組と形から変えるため）
LAYOUT = os.environ.get('LAYOUT') == '1'; RL = random.Random(SEED * 977)
pdfmetrics.registerFont(TTFont('IPAG', '/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf'))
R0 = random.Random(SEED)
FS = R0.choice([9.5, 10, 10.5]); LEAD = FS * R0.choice([1.45, 1.5, 1.6]); TFS = FS - R0.choice([0.5, 1, 1.5]); TLEAD = TFS * R0.choice([1.3, 1.35, 1.7])
BODY = ParagraphStyle('b', fontName='IPAG', fontSize=FS, leading=LEAD, firstLineIndent=FS, wordWrap='CJK', spaceAfter=LEAD * 0.4)
HEAD = ParagraphStyle('h', fontName='IPAG', fontSize=FS + 2, leading=(FS + 2) * 1.5, spaceBefore=LEAD * 0.5, spaceAfter=LEAD * 0.3)
CELL = ParagraphStyle('c', fontName='IPAG', fontSize=TFS, leading=TLEAD, wordWrap='CJK')
WORDS = ['点検用の送信器', '監視盤', '指令所の端末', '保守担当者', '記録装置', '受信器', '表示灯', '制御盤', '予備系の電源', '試験用の治具',
         '計測器', '配線盤', '中継器', '警報器', '点検表', '作業責任者', '連絡用の電話', '巡回担当', '整備記録', '仮設の標識']
VERBS = ['からの信号を受けて', 'の状態を確かめてから', 'の表示を見ながら', 'と照らし合わせて', 'の指示に従って', 'の記録を残したうえで']
ENDS = ['に知らせる。', 'を切り替える。', 'へ連絡する。', 'を点検する。', 'を記録する。', 'の向きを直す。']
ALT = ['巡視の結果', '月例の報告', '異常時の手配', '部品の交換', '夜間の立会い', '工程の調整', '仮復旧の判断', '臨時の点検', '設定値の確認', '動作の試験']
ITEMS = ['端子台の増し締め', '外箱の塗装確認', '絶縁抵抗の測定', '電圧の測定', '接点の清掃', 'ヒューズの確認', '表示灯の点灯試験', '配線の目視']
def filler(n, seed):
    r = random.Random(seed * 7919 + SEED); s = ''
    while len(s) < n: s += f'{r.choice(WORDS)}は、{r.choice(WORDS)}{r.choice(VERBS)}{r.choice(WORDS)}{r.choice(ENDS)}'
    return s
def alt(n, seed):
    r = random.Random(seed * 104729 + SEED); s = ''
    while len(s) < n: s += f'{r.choice(ALT)}で{r.choice(ALT)}'
    return s[:n]
def lcs_ratio(x, y):
    m = [0] * (len(y) + 1)
    for cx in x:
        prev = 0
        for j, cy in enumerate(y):
            cur = m[j + 1]; m[j + 1] = prev + 1 if cx == cy else max(m[j + 1], m[j]); prev = cur
    return m[-1] / max(len(x), len(y))
EDITS, TEXTS = {}, {}
mk = lambda i: f'（G{i:02d}）'
def rewrite(i, total, target, seed):
    body = filler(total, seed); best = None
    for cut in range(4, len(body) - 4, 2):
        a = mk(i) + body[: len(body) // 3]; b_old = body[len(body) // 3: len(body) // 3 + cut]; c = body[len(body) // 3 + cut:]
        o, n = a + b_old + c, a + alt(len(b_old), seed) + c
        q = abs(lcs_ratio(o, n) - target)
        if best is None or q < best[0]: best = (q, o, n)
    EDITS[f'G{i:02d}'] = '書き換え'; TEXTS[f'G{i:02d}'] = [best[1], best[2]]; return best[1], best[2]
def cell_rewrite(i, seed):   # 表のセルの短い書き換え（同じ文字が6〜8割）
    o = mk(i) + filler(24, seed)[:24]; n = mk(i) + o[5:12] + alt(9, seed) + o[21:]
    EDITS[f'G{i:02d}'] = '書き換え'; TEXTS[f'G{i:02d}'] = [o, n]; return o, n
def added(i, n, seed): t = mk(i) + filler(n, seed); EDITS[f'G{i:02d}'] = '追加'; TEXTS[f'G{i:02d}'] = ['', t]; return None, t
def deleted(i, n, seed): t = mk(i) + filler(n, seed); EDITS[f'G{i:02d}'] = '削除'; TEXTS[f'G{i:02d}'] = [t, '']; return t, None
def same(n, seed): t = filler(n, seed); return t, t

def small_table(rows, widths, valign_first='TOP'):
    if LAYOUT: valign_first = RL.choice(['TOP', 'MIDDLE', 'BOTTOM'])
    # rows: [[(旧, 新), ...], ...]  None の行は、その版に無い
    return ('t', rows, widths, valign_first)

def nn(n): return max(1, n + RL.choice([-2, -1, 0, 1, 2])) if LAYOUT else n

def content():
    global RL; RL = random.Random(SEED * 977)   # 旧版と新版で同じ並びにする
    r = random.Random(SEED * 31)
    C = []
    C.append(('h', '架空の設備　保守点検マニュアル（検証用のダミー その4）'))
    C.append(('p',) + same(160, 1)); C.append(('p',) + rewrite(1, 80, 0.70, 11)); C.append(('p',) + same(140, 2))
    C.append(('p',) + added(2, 90, 21)); C.append(('p',) + same(120, 3))
    C.append(('cols',))   # ここから2段組み
    C.append(('h', '1．点検の対象（架空）'))
    for k in range(nn(5)): C.append(('p',) + same(90 + 15 * (k % 3), 100 + k))
    # 段の中の小さな表（3列、変更あり：書き換え1・削除1・追加1）。1列目は真ん中寄せ
    rows = [[(x, x) for x in [ITEMS[j], f'{(j % 4) + 1}か月ごと', filler(18, 200 + j)[:18]]] for j in range(5)]
    o, n = cell_rewrite(3, 31); rows[1][2] = (o, n)
    rows[3] = [(x, None) for x in [ITEMS[3] + '（削除）', '年一回', mk(4) + filler(14, 41)[:14]]]; EDITS['G04'] = '削除'; TEXTS['G04'] = [mk(4) + filler(14, 41)[:14], '']
    rows.insert(2, [(None, x) for x in ['端子の清掃（追加）', '半年に一回', mk(5) + filler(14, 51)[:14]]]); EDITS['G05'] = '追加'; TEXTS['G05'] = ['', mk(5) + filler(14, 51)[:14]]
    C.append(small_table(rows, [24, 18, 40], 'MIDDLE'))
    for k in range(nn(4)): C.append(('p',) + same(100 + 11 * k, 120 + k))
    C.append(('p',) + rewrite(6, 90, 0.72, 61)); C.append(('p',) + same(110, 130))
    C.append(('p',) + deleted(7, 80, 71)); C.append(('p',) + same(130, 131))
    # 変更の無い小さな表（おとり、2列）
    C.append(small_table([[(a, a), (b, b)] for a, b in [('部品名', '保管場所'), ('予備の端子', '保守室の棚'), ('絶縁テープ', '倉庫'), ('研磨紙', '工具箱')]], [30, 40]))
    for k in range(nn(4)): C.append(('p',) + same(95 + 13 * k, 140 + k))
    C.append(('p',) + added(8, 80, 81)); C.append(('p',) + same(120, 150))
    C.append(('p',) + rewrite(9, 70, 0.66, 91)); C.append(('p',) + same(260, 151))   # 長い段落（段・ページをまたぐ）
    C.append(('h', '2．点検の手順（架空）'))
    for k in range(nn(3)): C.append(('p',) + same(100 + 9 * k, 160 + k))
    C.append(('p',) + deleted(10, 90, 101))
    # 段の中の表（4列、番号の列は真ん中、変更：書き換え2）
    rows = [[(x, x) for x in [str(j + 1), ITEMS[(j + 2) % 8], f'{j + 2}分', filler(14, 300 + j)[:14]]] for j in range(6)]
    o, n = cell_rewrite(11, 111); rows[2][3] = (o, n); o, n = cell_rewrite(12, 121); rows[4][3] = (o, n)
    C.append(small_table(rows, [8, 26, 12, 36], 'MIDDLE'))
    for k in range(nn(5)): C.append(('p',) + same(90 + 17 * (k % 3), 170 + k))
    C.append(('p',) + rewrite(13, 84, 0.74, 131)); C.append(('p',) + added(14, 70, 141))
    for k in range(nn(3)): C.append(('p',) + same(110 + 7 * k, 180 + k))
    C.append(('p',) + deleted(15, 70, 151)); C.append(('p',) + rewrite(16, 76, 0.68, 161))
    # 変更の無い表（おとり、3列、1列目は真ん中）
    C.append(small_table([[(a, a), (b, b), (c, c)] for a, b, c in [('記号', '意味', '扱い'), ('○', '良い', 'そのまま'), ('△', '様子を見る', '次回に確認'), ('×', '直す', 'すぐに交換')]], [12, 26, 30], 'MIDDLE'))
    for k in range(nn(4)): C.append(('p',) + same(100 + 10 * k, 190 + k))
    C.append(('p',) + added(17, 90, 171)); C.append(('p',) + same(120, 200))
    C.append(('p',) + rewrite(18, 300, 0.45, 181))   # 大きく違う書き換え（帯の外）
    for k in range(nn(3)): C.append(('p',) + same(90 + 20 * k, 210 + k))
    C.append(('one',))   # 1段に戻す
    C.append(('h', '3．記録のつけ方（架空）'))
    for k in range(nn(4)): C.append(('p',) + same(150 + 20 * k, 220 + k))
    C.append(('p',) + rewrite(19, 80, 0.71, 191)); C.append(('p',) + deleted(20, 100, 201)); C.append(('p',) + same(140, 230))
    # 1段の、セルの縦の位置がそろわない表（変更：書き換え1・追加1・削除1）
    rows = [[(x, x) for x in [f'用語{chr(0x30A2 + 2 * j)}', filler(40 + 9 * (j % 3), 400 + j), f'{j % 4 + 1}年']] for j in range(6)]
    o, n = rewrite(21, 46, 0.70, 211); rows[1][1] = (o, n)
    rows[4] = [(x, None) for x in ['用語（削除）', mk(22) + filler(40, 221), '2年']]; EDITS['G22'] = '削除'; TEXTS['G22'] = [mk(22) + filler(40, 221), '']
    rows.insert(3, [(None, x) for x in ['用語（追加）', mk(23) + filler(40, 231), '3年']]); EDITS['G23'] = '追加'; TEXTS['G23'] = ['', mk(23) + filler(40, 231)]
    C.append(small_table(rows, [24, 110, 16], 'MIDDLE'))
    for k in range(nn(3)): C.append(('p',) + same(160 + 10 * k, 240 + k))
    C.append(('cols',))
    C.append(('h', '4．確認事項（架空）'))
    for k in range(nn(6)): C.append(('p',) + same(80 + 9 * k, 250 + k))
    C.append(('p',) + rewrite(24, 64, 0.76, 241)); C.append(('p',) + added(25, 60, 251))
    C.append(small_table([[(x, x) for x in r2] for r2 in [('区分', '時間'), ('準備', '10分'), ('点検', '30分'), ('片付け', '10分')]], [22, 18]))
    for k in range(nn(4)): C.append(('p',) + same(90 + 11 * k, 260 + k))
    C.append(('p',) + deleted(26, 70, 261)); C.append(('p',) + rewrite(27, 72, 0.69, 271))
    for k in range(nn(3)): C.append(('p',) + same(100 + 9 * k, 270 + k))
    C.append(('p',) + added(28, 70, 281)); C.append(('p',) + rewrite(29, 66, 0.78, 291)); C.append(('p',) + deleted(30, 80, 301))
    for k in range(nn(3)): C.append(('p',) + same(90 + 7 * k, 280 + k))
    return C

def build(side, path):
    S = 0 if side == 'old' else 1
    W, H = A4; M = 17 * mm; G = (random.Random(SEED * 13).choice([5, 6, 8, 9]) if LAYOUT else 7) * mm; cw = (W - 2 * M - G) / 2
    def hdr(c, d):
        c.saveState(); c.setFont('IPAG', 8); c.drawString(M, H - 12 * mm, '保守点検マニュアル（架空の設備）'); c.drawCentredString(W / 2, 10 * mm, f'- {d.page} -'); c.restoreState()
    doc = BaseDocTemplate(path, pagesize=A4, leftMargin=M, rightMargin=M, topMargin=20 * mm, bottomMargin=18 * mm, title='架空のダミー', author='anonymous')
    one = Frame(M, 18 * mm, W - 2 * M, H - 38 * mm, id='one', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    l = Frame(M, 18 * mm, cw, H - 38 * mm, id='l', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    r = Frame(M + cw + G, 18 * mm, cw, H - 38 * mm, id='r', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate('one', [one], onPage=hdr), PageTemplate('two', [l, r], onPage=hdr)])
    story = []
    for el in content():
        k = el[0]
        if k == 'h': story.append(Paragraph(el[1], HEAD))
        elif k == 'p':
            t = el[1 + S]
            if t is not None: story.append(Paragraph(t, BODY))
        elif k == 't':
            rows = [[c[S] for c in rr] for rr in el[1]]; rows = [rr for rr in rows if any(x is not None for x in rr)]
            data = [[Paragraph(x or '', CELL) for x in rr] for rr in rows]
            tb = Table(data, colWidths=[w * mm for w in el[2]])
            tb.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('VALIGN', (0, 0), (0, -1), el[3]), ('LEFTPADDING', (0, 0), (-1, -1), 1.5), ('RIGHTPADDING', (0, 0), (-1, -1), 1.5), ('TOPPADDING', (0, 0), (-1, -1), 1), ('BOTTOMPADDING', (0, 0), (-1, -1), 1)]))
            story.append(Spacer(1, LEAD * 0.3)); story.append(tb); story.append(Spacer(1, LEAD * 0.4))
        elif k == 'cols': story.append(NextPageTemplate('two')); story.append(PageBreak())
        elif k == 'one': story.append(NextPageTemplate('one')); story.append(PageBreak())
    doc.build(story)

C = content()   # EDITS・TEXTS を作る
for side in ('old', 'new'): build(side, f'{OUT}/doc_{side}.pdf')
kinds = {}
for v in EDITS.values(): kinds[v] = kinds.get(v, 0) + 1
json.dump({'doc': {'desc': f'架空の保守点検マニュアル（ReportLab、種{SEED}、本文{FS}pt・表{TFS}pt）。段の中の小さな表', 'edits': dict(sorted(EDITS.items())), 'kinds': kinds, 'texts': dict(sorted(TEXTS.items()))}}, open(f'{OUT}/truth.json', 'w'), ensure_ascii=False, indent=1)
print('ok', OUT, kinds, FS, TFS)

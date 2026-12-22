# 文章のPDF・Word（版5.17）の表示の検証用ダミー その5：種別・見出し・一言の正解つき。内容はすべて架空（実データは使わない）
#   python3 tools/mkdocpdf5.py 出力フォルダ [種]
# 1つの中身から、PDF（ReportLab、doc_old.pdf / doc_new.pdf）と Word（doc_old.docx / doc_new.docx）を作る。
# 章・節の見出し、本文、箇条書き（「・」と「(1)」）、表、図（図の中の文字）と図の説明、注記（「注」「※」）がある。
# 仕込んだ変更は30件。印は（G01）〜（G30）。truth.json に、変更ごとの正解を入れる：
#   edits：追加・削除・書き換え（従来の採点用）
#   kind：本文／見出し／箇条書き／表／図・キャプション／注記
#   head：その変更の直前の見出し（章、節）。見出しそのものの変更は、その上の見出し
#   gist：一言の正解の型（数値／語句の置き換え／語句の追加／語句の削除／文の追加／文の削除／追加／削除／大きく書き換え）と、数値なら旧・新の値
# 種（SEED）で、文・数値・見出しの言葉・文字の大きさが変わる。LAYOUT=1 で、要素の並び・段落の数・見出しの番号の付け方も変える（試す組用）。
import os, sys, json, random
OUT = sys.argv[1]; SEED = int(sys.argv[2]) if len(sys.argv) > 2 else 1; os.makedirs(OUT, exist_ok=True)
LAYOUT = os.environ.get('LAYOUT') == '1'
R0 = random.Random(SEED)
WORDS = ['点検用の送信器', '監視盤', '指令所の端末', '保守担当者', '記録装置', '受信器', '表示灯', '制御盤', '予備系の電源', '試験用の治具',
         '計測器', '配線盤', '中継器', '警報器', '点検表', '作業責任者', '連絡用の電話', '巡回担当', '整備記録', '仮設の標識']
VERBS = ['からの信号を受けて', 'の状態を確かめてから', 'の表示を見ながら', 'と照らし合わせて', 'の指示に従って', 'の記録を残したうえで']
ENDS = ['に知らせる。', 'を切り替える。', 'へ連絡する。', 'を点検する。', 'を記録する。', 'の向きを直す。']
CH = ['点検の対象', '点検の手順', '記録と報告', '異常時の扱い', '部品の管理', '教育と訓練']
SEC = ['準備', '外観の確認', '測定', '片付け', '連絡の方法', '書式', '保管', '交換の目安', '立会い', '試験']
def filler(n, seed):
    r = random.Random(seed * 7919 + SEED); s = ''
    while len(s) < n: s += f'{r.choice(WORDS)}は、{r.choice(WORDS)}{r.choice(VERBS)}{r.choice(WORDS)}{r.choice(ENDS)}'
    return s
def sent(seed):
    r = random.Random(seed * 131 + SEED); return f'{r.choice(WORDS)}は、{r.choice(WORDS)}{r.choice(VERBS)}{r.choice(WORDS)}{r.choice(ENDS)}'
mk = lambda i: f'（G{i:02d}）'
T = {}   # 印 → 正解
STY = {}
def put(i, edit, kind, gist, **kw): T[f'G{i:02d}'] = dict(edit=edit, kind=kind, gist=gist, **kw)

# ---- 中身：要素の並び。(種類, 旧の文字, 新の文字, 付け足し)。None はその版に無い ----
def content():
    r = random.Random(SEED * 31); RL = random.Random(SEED * 977)
    def npar(n): return max(1, n + RL.choice([-1, 0, 1])) if LAYOUT else n
    chs = r.sample(CH, 4); secs = r.sample(SEC, 8)
    nums = (lambda k: f'第{k}章') if (not LAYOUT or SEED % 2) else (lambda k: f'{k}．')
    V = random.Random(SEED * 4243)
    sty = dict(sec=V.choice(['n.n', 'n-n', '第n節']) if LAYOUT else 'n.n', bul=V.choice(['・', '●', '○', '－']) if LAYOUT else '・',
               num=V.choice(['(n)', '①', 'n)', 'ア．']) if LAYOUT else '(n)', note=V.choice(['注　', '（注）', '備考　', '注1　']) if LAYOUT else '注　',
               cap=V.choice(['図n　', '図n．', '図-n　', '写真n　']) if LAYOUT else '図n　')
    STY.update(sty)
    S_ = lambda a, b: {'n.n': f'{a}.{b}　', 'n-n': f'{a}-{b}　', '第n節': f'第{b}節　'}[sty['sec']]
    B_ = sty['bul']
    N_ = lambda k: {'(n)': f'({k}) ', '①': '①②③④⑤'[k - 1], 'n)': f'{k}) ', 'ア．': 'アイウエオ'[k - 1] + '．'}[sty['num']]
    NT = sty['note']
    F_ = lambda k: sty['cap'].replace('n', str(k))
    C = []; e = [0]; s = [1000]
    def same(n=None):
        s[0] += 1; t = filler(n or r.choice([70, 90, 120]), s[0]); return (t, t)
    def P(*x): C.append(('p',) + x)
    def body_n(k):
        for _ in range(npar(k)): P(*same())
    C.append(('title', '架空の設備　点検要領（検証用のダミー その5）'))
    P(*same(110))
    # ---- 第1章 ----
    h1 = f'{nums(1)}　{chs[0]}'; C.append(('h1', h1, h1))
    body_n(1)
    # G01 本文：数値の変更
    a, b = r.choice([(3, 6), (5, 4), (12, 10), (2, 3)])
    t0 = filler(40, 11); o = t0 + f'送信器の点検は{a}か月ごとに行う。' + mk(1) + filler(30, 12); n = t0 + f'送信器の点検は{b}か月ごとに行う。' + mk(1) + filler(30, 12)
    P(o, n); put(1, '書き換え', '本文', '数値', old=str(a), new=str(b))
    h2 = S_(1, 1) + f'{secs[0]}'; C.append(('h2', h2, h2))
    body_n(1)
    # G02 本文：語句の置き換え
    t0 = filler(36, 21); P(t0 + '作業の前に監視盤の表示を確かめる。' + mk(2) + filler(30, 22), t0 + '作業の前に指令所の端末の表示を確かめる。' + mk(2) + filler(30, 22)); put(2, '書き換え', '本文', '語句の置き換え')
    # G03 箇条書き（・）：項目の追加
    C.append(('li', B_ + '端子台の増し締めをする。', B_ + '端子台の増し締めをする。'))
    C.append(('li', None, B_ + '予備の端子の数を数える。' + mk(3))); put(3, '追加', '箇条書き', '追加')
    C.append(('li', B_ + '外箱の塗装を確かめる。', B_ + '外箱の塗装を確かめる。'))
    body_n(1)
    # G04 表：セルの数値
    rows = [[('項目', '項目'), ('周期', '周期'), ('担当', '担当')]]
    for j, it in enumerate(['絶縁抵抗の測定', '電圧の測定', '接点の清掃', '表示灯の点灯試験']):
        rows.append([(it, it), (f'{j + 1}か月', f'{j + 1}か月'), (r.choice(WORDS), None)])
        rows[-1][2] = (rows[-1][2][0], rows[-1][2][0])
    rows[2][1] = ('2か月' + mk(4), '4か月' + mk(4)); put(4, '書き換え', '表', '数値', old='2', new='4')
    # G05 表：行の追加
    rows.insert(4, [(None, '配線の目視'), (None, '半年'), (None, '巡回担当' + mk(5))]); put(5, '追加', '表', '追加')
    C.append(('t', rows))
    body_n(1)
    h2 = S_(1, 2) + f'{secs[1]}'; C.append(('h2', h2 + mk(6) if False else h2, h2))
    # G06 本文：文の追加
    t0 = filler(50, 61); x = '点検の結果は当日のうちに点検表に書く。'
    P(t0 + mk(6) + filler(30, 62), t0 + mk(6) + x + filler(30, 62)); put(6, '書き換え', '本文', '文の追加')
    # G07 注記：書き換え（語句）
    P(NT + '表示灯が消えているときは、' + mk(7) + '巡回担当に知らせる。', NT + '表示灯が消えているときは、' + mk(7) + '作業責任者に知らせる。', 'note'); put(7, '書き換え', '注記', '語句の置き換え')
    body_n(1)
    # G08 図の中の文字（変更なし）と図の説明（書き換え）
    C.append(('fig', ['受信器', '制御盤', '表示灯'], ['受信器', '制御盤', '表示灯'], F_(1) + '機器のつながり（架空）' + mk(8), F_(1) + '機器と表示灯のつながり（架空）' + mk(8)))
    put(8, '書き換え', '図・キャプション', '語句の追加')
    body_n(1)
    # ---- 第2章 ----
    h1 = f'{nums(2)}　{chs[1]}'; C.append(('h1', h1, h1))
    body_n(1)
    # G09 見出しの書き換え（節の見出し）
    C.append(('h2', S_(2, 1) + f'{secs[2]}の手順' + mk(9), S_(2, 1) + f'{secs[2]}の進め方' + mk(9))); put(9, '書き換え', '見出し', '語句の置き換え', parent=1)
    body_n(1)
    # G10 本文：段落の削除
    P(filler(80, 101) + mk(10), None); put(10, '削除', '本文', '削除')
    # G11 箇条書き（(1)）：数値
    C.append(('li', N_(1) + '測定は2回行い、平均をとる。', N_(1) + '測定は2回行い、平均をとる。'))
    C.append(('li', N_(2) + '電圧は' + mk(11) + '100Vで測る。', N_(2) + '電圧は' + mk(11) + '105Vで測る。')); put(11, '書き換え', '箇条書き', '数値', old='100', new='105')
    C.append(('li', N_(3) + '結果は点検表に書く。', N_(3) + '結果は点検表に書く。'))
    body_n(1)
    # G12 本文：文の削除
    t0 = filler(50, 121); x = '終わったら作業責任者に報告する。'
    P(t0 + x + mk(12) + filler(30, 122), t0 + mk(12) + filler(30, 122)); put(12, '書き換え', '本文', '文の削除')
    h2 = S_(2, 2) + f'{secs[3]}'; C.append(('h2', h2, h2))
    body_n(1)
    # G13 本文：大きく書き換え
    o = mk(13) + filler(70, 131); n = mk(13) + filler(70, 1131)
    P(o, n); put(13, '書き換え', '本文', '大きく書き換え')
    # G14 注記（※）：追加
    P(None, '※ 雨の日は外箱の点検を次の日に回す。' + mk(14), 'note'); put(14, '追加', '注記', '追加')
    body_n(1)
    # G15 表：行の削除
    rows = [[('記号', '記号'), ('意味', '意味'), ('扱い', '扱い')], [('○', '○'), ('良い', '良い'), ('そのまま', 'そのまま')],
            [('△', '△'), ('様子を見る', '様子を見る'), ('次回に確認', '次回に確認')], [('□' + mk(15), None), ('保留', None), ('責任者が決める', None)], [('×', '×'), ('直す', '直す'), ('すぐに交換', 'すぐに交換')]]
    C.append(('t', rows)); put(15, '削除', '表', '削除')
    body_n(1)
    # G16 箇条書き（・）：語句の置き換え
    C.append(('li', B_ + '工具は' + mk(16) + '保守室の棚に戻す。', B_ + '工具は' + mk(16) + '工具箱に戻す。')); put(16, '書き換え', '箇条書き', '語句の置き換え')
    C.append(('li', B_ + '使った部品を書き出す。', B_ + '使った部品を書き出す。'))
    body_n(1)
    # ---- 第3章 ----
    h1 = f'{nums(3)}　{chs[2]}'; C.append(('h1', h1, h1))
    body_n(1)
    # G17 見出し（章）：見出しの追加（新しい節）
    C.append(('h2', None, S_(3, 1) + f'{secs[4]}' + mk(17))); put(17, '追加', '見出し', '追加', parent=1)
    # G18 本文：数値（新しい節の中）
    t0 = filler(40, 181); P(t0 + '報告は' + mk(18) + '3日以内に出す。' + filler(30, 182), t0 + '報告は' + mk(18) + '5日以内に出す。' + filler(30, 182)); put(18, '書き換え', '本文', '数値', old='3', new='5')
    body_n(1)
    # G19 図の中の文字の書き換え
    C.append(('fig', ['点検表', '記録装置' + mk(19), '作業責任者'], ['点検表', '整備記録' + mk(19), '作業責任者'], F_(2) + '記録の流れ（架空）', F_(2) + '記録の流れ（架空）')); put(19, '書き換え', '図・キャプション', '語句の置き換え', img=True)
    # G20 図の説明：数値（図の番号）
    C.append(('fig', ['端末', '中継器'], ['端末', '中継器'], F_(3) + '端末の置き場所（架空）' + mk(20), F_(4) + '端末の置き場所（架空）' + mk(20))); put(20, '書き換え', '図・キャプション', '数値', old='3', new='4')
    body_n(1)
    # G21 本文：語句の追加
    t0 = filler(40, 211); P(t0 + '記録は' + mk(21) + '点検表に残す。' + filler(30, 212), t0 + '記録は' + mk(21) + '点検表と整備記録に残す。' + filler(30, 212)); put(21, '書き換え', '本文', '語句の追加')
    # G22 注記：削除
    P(NT + '記録の書き方は別紙による。' + mk(22), None, 'note'); put(22, '削除', '注記', '削除')
    h2 = S_(3, 2) + f'{secs[5]}'; C.append(('h2', h2, h2))
    body_n(1)
    # G23 表：セルの語句
    rows = [[('書式', '書式'), ('使う場面', '使う場面')], [('様式A', '様式A'), ('月例の点検' + mk(23), '臨時の点検' + mk(23))], [('様式B', '様式B'), ('異常時', '異常時')]]
    C.append(('t', rows)); put(23, '書き換え', '表', '語句の置き換え')
    body_n(1)
    # G24 箇条書き（(1)）：項目の削除
    C.append(('li', N_(1) + '日付と時刻を書く。', N_(1) + '日付と時刻を書く。'))
    C.append(('li', N_(2) + '天気を書く。' + mk(24), None)); put(24, '削除', '箇条書き', '削除')
    C.append(('li', N_(3) + '担当者の名前を書く。', N_(3) + '担当者の名前を書く。'))
    body_n(1)
    # ---- 第4章 ----
    h1o = f'{nums(4)}　{chs[3]}'; h1n = f'{nums(4)}　{chs[3]}の扱い'
    C.append(('h1', h1o + mk(25), h1n + mk(25))); put(25, '書き換え', '見出し', '語句の追加', parent=0)
    body_n(1)
    # G26 本文：段落の追加
    P(None, mk(26) + filler(80, 261)); put(26, '追加', '本文', '追加')
    h2 = S_(4, 1) + f'{secs[6]}'; C.append(('h2', h2, h2))
    # G27 本文：数値2か所
    t0 = filler(30, 271); P(t0 + '電池は' + mk(27) + '24か月で替え、予備を2個置く。' + filler(20, 272), t0 + '電池は' + mk(27) + '36か月で替え、予備を3個置く。' + filler(20, 272)); put(27, '書き換え', '本文', '数値', old='24,2', new='36,3')
    body_n(1)
    # G28 表：行の追加（2つ目の表）
    rows = [[('部品', '部品'), ('置き場所', '置き場所')], [('予備の端子', '予備の端子'), ('保守室の棚', '保守室の棚')], [(None, 'ヒューズ' + mk(28)), (None, '倉庫')], [('研磨紙', '研磨紙'), ('工具箱', '工具箱')]]
    C.append(('t', rows)); put(28, '追加', '表', '追加')
    body_n(1)
    # G29 本文：語句の削除
    t0 = filler(40, 291); P(t0 + '交換した部品は' + mk(29) + 'すぐに倉庫へ返す。' + filler(30, 292), t0 + '交換した部品は' + mk(29) + '倉庫へ返す。' + filler(30, 292)); put(29, '書き換え', '本文', '語句の削除')
    # G30 注記：数値
    P('※ 予備の在庫は' + mk(30) + '5個を下回らないようにする。', '※ 予備の在庫は' + mk(30) + '8個を下回らないようにする。', 'note'); put(30, '書き換え', '注記', '数値', old='5', new='8')
    body_n(2)
    return C

C = content()
# ---- 見出しの正解：変更ごとに、直前の見出し（章、節）。新版（削除は旧版）の並びで数える ----
import re
def heads_for(side):
    out = {}; h1 = h2 = None
    for el in C:
        k = el[0]; t = el[1 + side] if k not in ('title', 't') else el[1]
        if k == 'title': continue
        if k == 't':
            for m in [m for rr in el[1] for c in rr for m in re.findall(r'（(G\d\d)）', c[side] or '')]: out[m] = [x for x in (h1, h2) if x]
            continue
        if k == 'fig':
            for m in [m for lb in el[1 + side] for m in re.findall(r'（(G\d\d)）', lb)]: out[m] = [x for x in (h1, h2) if x]
            txt = (el[3] if side == 0 else el[4])
        else: txt = t
        if txt is None: continue
        ms = [m for m in re.findall(r'（(G\d\d)）', txt)]
        if k == 'h1':
            for m in ms: out[m] = []
            h1 = re.sub(r'（G\d\d）', '', txt); h2 = None; continue
        if k == 'h2':
            for m in ms: out[m] = [h1]
            h2 = re.sub(r'（G\d\d）', '', txt); continue
        for m in ms: out[m] = [x for x in (h1, h2) if x]
    return out
HO, HN = heads_for(0), heads_for(1)
for k, v in T.items(): v['head'] = HO[k] if v['edit'] == '削除' else HN[k]

# ---- PDF（ReportLab） ----
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer, KeepTogether
from reportlab.lib.styles import ParagraphStyle
from reportlab.graphics.shapes import Drawing, Rect, String, Line
pdfmetrics.registerFont(TTFont('IPAG', '/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf'))
FS = R0.choice([9.5, 10, 10.5]); LEAD = FS * R0.choice([1.5, 1.6])
H1, H2 = (random.Random(SEED * 61).choice([3, 2, 1.5]), random.Random(SEED * 67).choice([1.5, 1, 0.5])) if LAYOUT else (3, 1.5)   # 見出しの文字の大きさ（本文との差）
ST = dict(
    title=ParagraphStyle('t', fontName='IPAG', fontSize=FS + 5, leading=(FS + 5) * 1.5, spaceAfter=LEAD),
    h1=ParagraphStyle('h1', fontName='IPAG', fontSize=FS + H1, leading=(FS + H1) * 1.5, spaceBefore=LEAD * 0.8, spaceAfter=LEAD * 0.3),
    h2=ParagraphStyle('h2', fontName='IPAG', fontSize=FS + H2, leading=(FS + H2) * 1.5, spaceBefore=LEAD * 0.5, spaceAfter=LEAD * 0.2),
    p=ParagraphStyle('p', fontName='IPAG', fontSize=FS, leading=LEAD, firstLineIndent=FS, wordWrap='CJK', spaceAfter=LEAD * 0.3),
    note=ParagraphStyle('n', fontName='IPAG', fontSize=FS - 1, leading=(FS - 1) * 1.5, leftIndent=FS, wordWrap='CJK', spaceAfter=LEAD * 0.3),
    li=ParagraphStyle('li', fontName='IPAG', fontSize=FS, leading=LEAD, leftIndent=FS * 2, firstLineIndent=-FS * 1.5, wordWrap='CJK', spaceAfter=LEAD * 0.1),
    cell=ParagraphStyle('c', fontName='IPAG', fontSize=FS - 0.5, leading=(FS - 0.5) * 1.4, wordWrap='CJK'),
    cap=ParagraphStyle('cap', fontName='IPAG', fontSize=FS - 1, leading=(FS - 1) * 1.5, alignment=1, spaceAfter=LEAD * 0.5),
)
def fig(labels):
    W = 150 * mm; d = Drawing(W, 28 * mm); n = len(labels); bw = 34 * mm; gap = (W - n * bw) / (n + 1)
    for i, t in enumerate(labels):
        x = gap + i * (bw + gap); d.add(Rect(x, 8 * mm, bw, 12 * mm, fillColor=None, strokeWidth=0.8))
        d.add(String(x + bw / 2, 12.5 * mm, t, fontName='IPAG', fontSize=FS - 1, textAnchor='middle'))
        if i: d.add(Line(x - gap, 14 * mm, x, 14 * mm, strokeWidth=0.8))
    return d
def build_pdf(side, path):
    doc = SimpleDocTemplate(path, pagesize=A4, leftMargin=22 * mm, rightMargin=22 * mm, topMargin=22 * mm, bottomMargin=20 * mm, title='架空のダミー', author='anonymous')
    W, H = A4
    def hdr(c, d):
        c.saveState(); c.setFont('IPAG', 8); c.drawString(22 * mm, H - 12 * mm, '点検要領（架空の設備）'); c.drawCentredString(W / 2, 10 * mm, f'- {d.page} -'); c.restoreState()
    story = []
    for el in C:
        k = el[0]
        if k == 'title': story.append(Paragraph(el[1], ST['title'])); continue
        if k == 'fig':
            story.append(KeepTogether([Spacer(1, LEAD * 0.3), fig(el[1 + side]), Paragraph(el[3 + side], ST['cap'])])); continue
        if k == 't':
            rows = [[c[side] for c in rr] for rr in el[1]]; rows = [rr for rr in rows if any(x is not None for x in rr)]
            tb = Table([[Paragraph(x or '', ST['cell']) for x in rr] for rr in rows], colWidths=[(150 / len(rows[0])) * mm] * len(rows[0]))
            tb.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.5, '#555555'), ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 3), ('TOPPADDING', (0, 0), (-1, -1), 2), ('BOTTOMPADDING', (0, 0), (-1, -1), 2)]))
            story += [Spacer(1, LEAD * 0.3), tb, Spacer(1, LEAD * 0.5)]; continue
        t = el[1 + side]
        if t is None: continue
        sty = ST['note'] if k == 'p' and len(el) > 3 and el[3] == 'note' else ST[k]
        story.append(Paragraph(t, sty))
    doc.build(story, onFirstPage=hdr, onLaterPages=hdr)

# ---- Word（python-docx） ----
from docx import Document
from docx.shared import Pt, Mm
from PIL import Image, ImageDraw, ImageFont
def figpng(labels, path):
    im = Image.new('RGB', (900, 160), 'white'); dr = ImageDraw.Draw(im); f = ImageFont.truetype('/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf', 26)
    n = len(labels); bw = 220; gap = (900 - n * bw) // (n + 1)
    for i, t in enumerate(labels):
        x = gap + i * (bw + gap); dr.rectangle([x, 40, x + bw, 120], outline='black', width=3); dr.text((x + bw / 2, 80), t, fill='black', font=f, anchor='mm')
        if i: dr.line([x - gap, 80, x, 80], fill='black', width=3)
    im.save(path)
def build_docx(side, path):
    d = Document()
    for el in C:
        k = el[0]
        if k == 'title': d.add_heading(el[1], level=0); continue
        if k == 'fig':   # Word では図は画像（図の中の文字は読めない）。図の中の文字が変わると「画像の差し替え」になる
            png = f'{OUT}/fig_{side}_{abs(hash(tuple(el[1 + side]))) % 100000}.png'; figpng(el[1 + side], png)
            d.add_picture(png, width=Mm(120)); d.add_paragraph(el[3 + side], style='Caption'); continue
        if k == 't':
            rows = [[c[side] for c in rr] for rr in el[1]]; rows = [rr for rr in rows if any(x is not None for x in rr)]
            tb = d.add_table(rows=len(rows), cols=len(rows[0])); tb.style = 'Table Grid'
            for i, rr in enumerate(rows):
                for j, x in enumerate(rr): tb.rows[i].cells[j].text = x or ''
            continue
        t = el[1 + side]
        if t is None: continue
        if k == 'h1': d.add_heading(t, level=1)
        elif k == 'h2': d.add_heading(t, level=2)
        elif k == 'li': d.add_paragraph(t)
        else: d.add_paragraph(t)
    d.core_properties.author = 'anonymous'; d.save(path)

for side, nm in ((0, 'old'), (1, 'new')):
    build_pdf(side, f'{OUT}/doc_{nm}.pdf'); build_docx(side, f'{OUT}/doc_{nm}.docx')
kinds = {}
for v in T.values(): kinds[v['edit']] = kinds.get(v['edit'], 0) + 1
json.dump({'doc': {'desc': f'架空の点検要領（種{SEED}{"、LAYOUT=1" if LAYOUT else ""}、本文{FS}pt・章+{H1}・節+{H2}、{STY}）。種別・見出し・一言の正解つき',
                   'edits': {k: v['edit'] for k, v in sorted(T.items())}, 'kinds': kinds, 'truth': dict(sorted(T.items()))}},
          open(f'{OUT}/truth.json', 'w'), ensure_ascii=False, indent=1)
print('ok', OUT, kinds, FS)

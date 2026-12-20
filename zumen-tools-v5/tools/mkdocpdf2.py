# 文章のPDF（版5.11）の検証用ダミー その2：罫線の無い表と2段組み。内容はすべて架空（実データは使わない）
#   python3 tools/mkdocpdf2.py bench_pdftext2
# 型：T11 罫線の無い表（列の間が狭い、セルの中で折り返す）／T12 タブでそろえた用語の一覧（説明の2行目が説明の列から始まる）
#     T13 2段組み（左の列→右の列の順に読む。前の方の書き足しで、左の列の終わりの段落が右の列へ送られる）
#     T14 2段組みで、左の列の下から右の列の上へ続く段落／右の列の下から次のページの左の列へ続く段落
#     T15 2列だけの表（改正前・改正後。段組みと間違えやすい）／T16 段の間が狭い2段組みの箇条書き
import os, sys, json, random, subprocess
from docx import Document
from docx.shared import Mm, Pt
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.enum.section import WD_SECTION
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
WORDS = ['架空の装置', '試験用の送信器', '監視盤', '指令所', '保守担当', '記録装置', '受信器', '表示灯', '制御盤', '予備系']
def filler(n, seed):
    r = random.Random(seed); s = ''
    while len(s) < n: s += f'{r.choice(WORDS)}は、{r.choice(WORDS)}からの信号を受けて{r.choice(WORDS)}に知らせる。'
    return s
def no_borders(tb):
    tblPr = tb._tbl.tblPr; b = OxmlElement('w:tblBorders')
    for e in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        x = OxmlElement(f'w:{e}'); x.set(qn('w:val'), 'nil'); b.append(x)
    tblPr.append(b)
def fix_widths(tb, W, margin_mm):
    # LibreOffice は列の幅を gridCol から取るので、そこにも書く。セルの左右の余白を狭くして、列の間を狭くする
    tblPr = tb._tbl.tblPr
    lay = OxmlElement('w:tblLayout'); lay.set(qn('w:type'), 'fixed'); tblPr.append(lay)
    mar = OxmlElement('w:tblCellMar')
    for e in ('left', 'right'):
        x = OxmlElement(f'w:{e}'); x.set(qn('w:w'), str(int(margin_mm * 56.7))); x.set(qn('w:type'), 'dxa'); mar.append(x)
    tblPr.append(mar)
    for gc, w in zip(tb._tbl.tblGrid.findall(qn('w:gridCol')), W): gc.set(qn('w:w'), str(int(w * 56.7)))
    for row in tb.rows:
        for j, c in enumerate(row.cells): c.width = Mm(W[j])
def cols2(sec, space_mm=8):
    c = sec._sectPr.find(qn('w:cols'))
    if c is None: c = OxmlElement('w:cols'); sec._sectPr.append(c)
    c.set(qn('w:num'), '2'); c.set(qn('w:space'), str(int(space_mm * 56.7)))

# T11：罫線の無い表（4列）。旧→新で3つのセルを書き換え、1行を足す
T11 = [(f'{i + 1}', f'項目{chr(0x30A2 + 2 * i)}', filler(38 + 7 * (i % 4), 500 + i), f'{WORDS[i % len(WORDS)]}', f'第{i % 4 + 1}四半期') for i in range(10)]
def t11(side):
    rows = [list(r) for r in T11]
    for i, mk in ((1, 'F1a'), (5, 'F1b'), (8, 'F1c')):
        rows[i][2] = rows[i][2].replace('知らせる。', f'知らせる（{mk}）。' if side == 'old' else f'すぐに知らせる（{mk}）。', 1)
    if side == 'new': rows.insert(4, ['4の2', '項目（追加）', '新しく加えた行の説明（F1x）。' + filler(30, 590), '予備系', '第2四半期'])
    return rows
# T12：タブでそろえた用語の一覧
T12 = [(f'用語{chr(0x30A2 + 2 * i)}', filler(70 + 9 * (i % 3), 600 + i)) for i in range(8)]
def t12(side):
    rows = [list(r) for r in T12]
    for i, mk in ((2, 'F2a'), (6, 'F2b')):
        rows[i][1] = ('とくに、' if side == 'new' else '') + rows[i][1].replace('知らせる。', f'知らせる（{mk}）。', 1)
    return rows
# T13・T14：2段組みの本文
def body2(side):
    P = []
    for i in range(16):
        t = filler(90 + 13 * (i % 5), 700 + i)
        mk = {1: 'F3a', 6: 'F3b', 11: 'F3c'}.get(i)
        if mk: t = t.replace('知らせる。', f'知らせる（{mk}）。' if side == 'old' else f'記録して知らせる（{mk}）。', 1)
        if i == 2 and side == 'new': t = 'この段落の前の方に書き足した一文がある（F3d）。' + t
        if i == 9: t = filler(260, 709) + ('これを（F4a）指す。' if side == 'old' else 'これを（F4a）いう。')   # 左の列の下から右の列の上へ続く長い段落
        P.append(t)
    P.append(filler(420, 790) + ('これを（F4b）指す。' if side == 'old' else 'これを（F4b）いう。'))   # 右の列の下から次のページへ続く
    for i in range(6): P.append(filler(100, 800 + i))
    return P

def build(side, path):
    d = Document()
    s = d.sections[0]; s.page_width, s.page_height, s.left_margin, s.right_margin, s.top_margin, s.bottom_margin = Mm(210), Mm(297), Mm(20), Mm(20), Mm(25), Mm(25)
    st = d.styles['Normal']; st.font.size = Pt(10.5); st.font.name = 'WenQuanYi Zen Hei'
    d.add_paragraph('架空の設備　点検要領（検証用のダミー その2）')
    d.add_paragraph('\u3000' + filler(120, 400))
    d.add_paragraph('一覧表（罫線なし・架空）')
    rows = t11(side); tb = d.add_table(rows=len(rows) + 1, cols=5); tb.autofit = False; no_borders(tb)
    W = [10, 22, 90, 26, 22]
    for j, h in enumerate(['番号', '項目', '内容', '担当', '時期']): tb.rows[0].cells[j].text = h
    for i, r in enumerate(rows):
        for j, v in enumerate(r): tb.rows[i + 1].cells[j].text = v
    fix_widths(tb, W, 0.8)   # 列の間は約1.6mm（文字の高さの半分くらい）
    d.add_paragraph('\u3000' + filler(80, 410))
    d.add_paragraph('用語の説明（架空）')
    for a, b in t12(side):
        q = d.add_paragraph(a + '\t' + b); f = q.paragraph_format
        f.left_indent = Mm(30); f.first_line_indent = Mm(-30); f.tab_stops.add_tab_stop(Mm(30))
    # T15：2列だけの表（番号の列なし。左右とも長い文で、セルの中で折り返す）
    d.add_paragraph('改正前と改正後（架空）')
    T15 = [(filler(70 + 10 * i, 900 + i), filler(70 + 10 * i, 900 + i)) for i in range(5)]
    tb = d.add_table(rows=len(T15), cols=2); tb.style = 'Table Grid'
    for i, (a, b) in enumerate(T15):
        if i in (1, 3):
            mk = 'F5a' if i == 1 else 'F5b'
            b = b.replace('知らせる。', f'知らせる（{mk}）。' if side == 'old' else f'必ず知らせる（{mk}）。', 1)
        tb.rows[i].cells[0].text, tb.rows[i].cells[1].text = a, b
    # 2段組みのページ
    sec = d.add_section(WD_SECTION.NEW_PAGE); cols2(sec)
    d.add_paragraph('第2章　架空の点検の手順')
    for t in body2(side): d.add_paragraph('\u3000' + t)
    # T16：段の間が狭い（4mm）2段組みの箇条書き
    sec = d.add_section(WD_SECTION.NEW_PAGE); cols2(sec, 4)
    d.add_paragraph('第3章　架空の確認事項')
    for i in range(30):
        t = '・' + filler(40 + 11 * (i % 4), 950 + i)
        mk = {4: 'F6a', 21: 'F6b'}.get(i)
        if mk: t = t.replace('知らせる。', f'知らせる（{mk}）。' if side == 'old' else f'すぐ知らせる（{mk}）。', 1)
        q = d.add_paragraph(t); q.paragraph_format.left_indent = Mm(4); q.paragraph_format.first_line_indent = Mm(-4)
    d.save(path)

for side in ('old', 'new'):
    build(side, f'{OUT}/doc_{side}.docx')
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', OUT, f'{OUT}/doc_{side}.docx'], capture_output=True)
edits = {'F1a': '書き換え', 'F1b': '書き換え', 'F1c': '書き換え', 'F1x': '追加', 'F2a': '書き換え', 'F2b': '書き換え',
         'F3a': '書き換え', 'F3b': '書き換え', 'F3c': '書き換え', 'F3d': '書き換え', 'F4a': '書き換え', 'F4b': '書き換え', 'F5a': '書き換え', 'F5b': '書き換え', 'F6a': '書き換え', 'F6b': '書き換え'}
json.dump({'doc': {'desc': '架空の文書：罫線の無い表、タブでそろえた一覧、2段組み（列をまたぐ段落・ページをまたぐ段落）', 'edits': edits}}, open(f'{OUT}/truth.json', 'w'), ensure_ascii=False, indent=1)
print('ok', OUT)

# 見本ファイル（すべて架空のダミー）を旧版・新版の組で作る
import sys, os, io
from docx import Document
from docx.shared import Pt
import openpyxl
from pptx import Presentation
from pptx.util import Inches, Pt as PPt
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from PIL import Image

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
pdfmetrics.registerFont(UnicodeCIDFont('HeiseiKakuGo-W5'))
F = 'HeiseiKakuGo-W5'

def png(color):
    b = io.BytesIO(); Image.new('RGB', (120, 80), color).save(b, 'PNG'); b.seek(0); return b

# ---------- Word ----------
def word(path, v):
    d = Document()
    d.add_heading('サンプル点検要領', 0)
    d.add_heading('第1章 総則', 1)
    d.add_paragraph('この要領は、架空の設備の点検方法を定めることを目的とする。' if v == 1 else 'この要領は、架空の設備の点検方法と記録の残し方を定めることを目的とする。')
    d.add_paragraph('点検の対象は、本線上の装置とする。')
    d.add_heading('第2章 点検', 1)
    d.add_paragraph('定期点検は、月に1回行う。' if v == 1 else '定期点検は、月に2回行う。')
    if v == 2: d.add_paragraph('臨時点検は、大雨の後に行う。')
    d.add_paragraph('点検の結果は、所定の様式に記録する。')
    t = d.add_table(rows=3, cols=3)
    rows = [['項目', '周期', '担当'], ['外観', '1か月', '保守係'], ['機能', '3か月' if v == 1 else '6か月', '保守係']]
    for i, r in enumerate(rows):
        for j, c in enumerate(r): t.cell(i, j).text = c
    d.add_heading('第3章 雑則', 1)
    if v == 1: d.add_paragraph('この要領に定めのない事項は、別に定める。')
    d.add_paragraph('この要領は、令和8年4月1日から施行する。')
    if v == 2: d.add_paragraph('この要領に定めのない事項は、別に定める。')
    d.add_picture(png('#3060c0' if v == 1 else '#c03030'), width=Inches(1))
    d.save(path)

# ---------- Excel ----------
def excel(path, v):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = '集計'
    ws.append(['番号', '品名', '数量', '単価', '金額'])
    items = [(1, 'ケーブル', 10, 1200), (2, '端子台', 4, 800), (3, '継電器', 2, 15000), (4, '表示灯', 6, 900)]
    if v == 2:
        items = [(1, 'ケーブル', 12, 1200), (2, '端子台', 4, 800), (5, 'ヒューズ', 20, 150), (3, '継電器', 2, 15000), (4, '表示灯', 6, 950)]
    for i, (no, nm, q, p) in enumerate(items, start=2):
        ws.append([no, nm, q, p]); ws.cell(row=i, column=5, value=f'=C{i}*D{i}')
    n = len(items) + 1
    ws.cell(row=n + 1, column=4, value='合計'); ws.cell(row=n + 1, column=5, value=f'=SUM(E2:E{n})')
    s2 = wb.create_sheet('メモ'); s2['A1'] = '作成日'; s2['B1'] = '2026/12/01' if v == 1 else '2026/12/18'; s2['A2'] = '備考'; s2['B2'] = '仮の数値'
    if v == 2: s3 = wb.create_sheet('追加分'); s3['A1'] = '新しいシート'
    wb.save(path)
    # CSV も
    with open(path.replace('.xlsx', '.csv'), 'w', encoding='cp932', newline='') as f:
        f.write('番号,品名,数量\r\n')
        for no, nm, q, p in items: f.write(f'{no},{nm},{q}\r\n')

# ---------- PowerPoint ----------
def ppt(path, v):
    p = Presentation(); p.slide_width = Inches(13.333); p.slide_height = Inches(7.5)
    s = p.slides.add_slide(p.slide_layouts[0]); s.shapes.title.text = '架空の装置 更新計画'; s.placeholders[1].text = '説明資料（ダミー）' if v == 1 else '説明資料（ダミー）第2版'
    s = p.slides.add_slide(p.slide_layouts[1]); s.shapes.title.text = '背景'
    s.placeholders[1].text = '既存の装置が古くなっている\n部品の入手が難しい' + ('' if v == 1 else '\n保守の手間が増えている')
    if v == 2:
        s = p.slides.add_slide(p.slide_layouts[1]); s.shapes.title.text = '新しく追加したスライド'; s.placeholders[1].text = '追加の説明'
    s = p.slides.add_slide(p.slide_layouts[5]); s.shapes.title.text = 'スケジュール'
    tb = s.shapes.add_textbox(Inches(1), Inches(2) if v == 1 else Inches(3), Inches(5), Inches(1)); tb.name = '日程'
    tb.text_frame.text = '2027年度 設計　2028年度 工事'
    s.shapes.add_picture(png('#20a060' if v == 1 else '#a06020'), Inches(8), Inches(2), Inches(3))
    s.notes_slide.notes_text_frame.text = '日程は仮' if v == 1 else '日程は仮（12月見直し）'
    s = p.slides.add_slide(p.slide_layouts[1]); s.shapes.title.text = 'まとめ'; s.placeholders[1].text = '段階的に更新する'
    p.save(path)

# ---------- PDF（文章）----------
def pdftext(path, v):
    c = canvas.Canvas(path, pagesize=A4); W, H = A4
    paras = [
        ('第1条（目的）', 'この規程は、架空の設備の運用に関する基本的な事項を定め、もって安全で安定した運用を確保することを目的とする。'),
        ('第2条（適用範囲）', 'この規程は、本社および各事業所の設備に適用する。' if v == 1 else 'この規程は、本社、各事業所および協力会社の設備に適用する。'),
        ('第3条（責任者）', '設備の責任者は、所属長が指名する。'),
        ('第4条（点検）', '責任者は、設備を定期的に点検し、その結果を記録しなければならない。点検の周期は別表のとおりとする。'),
    ]
    if v == 2: paras.insert(3, ('第3条の2（教育）', '責任者は、担当者に対し年1回以上の教育を行う。'))
    paras += [('第%d条（雑則）' % (5 if v == 1 else 6), 'この規程に定めるもののほか、必要な事項は別に定める。')]
    y = H - 72; page = 1
    def footer():
        c.setFont(F, 9); c.drawCentredString(W / 2, 30, '- %d -' % page); c.drawString(72, H - 40, 'サンプル運用規程（ダミー）')
    footer()
    for head, body in paras * 3:
        c.setFont(F, 11); c.drawString(72, y, head); y -= 18
        line = ''; c.setFont(F, 10.5)
        for ch in body:
            if c.stringWidth(line + ch, F, 10.5) > W - 144: c.drawString(72 + 10.5, y, line); y -= 16; line = ''
            line += ch
        if line: c.drawString(72 + 10.5, y, line); y -= 16
        y -= 10
        if y < 100: c.showPage(); page += 1; footer(); y = H - 72
    c.save()

# ---------- PDF（スライド）----------
def pdfslides(path, v):
    W, H = 960, 540
    c = canvas.Canvas(path, pagesize=(W, H))
    slides = [('架空の装置 更新計画', ['説明資料（ダミー）']), ('背景', ['既存の装置が古くなっている', '部品の入手が難しい']), ('スケジュール', ['2027年度 設計', '2028年度 工事']), ('まとめ', ['段階的に更新する'])]
    if v == 2:
        slides[1][1].append('保守の手間が増えている'); slides.insert(2, ('費用の見込み', ['概算 1.2億円（仮）'])); slides[3] = ('スケジュール', ['2027年度 設計', '2029年度 工事'])
    for i, (t, lines) in enumerate(slides):
        c.setFillColorRGB(0.1, 0.3, 0.6); c.rect(0, H - 80, W, 80, fill=1, stroke=0)
        c.setFillColorRGB(1, 1, 1); c.setFont(F, 28); c.drawString(40, H - 55, t)
        c.setFillColorRGB(0, 0, 0); c.setFont(F, 20)
        for k, l in enumerate(lines): c.drawString(60, H - 150 - k * 40, '・' + l)
        if t == 'スケジュール':
            c.setFillColorRGB(0.2, 0.6, 0.3); c.rect(600 if v == 1 else 640, 150, 200, 120, fill=1, stroke=0)
        c.setFillColorRGB(0.4, 0.4, 0.4); c.setFont(F, 10); c.drawRightString(W - 20, 15, str(i + 1))
        c.showPage()
    c.save()

for v, tag in ((1, 'old'), (2, 'new')):
    word(f'{out}/{tag}.docx', v); excel(f'{out}/{tag}.xlsx', v); ppt(f'{out}/{tag}.pptx', v)
    pdftext(f'{out}/{tag}_text.pdf', v); pdfslides(f'{out}/{tag}_slides.pdf', v)
print(sorted(os.listdir(out)))

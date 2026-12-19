import sys, random
from docx import Document
import openpyxl
random.seed(1)
out = sys.argv[1]
words = ['点検', '設備', '記録', '担当者', '確認', '周期', '保守', '交換', '安全', '報告', '手順', '書類', '装置', '試験']
paras = ['第%d項 ' % i + '、'.join(random.choice(words) for _ in range(12)) + 'を行う。' for i in range(1500)]
BASE = [[i] + [random.randint(1, 999) for _ in range(11)] for i in range(5000)]
for tag in ('old', 'new'):
    d = Document(); p = list(paras)
    if tag == 'new':
        for k in range(0, 1500, 97): p[k] = p[k].replace('を行う', 'を必ず行う')
        for k in range(50, 1500, 211): p.insert(k, '追加の段落 %d：新しい決まり。' % k)
        del p[700:705]
    for x in p: d.add_paragraph(x)
    d.save(f'{out}/big_{tag}.docx')
    wb = openpyxl.Workbook(); ws = wb.active
    rows = [list(r) for r in BASE]
    if tag == 'new':
        rows = [list(r) for r in rows]
        for k in range(10, 5000, 333): rows[k][3] += 1
        rows.insert(2500, [99999] + [0] * 11); del rows[4000:4003]
        for r in rows: r.insert(5, r[0] * 2)
    hdr = ['ID'] + ['項目%d' % c for c in range(1, 12)]
    if tag == 'new': hdr.insert(5, '倍ID')
    ws.append(hdr)
    for r in rows: ws.append(r)
    wb.save(f'{out}/big_{tag}.xlsx')

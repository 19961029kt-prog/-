# 文章のPDF（版5.10）の検証用ダミー：本物の文書で見つかった間違いの型を、架空の文書で作る（実データは使わない）
#   python3 tools/mkdocpdf.py bench_pdftext
# 型：T1 行頭が「（5Ch）」のような記号の続き行／T2 行頭が「123.5kHz」のような小数の続き行／T3 長い名前の前で折り返して短くなった行
#     T4 ページの右端より広い表があるページ／T5 ページをまたぐ段落／T6 2列の対照表（セルの中で折り返す）／T7 段落の前の方の書き足しで、後ろの折り返しが全部ずれる
import sys, os, json, subprocess, shutil, random
from docx import Document
from docx.shared import Mm, Pt
from docx.enum.text import WD_BREAK
from docx.enum.section import WD_ORIENT, WD_SECTION
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
R = random.Random(7)
WORDS = ['架空の装置', '試験用の送信器', '監視盤', '指令所', '保守担当', '記録装置', '受信器', '表示灯', '制御盤', '予備系']
def filler(n, seed):
    r = random.Random(seed); s = ''
    while len(s) < n: s += f'{r.choice(WORDS)}は、{r.choice(WORDS)}からの信号を受けて{r.choice(WORDS)}に知らせる。'
    return s   # 文の途中で切らない（段落は「。」で終わる）
# 段落の定義：(id, 旧版の文, 新版の文)。どちらかが None なら追加・削除
def paras():
    P = []
    for i in range(1, 9):
        base = filler(140 + 23 * i, i)
        P.append((f'p{i}', base, base))
    # T1：行頭に（5Ch）が来るように、前の文の長さを少しずつ変えた段落を並べる（新版は前の方に1文字足すので、折り返しの位置がずれる）
    for i in range(8):
        pre = filler(34 + i, 100 + i)
        o = f'（E1{chr(97 + i)}）' + pre + '（5Ch）。' + filler(50, 110 + i)
        P.append((f'E1{chr(97 + i)}', o, o.replace('）', '）、', 1)))
    # T2：行頭に 123.5kHz が来るように
    for i in range(8):
        pre = filler(34 + i, 200 + i)
        o = f'（E2{chr(97 + i)}）' + pre + '123.5kHz の信号を出す。' + filler(40, 210 + i)
        P.append((f'E2{chr(97 + i)}', o, o.replace('）', '）、', 1)))
    # T3：長いファイル名の前で折り返す
    t3o = filler(20, 30) + '（E3）全文は「確認事項一覧_改正案_20990101_簡潔化版のとりまとめ.xlsx」による。' + filler(70, 31)
    t3n = t3o.replace('20990101_簡潔化版のとりまとめ.xlsx」による。', '20990103_とりまとめ.xlsx」による（根拠は「根拠一覧_改正案_20990103.pdf」）。')
    P.append(('E3', t3o, t3n))
    # T7：前の方の書き足しで、後ろが全部ずれる長い段落
    f7 = filler(420, 71); k7 = f7.index('。') + 1
    t7o = f7
    t7n = f7[:k7] + '書き足した一文（E7）。' + f7[k7:]
    P.append(('E7', t7o, t7n))
    # T8：ぶら下げの字下げ（「(ア)」の後ろの位置から2行目が始まる箇条）
    for i, k in enumerate('アイウエ'):
        o = f'({k})' + filler(110 + 9 * i, 300 + i) + f'これを（E9{chr(97 + i)}）指す。'
        P.append((f'E9{chr(97 + i)}', o, o.replace('指す。', 'いう。').replace(')', ')次のとおり、', 1)))   # 前の方の書き足しで2行目からの折り返しもずれる
    for i, k in enumerate('オカキク'):
        o = f'({k})' + filler(110 + 9 * i, 310 + i)
        P.append((f'h{i}', o, o))
    for i in range(9, 13):
        base = filler(150 + 17 * i, i)
        P.append((f'p{i}', base, base))
    P.append(('E4', None, '（E4）新しく加えた段落。' + filler(90, 41)))
    P.append(('E5', '（E5）削除する段落。' + filler(80, 51), None))
    for i in range(13, 17):
        base = filler(160 + 19 * i, i)
        P.append((f'p{i}', base, base))
    # T5：ページをまたぐ段落（前の書き換えでまたぐ位置が変わる）
    t6o = filler(300, 61) + 'これを（E6）指す。'
    t6n = filler(300, 61) + 'これを（E6）いう。'
    P.append(('E6', t6o, t6n))
    return P
def big_rows(side):
    r = random.Random(90); out = []
    for i in range(36):
        line = r.choice(['架空本線', '試験支線', '仮設線'])
        sec = f'{chr(0x30A2 + 2 * r.randint(0, 20))}駅～{chr(0x30A2 + 2 * r.randint(0, 20))}駅（駅間）'
        code = f'{r.randint(0x60, 0x8F):X}h'
        act = r.choice(['決められた手順に従って止める', '急いで止めて自動の運転をやめる（係員が番号を入れるまで待つ）', '速さを落として運転を続ける'])
        row = [line, sec, r.choice(['上り', '下り']), f'{r.randint(1, 6)}番線', f'{r.randint(1, 30)}XY', '方式甲', r.choice(['入口の送信器', '第２の送信器（ＳＢ）', '区間の長い送信器']), '標識付随', r.choice(['出力できない', '止まる故障']), '動作', 'ー', '否', code, act + '。指令に連絡する。']
        out.append((f'E0{chr(97 + i)}' if i in (4, 11, 20) else None, row))
    res = []
    for i, (mk, row) in enumerate(out):
        if mk:
            row = row[:]; row[13] = row[13].replace('。指令', f'（{mk}）。指令' if side == 'old' else f'（{mk}）。現地を確認して指令')
        if i == 15 and side == 'new': res.append(['架空本線', 'ア駅～イ駅（駅間）', '上り', '7番線', '99XY', '方式甲', '入口の送信器', '標識付随', '出力できない', '動作', 'ー', '否', '7Fh', '新しく加えた行（E0x）。'])
        if i == 27 and side == 'new': continue   # 新版で1行削除
        if i == 27: row = row[:]; row[13] = row[13] + '（E0y）'
        res.append(row)
    return res
TABLE = [('第1条', filler(60, 81) + 'これを（E8）指す。', filler(60, 81) + 'これを（E8）いう。'),
         ('第2条', filler(70, 82), filler(70, 82)),
         ('第3条', filler(55, 83), filler(55, 83))]
def build(side, path):
    d = Document()
    for s in d.sections: s.page_width, s.page_height, s.left_margin, s.right_margin, s.top_margin, s.bottom_margin = Mm(210), Mm(297), Mm(25), Mm(25), Mm(25), Mm(25)
    st = d.styles['Normal']; st.font.size = Pt(10.5); st.font.name = 'WenQuanYi Zen Hei'
    d.add_paragraph('架空の設備　異常時マニュアル（検証用のダミー）')
    for k, (pid, o, n) in enumerate(paras()):
        t = o if side == 'old' else n
        if t is None: continue
        if t.startswith('('):   # 箇条：2行目から「(ア)」の後ろにそろえる
            q = d.add_paragraph(t); q.paragraph_format.left_indent = Mm(8); q.paragraph_format.first_line_indent = Mm(-8)
        else: d.add_paragraph('\u3000' + t)   # 本物の文書と同じく、段落の始まりを1字下げる
        if pid == 'p8':   # T4：本文より広い表（右へはみ出す）を置く
            tb = d.add_table(rows=2, cols=4); tb.autofit = False
            for r in tb.rows:
                for c in r.cells: c.width = Mm(52)
            for i, r in enumerate(tb.rows):
                for j, c in enumerate(r.cells): c.text = f'表{i}{j}　{WORDS[(i + j) % len(WORDS)]}'
    # T6：2列の対照表（旧・新の文をセルに入れる。セルの中で折り返す）
    d.add_paragraph('新旧対照表（架空）')
    tb = d.add_table(rows=len(TABLE) + 1, cols=3); tb.style = 'Table Grid'
    tb.rows[0].cells[0].text, tb.rows[0].cells[1].text, tb.rows[0].cells[2].text = '条', '改正後', '現行'
    for i, (a, o, n) in enumerate(TABLE):
        c = tb.rows[i + 1].cells; c[0].text = a; c[1].text = n if side == 'new' else o; c[2].text = o
    # T10：横向きのページの、列の多い一覧表（セルの中で折り返す）。新版は列の幅を少し変えるので、折り返しの位置が全部ずれる
    sec = d.add_section(WD_SECTION.NEW_PAGE); sec.orientation = WD_ORIENT.LANDSCAPE; sec.page_width, sec.page_height = Mm(297), Mm(210)
    sec.left_margin = sec.right_margin = Mm(15)
    d.add_paragraph('一覧表（架空）')
    head = ['線区', '区間', '方向', '番線', '名前', '方式', '送信器の種類', '付随', '故障の種類', '動作', '減速', '可否', 'コード', '扱い']
    rows = big_rows(side)
    tb = d.add_table(rows=len(rows) + 1, cols=len(head)); tb.style = 'Table Grid'; tb.autofit = False
    widths = [16, 26, 12, 12, 18, 16, 26, 14, 22, 14, 12, 10, 12, 50] if side == 'old' else [17, 24, 12, 13, 18, 16, 27, 14, 21, 14, 12, 10, 12, 50]
    for j, h in enumerate(head): tb.rows[0].cells[j].text = h
    for i, r in enumerate(rows):
        for j, v in enumerate(r): tb.rows[i + 1].cells[j].text = v
    for row in tb.rows:
        for j, c in enumerate(row.cells): c.width = Mm(widths[j])
    d.save(path)
truth = []
for side in ('old', 'new'):
    build(side, f'{OUT}/doc_{side}.docx')
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', OUT, f'{OUT}/doc_{side}.docx'], capture_output=True)
edits = {'E0e': '書き換え', 'E0l': '書き換え', 'E0u': '書き換え', 'E0x': '追加', 'E0y': '削除', **{f'E{t}{chr(97 + i)}': '書き換え' for t in (1, 2) for i in range(8)}, **{f'E9{chr(97 + i)}': '書き換え' for i in range(4)}, 'E3': '書き換え', 'E7': '書き換え', 'E4': '追加', 'E5': '削除', 'E6': '書き換え', 'E8': '書き換え'}
json.dump({'doc': {'desc': '架空の文書：行頭の記号・小数、長い名前の折り返し、広い表、ページまたぎ、2列の対照表、前の書き足しによる折り返しのずれ', 'edits': edits}}, open(f'{OUT}/truth.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok', sorted(os.listdir(OUT)))

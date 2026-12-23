# 同じ文字の割合の一覧の記入用Excel（一覧・集計・記入のしかた）を作る。python3 tools/mkratioxlsx.py 出力.xlsx [検証用の行.json]
# 作ったあとは xlsx スキルの recalc.py で計算し直して保存する
import sys, openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
out = sys.argv[1]; sample = len(sys.argv) > 2
F = 'Arial'; B = Border(*(Side(style='thin', color='999999'),)*4)
def font(c, bold=False, color=None): c.font = Font(name=F, bold=bold, color=color)
wb = openpyxl.Workbook(); ws = wb.active; ws.title = '一覧'
head = ['番号', '種類', '場所', '同じ文字の割合（%）', '旧の文字数', '新の文字数', '区分', '見たところ', 'メモ']
ws.append(head)
for c in ws[1]: font(c, True); c.fill = PatternFill('solid', fgColor='DDEBF7'); c.border = B
for i, w in enumerate([8, 22, 12, 20, 12, 12, 32, 22, 40]): ws.column_dimensions[chr(65 + i)].width = w
for r in range(2, 2001):
    for col in 'ABCDEFGHI': font(ws[f'{col}{r}'])
    ws[f'D{r}'].number_format = '0.0'
    ws[f'H{r}'].fill = PatternFill('solid', fgColor='FFFF00') if r <= 21 else PatternFill()
dv = DataValidation(type='list', formula1='"削除＋追加に見える,本当の書き換え,どちらとも言えない"', allow_blank=True); ws.add_data_validation(dv); dv.add('H2:H2000')
ws.freeze_panes = 'A2'
if sample:   # 検証用の架空の行
    import json
    for i, row in enumerate(json.load(open(sys.argv[2]))):
        for j, v in enumerate(row): ws.cell(row=2 + i, column=1 + j, value=v)

S = wb.create_sheet('集計')
S['A1'] = '同じ文字の割合（60〜80%）× 見たところ　の件数'; font(S['A1'], True)
S['A2'] = '「一覧」シートの D列（同じ文字の割合）と H列（見たところ）から自動で数えます。この表には書き込まないでください。'; font(S['A2'], color='555555')
hdr = ['区分（下は含む・上は含まない）', '下（%）', '上（%）', 'ツールの表示', '削除＋追加に見える', '本当の書き換え', 'どちらとも言えない', '見たところ未記入', '計']
for j, h in enumerate(hdr): c = S.cell(row=4, column=j + 1, value=h); font(c, True); c.fill = PatternFill('solid', fgColor='DDEBF7'); c.border = B; c.alignment = Alignment(wrap_text=True, vertical='center')
bands = [('60〜65%', 60, 65, '書き換え（大きく違う）'), ('65〜70%', 65, 70, '書き換え（大きく違う）'), ('70〜75%', 70, 75, '書き換え'), ('75〜80%', 75, 80, '書き換え')]
D = "一覧!$D$2:$D$2000"; Fr = "一覧!$H$2:$H$2000"
for i, (lab, lo, hi, disp) in enumerate(bands):
    r = 5 + i
    S[f'A{r}'] = lab; S[f'B{r}'] = lo; S[f'C{r}'] = hi; S[f'D{r}'] = disp
    S[f'B{r}'].font = Font(name=F, color='0000FF'); S[f'C{r}'].font = Font(name=F, color='0000FF')
    for col, crit in (('E', 'E$4'), ('F', 'F$4'), ('G', 'G$4')):
        S[f'{col}{r}'] = f'=COUNTIFS({D},">="&$B{r},{D},"<"&$C{r},{Fr},{crit})'
    S[f'H{r}'] = f'=COUNTIFS({D},">="&$B{r},{D},"<"&$C{r})-SUM(E{r}:G{r})'
    S[f'I{r}'] = f'=SUM(E{r}:H{r})'
S['A9'] = '計'; font(S['A9'], True)
for col in 'EFGHI': S[f'{col}9'] = f'=SUM({col}5:{col}8)'; font(S[f'{col}9'], True)
for r in range(5, 10):
    for j in range(1, 10):
        c = S.cell(row=r, column=j); c.border = B
        if c.font is None or c.font.name != F: c.font = Font(name=F, bold=c.font.bold if c.font else False, color=c.font.color if c.font else None)
for k, (lab, r1, r2, disp) in enumerate((('小計 60〜70%', 5, 6, '書き換え（大きく違う）'), ('小計 70〜80%', 7, 8, '書き換え')), start=10):
    S[f'A{k}'] = lab; S[f'B{k}'] = f'=B{r1}'; S[f'C{k}'] = f'=C{r2}'; S[f'D{k}'] = disp; font(S[f'A{k}'], True)
    for col in 'EFGHI': S[f'{col}{k}'] = f'={col}{r1}+{col}{r2}'; font(S[f'{col}{k}'], True)
    for j in range(1, 10): c = S.cell(row=k, column=j); c.border = B; c.fill = PatternFill('solid', fgColor='F2F2F2')
S['A13'] = '読み方'; font(S['A13'], True)
notes = [
 ('60〜70%で「本当の書き換え」', '=F10', 'ツールが「大きく違う」と出したが、本当は書き換えだった件数（出すぎ）。多ければ区切りを下げる'),
 ('70〜80%で「削除＋追加に見える」', '=E11', 'ツールがふつうの「書き換え」と出したが、削除＋追加に見えた件数（足りない）。多ければ区切りを上げる'),
 ('60〜80%で見たところを記入した件数', '=SUM(E9:G9)', 'この数が少ないうちは、区切りを決める材料として足りない'),
]
for k, (a, f, b) in enumerate(notes):
    r = 14 + k; S[f'A{r}'] = a; S[f'E{r}'] = f; S[f'F{r}'] = b
    font(S[f'A{r}']); font(S[f'E{r}'], True); font(S[f'F{r}'], color='555555')
S['A18'] = '区切り（下・上）の数字（青）はツールの区切り70%に合わせた値。ツールは同じ文字が70%未満を「書き換え（大きく違う）」と表示する（版5.12）。'; font(S['A18'], color='555555')
for col, w in zip('ABCDEFGHI', [34, 8, 8, 22, 16, 16, 16, 16, 8]): S.column_dimensions[col].width = w

X = wb.create_sheet('記入のしかた')
lines = ['この一覧の作り方', '1. SABUN（版5.12〜5.32）の「文章のPDF」で2つの版を比べ、「一覧を保存（CSV）」を押す。',
 '2. 「同じ文字の割合の一覧_v5.12.html」を開き、保存したCSVを選ぶ。書き換えの項目ごとに、旧と新で同じ文字の割合（小数1けた）が出る。',
 '3. 「60〜80%の項目だけ表示」にして、各行の「見たところ」を選ぶ（削除＋追加に見える／本当の書き換え／どちらとも言えない）。',
 '4. 「一覧を保存（CSV）」を押し、そのCSVの中身（見出しの次の行から）を、このExcelの「一覧」シートの2行目から貼り付ける。手で書くときは同じ列に書く。',
 '5. 「集計」シートに、60〜65／65〜70／70〜75／75〜80%の4区分と、60〜70／70〜80%の小計×見たところの件数が自動で出る。',
 '', '書き込む所：「一覧」シートの A〜I列（黄色の H列＝見たところ は、一覧から選ぶ）。「集計」シートには書き込まない。',
 '割合と文字数は数字だけ（63.1 のように。%の記号は付けない）。文字数は空白を数えない。', '',
 '書き方の例（この行は一覧には入れない）', '番号：23　種類：書き換え（大きく違う）　場所：p.5　同じ文字の割合：63.1　旧の文字数：98　新の文字数：101　区分：60〜70%（大きく違う）　見たところ：削除＋追加に見える　メモ：段落ごと入れ替わっている', '',
 '区切り（今は70%）を動かすのは、「集計」シートの60〜80%の記録を見てから決める（感覚だけでは動かさない）。', '一覧には文そのものを入れない（番号・場所・割合・文字数・見たところ・メモだけ）。同じ割合でも短い文と長い文では意味が違うので、文字数も見て判断する。']
for t in lines: X.append([t])
X.column_dimensions['A'].width = 120
for row in X.iter_rows():
    for c in row: font(c, bold=c.row in (1, 11))
wb.move_sheet('記入のしかた', offset=-2)
wb.save(out); print('saved', out)

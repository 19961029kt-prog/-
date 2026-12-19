# 版5の使い方（短い説明書）を Word で作る → PDF にする
import sys
from docx import Document
from docx.shared import Pt, Mm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

out = sys.argv[1]
d = Document()
sec = d.sections[0]; sec.page_width, sec.page_height = Mm(210), Mm(297)
for m in ('left_margin', 'right_margin'): setattr(sec, m, Mm(20))
sec.top_margin = Mm(18); sec.bottom_margin = Mm(18)
st = d.styles['Normal']; st.font.name = 'Yu Gothic'; st.font.size = Pt(10.5)
st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Yu Gothic')
for s in ('Heading 1', 'Heading 2', 'Title'):
    x = d.styles[s]; x.font.name = 'Yu Gothic'; x.element.rPr.rFonts.set(qn('w:eastAsia'), 'Yu Gothic'); x.font.color.rgb = RGBColor(0x1c, 0x21, 0x28)
d.styles['Title'].font.size = Pt(20); d.styles['Heading 1'].font.size = Pt(14); d.styles['Heading 2'].font.size = Pt(12)

def p(t, bold=False, size=None, color=None, after=4):
    x = d.add_paragraph(); r = x.add_run(t); r.bold = bold
    if size: r.font.size = Pt(size)
    if color: r.font.color.rgb = RGBColor(*color)
    x.paragraph_format.space_after = Pt(after); return x
def bullets(items):
    for t in items:
        x = d.add_paragraph(style='List Bullet'); x.add_run(t); x.paragraph_format.space_after = Pt(2)
def table(rows, widths):
    t = d.add_table(rows=len(rows), cols=len(rows[0])); t.style = 'Table Grid'; t.autofit = False
    for j, w in enumerate(widths): t.columns[j].width = Mm(w)
    for i, r in enumerate(rows):
        for j, c in enumerate(r):
            cell = t.cell(i, j); cell.text = ''; run = cell.paragraphs[0].add_run(c); run.font.size = Pt(9.5)
            if i == 0: run.bold = True
            cell.width = Mm(widths[j])
    d.add_paragraph().paragraph_format.space_after = Pt(2)

d.add_paragraph('図面差分チェッカー 版5.3　使い方', style='Title')
p('図面だけでなく、文章のPDF・スライドのPDF・Word・Excel・PowerPoint も比べられるようになりました。', after=2)
p('ファイルはこのPCのブラウザの中だけで処理され、どこにも送信されません。インターネットにつながっていなくても動きます。', color=(0x5f, 0x68, 0x73))

d.add_heading('1．比べられるファイルと、比べ方', level=1)
table([
    ['トップで選ぶ種類', '向いているファイル', '何を示すか'],
    ['図面（PDF）', 'CADから出した図面、スキャン図面', '線や文字の追加＝青・削除＝赤を重ねて表示。色・線の太さ・実線と破線・塗りの違い、既存の線に重ねて描いた線も示す'],
    ['文章のPDF', '規程・仕様書・報告書など文字が中心のPDF', '段落を左右に並べ、書き換え・追加・削除・移動を文字単位で表示。原本のページ上でも場所を示す'],
    ['スライドのPDF', '説明資料や会議資料をPDFにしたもの', 'スライドの増減・入れ替えを合わせ、文字の違いと見た目の違い（枠）を表示'],
    ['Word', '.docx（規程・手順書など）', '段落・見出し・表のセルの文字の違い、画像の差し替え'],
    ['Excel', '.xlsx / .xlsm / .csv', '行や列の挿入・削除を合わせたうえで、セルの値と数式の違い'],
    ['PowerPoint', '.pptx', 'スライドの増減・並べ替え、文字・図形・位置と大きさ・画像・ノートの違い'],
], [32, 55, 83])

d.add_heading('2．使い方（3つの手順）', level=1)
bullets([
    '① 「図面差分チェッカー_v5.3.html」をダブルクリックして開く（Edge か Chrome）。トップに6種類の札が並びます。',
    '② 比べたいファイルの種類を選び、旧版（変更前）と新版（変更後）のファイルを選ぶか、枠の中に置く。',
    '③ 「比較する」を押す。違いの数と、違いの一覧・左右の比較が出ます。',
])
p('種類が分からないときは、トップの下の枠に2つのファイルをまとめて置いてください。中身を見て種類を選び、そのまま比較の画面に進みます（ファイル名に「旧」「新」などがあればその順に、なければ更新日時の古い方を旧版とします）。画面の上の切り替えから、いつでも別の種類に移れます。', after=6)

d.add_heading('3．結果の見方', level=1)
d.add_heading('共通', level=2)
bullets([
    '右側（Excel・PowerPointでは下側）の一覧から変更を選ぶと、その場所に移ります。「◀ 前の変更」「次の変更 ▶」か、キーボードの N（次）・P（前）でも順に見られます。',
    '確かめた変更には「確認済み」の印を付け、メモを書けます（例：改正どおり／要問い合わせ）。印を付けると次の変更に進みます。',
    '「変更箇所一覧を保存（CSV）」「差分レポートを保存（HTML）」で、確認済みの印とメモも一緒に保存できます。紙やPDFにしたいときは「レポートを印刷・PDFに保存」を押し、印刷の画面で「PDFに保存」を選びます。',
])
d.add_heading('図面（PDF）', level=2)
bullets([
    '一覧の「種類」で、変更の中身が分かります：追加・削除・変更・移動・色変更・線種・太さ・塗り・塗りの色・重ね描き（既存の線の上に線を書き足した）。',
    '「文字の変更一覧（CSV）」を押すと、文字の追加・削除・書き換え・位置の変更と、注記の追加・削除を1件1行で保存します（旧版の文字・新版の文字・場所のmm）。',
    '「差分レポートを保存（PDF）」で、一覧・全体図・変更箇所ごとの拡大図を1つのPDFにできます。',
    '「雲マーク付きPDFを保存（注釈）」で、新版のPDFの写しに、変更箇所を囲む赤い雲マークと番号を注釈として書き込みます。番号は画面の一覧・CSV・差分レポートと同じです。雲は変更箇所の外側に描くので、差分そのものは隠れません。元のファイルは変えません。注釈の一覧（コメント）には「No.1（追加）…」のように変更の中身も入ります。',
])
d.add_heading('比べる範囲の指定（図面）', level=2)
bullets([
    '「比べる範囲」で「囲んだ範囲だけ比べる」か「囲んだ範囲を除いて比べる（表題欄など）」を選び、「図の上で囲む」で旧版の図面をドラッグして囲みます（mm で入れることもできます）。範囲はすべてのページで同じ位置を使います。',
    '範囲の境目：線や塗りは、範囲の内側にかかる部分だけを変更として示します（「除く」ときは外側の部分だけ）。文字と注記は、変わった文字のまとまりの中心が範囲の中にあるかで決めます。変更箇所の枠は範囲の内側に収めます。',
    '位置合わせと照合は図面全体で行ってから範囲で切るので、境目で余計な変更は出ません。範囲を変えたときは「比較する」を押し直してください。',
])
d.add_heading('文章のPDF・Word', level=2)
bullets([
    '左が旧版、右が新版です。書き換えは、消えた文字が赤の取り消し線、増えた文字が青の下線で出ます。',
    '段落の追加は右だけ、削除は左だけに出ます。同じ段落が別の場所に動いたときは「移動」と出ます。',
    '変更のない段落は畳んであります。「変更のない段落 ○ 個」を押すと開きます。',
    '文章のPDFでは、選んだ段落の場所を下に原本のページで示します（オレンジの枠）。',
    'ヘッダー・フッター・ページ番号は自動で除いて比べます（Wordではヘッダー・フッター・脚注も比べます）。',
])
d.add_heading('スライドのPDF・PowerPoint', level=2)
bullets([
    '左の列にスライドの組み合わせが並びます（例：「旧3→新4」は、旧版の3枚目が新版では4枚目になったこと）。',
    'スライドのPDFでは、見た目が違う所をオレンジの枠で示します。「重ねて表示」にすると、旧版だけにあるもの＝赤、新版だけ＝青で分かります。',
    'PowerPointでは、図形の枠と文字の配置を目安の絵で示します（青＝追加、赤＝削除、オレンジ＝変更）。色やフォントまで確かめたいときは、両方をPDFに書き出して「スライドのPDF」で比べると確実です。',
])
d.add_heading('Excel', level=2)
bullets([
    '上のタブでシートを切り替えます。数字は、そのシートの変更の数です。',
    'オレンジのセルが値か数式の変わったセルです（取り消し線が旧の値）。青の行・列が追加、赤が削除、緑が移動した行です。',
    '行番号・列名の「4→5」は、旧版の4行目が新版では5行目になったことを表します。行がずれただけの数式（=C4*D4 → =C5*D5 など）は「同じ」とみなします。',
])

d.add_heading('4．気をつけること', level=1)
bullets([
    '比較結果は確認のお手伝いです。最後は必ず原本で確かめてください。',
    '書式（文字の色・太さ・フォント、セルの色・罫線）だけの変更は拾いません。',
    '紙をスキャンしたPDFは文字の情報がないため、「文章のPDF」では比べられません。「図面（PDF）」で見た目を比べてください。',
    '古い形式（.doc / .xls / .ppt）は読めません。それぞれのアプリで .docx / .xlsx / .pptx に保存し直してから選んでください。',
    '2段組み・表の多いPDFは、読む順番がずれて「書き換え」が多めに出ることがあります。',
    '図面（PDF）で、すでにある線とぴったり重なる位置に書き足した線は、PDFの中に線として残っていれば「重ね描き」として見つけます。ただし、CADがPDFを作るときに重なった線を1本にまとめた場合や、スキャン図面では見つけられません（旧版と新版の中身が同じになるため）。',
    '図面（PDF）で、線で描いた文字（文字を図形にしたもの）の変更は図形の変更として示します。「文字の変更一覧」には出ません。',
    '雲マーク付きPDFは新版に書き込むため、新版に無いページ（削除されたページ）には付きません。パスワードや保護の掛かったPDFには書き込めません。Adobe Acrobat・Bluebeamでの表示は確かめていません（ChromeのPDF表示と同じ部品（PDFium）、FirefoxのPDF表示と同じ部品（pdf.js）、popplerで表示を確認。Edgeでの表示も未確認）。',
    '比べる範囲の点線は、左右比較・重ね表示で示します。横に長い図面の折り返し表示には出ません。',
])
d.add_heading('5．配り方', level=1)
p('このHTMLファイル1つで動きます（約5MB、必要な部品はすべて中に入っています）。共有フォルダやメールで配れます。中身を直したときは、新しいファイルを配り直してください。', after=4)
d.save(out)

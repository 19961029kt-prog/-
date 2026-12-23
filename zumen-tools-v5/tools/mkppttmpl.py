# 版5.20 の確かめ：ひな形（レイアウト・マスター）だけを変えた架空のスライド（旧版・新版）を作る。中身はすべて架空。
# どの組も、スライドの中は1か所だけ書き換える（変更の数は1のはず）。ひな形の違いの1行が出るべきスライドの枚数を truth.json に書く。
# 使い方：python3 tools/mkppttmpl.py 出力フォルダ 種類
#   same＝ひな形は同じ／band＝マスターの帯の色／logo＝マスターのロゴの画像／move＝マスターのロゴの位置／ltext＝レイアウトの注記の文字
#   lbg＝レイアウトの背景の色／ownbg＝スライド自身の背景の色だけ（ひな形は同じ）／hidden＝マスターの帯の色を変えるが、全部のスライドが背景グラフィックを隠す
import sys, os, json
from pptx import Presentation
from pptx.util import Cm, Pt
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.dml.color import RGBColor
from PIL import Image, ImageDraw

out, var = sys.argv[1:3]; os.makedirs(out, exist_ok=True)
def logo(path, col):
    im = Image.new('RGB', (260, 90), col); d = ImageDraw.Draw(im); d.rectangle([5, 5, 254, 84], outline=(20, 33, 61), width=4); d.text((60, 35), 'LOGO (dummy)', fill=(20, 33, 61)); im.save(path)
logo(f'{out}/logo_a.png', (237, 174, 73)); logo(f'{out}/logo_b.png', (143, 163, 181))
N = 4
def build(new):
    ch = new
    prs = Presentation(); prs.slide_width, prs.slide_height = Cm(33.867), Cm(19.05)
    m = prs.slide_master; lay = prs.slide_layouts[5]
    tmp = prs.slides.add_slide(prs.slide_layouts[6])
    def move(sh, dest):
        el = sh._element; el.getparent().remove(el); dest.shapes._spTree.append(el)
    band = tmp.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, Cm(1.2)); band.fill.solid()
    band.fill.fore_color.rgb = RGBColor(0x00, 0x79, 0x8C) if (ch and var in ('band', 'hidden')) else RGBColor(0x1F, 0x3A, 0x5F); band.line.fill.background(); move(band, m)
    lg = f'{out}/logo_b.png' if (ch and var == 'logo') else f'{out}/logo_a.png'
    pic = tmp.shapes.add_picture(lg, Cm(29.2 if (ch and var == 'move') else 30.2), Cm(0.15), Cm(2.6), Cm(0.9))
    _, rid = m.part.get_or_add_image_part(lg); pic._element.blipFill.blip.rEmbed = rid; move(pic, m)
    ln = tmp.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Cm(1.5), Cm(17.6), Cm(32.3), Cm(17.6)); ln.line.color.rgb = RGBColor(0xD1, 0x49, 0x5B); ln.line.width = Pt(2); move(ln, lay)
    tb = tmp.shapes.add_textbox(Cm(1.5), Cm(17.8), Cm(24), Cm(0.8)); tb.text_frame.text = '架空の鉄道会社　設備課　※ひな形の注記' + ('（2027年版）' if (ch and var == 'ltext') else '（2026年版）')
    tb.text_frame.paragraphs[0].runs[0].font.size = Pt(12); move(tb, lay)
    if ch and var == 'lbg':
        bgf = lay.background.fill; bgf.solid(); bgf.fore_color.rgb = RGBColor(0xEE, 0xF2, 0xF6)
    sl = prs.slides._sldIdLst; prs.part.drop_rel(sl[0].rId); sl.remove(sl[0])
    for k in range(N):
        s = prs.slides.add_slide(lay); s.shapes.title.text = f'見本のスライド{k + 1}（架空）'
        b = s.shapes.add_textbox(Cm(2), Cm(5), Cm(28), Cm(6)); b.text_frame.text = '本文の例です（架空）。' + ('2027年度に始める。' if (k == 1 and new) else '2026年度に始める。')
        if var == 'hidden': s._element.set('showMasterSp', '0')
        if ch and var == 'ownbg' and k == 2: f = s.background.fill; f.solid(); f.fore_color.rgb = RGBColor(0xFF, 0xF4, 0xE0)
    prs.save(f'{out}/tmpl_{"new" if new else "old"}.pptx')
build(False); build(True)
exp = {'same': 0, 'band': N, 'logo': N, 'move': N, 'ltext': N, 'lbg': N, 'ownbg': 0, 'hidden': 0}[var]
json.dump({'var': var, 'expect_template_slides': exp, 'expect_items': 1}, open(f'{out}/truth.json', 'w'))
print(out, var, 'expect', exp)

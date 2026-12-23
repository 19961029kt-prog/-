# 版5.19：レイアウトとマスターに図を置いた架空のスライド（旧版・新版）を作る。中身はすべて架空。
# 4枚目は、マスターの図を出さないレイアウト（自分の図＝丸だけ）。
# マスター：上の帯（塗った四角）とロゴの画像。レイアウト（タイトルのみ）：下の線と注記の文字。3枚目は「背景グラフィックを表示しない」。
# 新版は、マスターの帯の色とレイアウトの注記の文字だけを変え、スライドの中は1か所だけ書き換える。
# 使い方：python3 tools/mkpptmaster.py 出力フォルダ ロゴのPNG
import sys
from pptx import Presentation
from pptx.util import Cm, Pt
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.dml.color import RGBColor

out, logo = sys.argv[1:3]
def build(new):
    prs = Presentation(); prs.slide_width, prs.slide_height = Cm(33.867), Cm(19.05)
    m = prs.slide_master; lay = prs.slide_layouts[5]
    tmp = prs.slides.add_slide(prs.slide_layouts[6])   # 作業用のスライドで図形を作り、マスター・レイアウトへ移す（python-pptx はマスターに直接足せない）
    def move(sh, dest):
        el = sh._element; el.getparent().remove(el); dest.shapes._spTree.append(el)
    band = tmp.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, Cm(1.2)); band.fill.solid()
    band.fill.fore_color.rgb = RGBColor(0x1F, 0x3A, 0x5F) if not new else RGBColor(0x00, 0x79, 0x8C); band.line.fill.background(); move(band, m)
    pic = tmp.shapes.add_picture(logo, Cm(30.2), Cm(0.15), Cm(2.6), Cm(0.9))
    _, rid = m.part.get_or_add_image_part(logo)
    pic._element.blipFill.blip.rEmbed = rid; move(pic, m)
    ln = tmp.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Cm(1.5), Cm(17.6), Cm(32.3), Cm(17.6)); ln.line.color.rgb = RGBColor(0xD1, 0x49, 0x5B); ln.line.width = Pt(2); move(ln, lay)
    tb = tmp.shapes.add_textbox(Cm(1.5), Cm(17.8), Cm(24), Cm(0.8)); tb.text_frame.text = '架空の鉄道会社　設備課　※レイアウトに置いた注記' + ('（改）' if new else '')
    tb.text_frame.paragraphs[0].runs[0].font.size = Pt(12); move(tb, lay)
    lay2 = prs.slide_layouts[0]; lay2._element.set('showMasterSp', '0')   # このレイアウトはマスターの図を出さない（自分の図だけ）
    st = tmp.shapes.add_shape(MSO_SHAPE.OVAL, Cm(29), Cm(15), Cm(3), Cm(3)); st.fill.solid(); st.fill.fore_color.rgb = RGBColor(0xED, 0xAE, 0x49); st.text = '印'; move(st, lay2)
    sl = prs.slides._sldIdLst; rid0 = sl[0].rId; prs.part.drop_rel(rid0); sl.remove(sl[0])
    for k, t in enumerate(['マスターとレイアウトの見本（架空）', '工程の見通し', '背景グラフィックを隠したスライド']):
        s = prs.slides.add_slide(lay); s.shapes.title.text = t
        b = s.shapes.add_textbox(Cm(2), Cm(5), Cm(28), Cm(6)); b.text_frame.text = '本文の例です（架空）。' + ('2027年度に始める。' if (k == 1 and new) else '2026年度に始める。' if k == 1 else '')
        if k == 2: s._element.set('showMasterSp', '0')
    s = prs.slides.add_slide(lay2); s.shapes.title.text = 'マスターの図を出さないレイアウト'
    prs.save(f'{out}/master_{"new" if new else "old"}.pptx')
build(False); build(True); print('ok')

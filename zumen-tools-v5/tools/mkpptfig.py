# 版5.18：PowerPointの画面の絵を確かめる架空のスライド（旧版・新版）を作る。中身はすべて架空。
# 使い方：python3 tools/mkpptfig.py 出力フォルダ EMFの絵 WMFの絵 PNGの絵
import sys, copy
from pptx import Presentation
from pptx.util import Cm, Pt
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.dml import MSO_THEME_COLOR
from pptx.dml.color import RGBColor
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.oxml.ns import qn
from lxml import etree

out, emf, wmf, png = sys.argv[1:5]

def arrow(conn, head=False):
    ln = conn.line._get_or_add_ln()
    for tag in (['a:headEnd'] if head else []) + ['a:tailEnd']:
        e = etree.SubElement(ln, qn(tag)); e.set('type', 'triangle')

def build(new):
    prs = Presentation(); prs.slide_width, prs.slide_height = Cm(33.867), Cm(19.05)
    blank = prs.slide_layouts[6]
    # 1枚目：基本の形・テーマの色・線・矢印
    s = prs.slides.add_slide(blank)
    t = s.shapes.add_textbox(Cm(1.5), Cm(0.8), Cm(30), Cm(1.6)); t.text_frame.text = '図形の見本（架空）'
    t.text_frame.paragraphs[0].runs[0].font.size = Pt(28); t.text_frame.paragraphs[0].runs[0].font.bold = True
    specs = [(MSO_SHAPE.RECTANGLE, '四角'), (MSO_SHAPE.ROUNDED_RECTANGLE, '角丸'), (MSO_SHAPE.OVAL, '楕円'), (MSO_SHAPE.ISOSCELES_TRIANGLE, '三角' if not new else '三角（改）'),
             (MSO_SHAPE.DIAMOND, 'ひし形'), (MSO_SHAPE.CHEVRON, '山形'), (MSO_SHAPE.RIGHT_ARROW, '右矢印'), (MSO_SHAPE.STAR_5_POINT, '星'), (MSO_SHAPE.CLOUD, '雲')]
    for k, (g, label) in enumerate(specs):
        x, y = Cm(1.5 + (k % 5) * 6.3), Cm(3.2 + (k // 5) * 4.4)
        sh = s.shapes.add_shape(g, x, y, Cm(5.2), Cm(3.4)); sh.text = label
        sh.fill.solid()
        if k % 3 == 0: sh.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_1; sh.fill.fore_color.brightness = 0.4
        elif k % 3 == 1: sh.fill.fore_color.rgb = RGBColor(0xED, 0xAE, 0x49)
        else: sh.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_2
        sh.line.color.rgb = RGBColor(0x14, 0x21, 0x3D); sh.line.width = Pt(1.5)
    # 線：まっすぐ（矢印）、カギ線（両端矢印）、破線
    c1 = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Cm(1.5), Cm(13.5), Cm(12), Cm(13.5)); c1.line.color.rgb = RGBColor(0xD1, 0x49, 0x5B); c1.line.width = Pt(3); arrow(c1)
    c2 = s.shapes.add_connector(MSO_CONNECTOR.ELBOW, Cm(13), Cm(12.5), Cm(20), Cm(16.5)); c2.line.color.rgb = RGBColor(0x30, 0x63, 0x8E); c2.line.width = Pt(2.25); arrow(c2, True)
    c3 = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Cm(21), Cm(13.5), Cm(32), Cm(13.5 if not new else 15.5)); c3.line.color.rgb = RGBColor(0x5C, 0x6B, 0x7A); c3.line.width = Pt(2)
    c3.line.dash_style = 4  # 破線
    # 自由な形
    ff = s.shapes.build_freeform(2, 16, scale=Cm(1)); ff.add_line_segments([(6, 15.5), (9, 16.5), (11, 18), (3, 18.5)]); f = ff.convert_to_shape(); f.fill.solid(); f.fill.fore_color.rgb = RGBColor(0x8F, 0xA3, 0xB5)
    # 2枚目：画像（EMF・WMF・切り抜き）、グループ、グラフ
    s2 = prs.slides.add_slide(blank)
    t = s2.shapes.add_textbox(Cm(1.5), Cm(0.8), Cm(30), Cm(1.6)); t.text_frame.text = '画像とグループの見本（架空）'
    t.text_frame.paragraphs[0].runs[0].font.size = Pt(28)
    s2.shapes.add_picture(emf, Cm(1.5), Cm(3), Cm(9), Cm(4.5))
    s2.shapes.add_picture(wmf, Cm(11.5), Cm(3), Cm(9), Cm(4.5))
    p = s2.shapes.add_picture(png, Cm(21.5), Cm(3), Cm(5), Cm(5))
    p.crop_left, p.crop_right = 0.25, 0.25 if not new else 0.5
    grp = s2.shapes.add_group_shape()
    a = grp.shapes.add_shape(MSO_SHAPE.RECTANGLE, Cm(2), Cm(10), Cm(6), Cm(3)); a.text = '機器室（架空）'; a.fill.solid(); a.fill.fore_color.rgb = RGBColor(0x1F, 0x3A, 0x5F)
    b = grp.shapes.add_shape(MSO_SHAPE.OVAL, Cm(9 if not new else 10), Cm(10), Cm(3), Cm(3)); b.text = '箱'; b.fill.solid(); b.fill.fore_color.rgb = RGBColor(0x00, 0x79, 0x8C)
    cc = grp.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Cm(8), Cm(11.5), Cm(9 if not new else 10), Cm(11.5)); cc.line.color.rgb = RGBColor(0x14, 0x21, 0x3D); cc.line.width = Pt(2)
    if new:
        n = grp.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Cm(2), Cm(14), Cm(10), Cm(1.6)); n.text = '追加した注記（架空）'
    cd = CategoryChartData(); cd.categories = ['2026', '2027', '2028']; cd.add_series('件数', (3, 5, 4 if not new else 6))
    s2.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Cm(19), Cm(10), Cm(12), Cm(7), cd)
    prs.save(f'{out}/図形見本_{"新版" if new else "旧版"}.pptx')

build(False); build(True)
print('ok')

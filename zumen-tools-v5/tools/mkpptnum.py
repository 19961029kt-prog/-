# 版5.18 の確かめ：スライド番号の入った架空のスライド（旧版・新版の .pptx と、LibreOffice で書き出した PDF）を作る。中身はすべて架空。
# 新版は途中に1枚足し、1枚消し、1か所だけ文字を書き換える。番号がずれただけのスライドは「変更なし」になるのが望ましい。
# 使い方：python3 tools/mkpptnum.py 出力フォルダ 種(数)
import sys, os, random, subprocess, json
from pptx import Presentation
from pptx.util import Cm, Pt
from lxml import etree
from pptx.oxml.ns import qn

out, seed = sys.argv[1], int(sys.argv[2]); R = random.Random(seed)
TOP = ['工事の目的', '対象の設備', '工程', '体制', '費用の見込み', '安全の取り組み', '試験の方法', '切替の手順', 'お願いしたいこと', '参考資料']
R.shuffle(TOP); n = R.randint(6, 8); TOP = TOP[:n]
ins_at, del_at, chg_at = R.randint(1, 2), R.randint(n - 3, n - 2), n - 1
SN = '''<p:sp xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:nvSpPr><p:cNvPr id="90" name="Slide Number"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" sz="quarter" idx="12"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="10800000" y="6408000"/><a:ext cx="900000" cy="300000"/></a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="r"/><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="ja-JP" sz="1200"/><a:t>NUM</a:t></a:fld></a:p></p:txBody></p:sp>'''

def build(new):
    prs = Presentation(); prs.slide_width, prs.slide_height = Cm(33.867), Cm(19.05)
    lay = prs.slide_layouts[5]   # タイトルのみ
    tops = TOP[:]
    if new:
        tops.insert(ins_at, '追加した説明（架空）')
    k = 0
    for i, t in enumerate(tops):
        if new and t == TOP[del_at]: continue
        k += 1
        s = prs.slides.add_slide(lay); s.shapes.title.text = t
        tb = s.shapes.add_textbox(Cm(2), Cm(5), Cm(28), Cm(8)); tf = tb.text_frame
        rr = random.Random(seed * 100 + (TOP.index(t) if t in TOP else 77))
        W = ['地上子', '継電器', '制御盤', '配線', '電源', '表示器', '検知器', '端子箱', '試験', '記録', '工程表', '予備品', '要員', '夜間作業', '切替', '監視', '照明', '標識']
        body = ['・'.join(rr.sample(W, 3)) + f'を{rr.choice(["見直す", "取り替える", "そろえる", "点検する"])}（{rr.randint(2, 60)}か所）。', f'{rr.choice(["2026年度", "2027年度", "2028年度"])}の{rr.choice(["上期", "下期"])}に{rr.choice(["始める", "終える", "決める"])}予定（架空）。', '詳しくは別紙をご覧ください。']
        if new and t == TOP[chg_at]: body[2] = '詳しくは別紙と工程表をご覧ください。'
        tf.text = body[0]
        for x in body[1:]: tf.add_paragraph().text = x
        s.shapes._spTree.append(etree.fromstring(SN.replace('NUM', str(k))))
        ft = s.shapes.add_textbox(Cm(1.5), Cm(17.8), Cm(20), Cm(0.8)); ft.text_frame.text = '架空の鉄道会社　設備課　※動作確認用の架空の資料'
        ft.text_frame.paragraphs[0].runs[0].font.size = Pt(12)
    name = f'slides_{"new" if new else "old"}'
    os.makedirs(out, exist_ok=True); prs.save(f'{out}/{name}.pptx')
    return k

a, b = build(False), build(True)
subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', out, f'{out}/slides_old.pptx', f'{out}/slides_new.pptx'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=240)
# 番号がずれただけのスライド：足した所から消した所の手前まで
shifted = sum(1 for i in range(len(TOP)) if ins_at <= i < del_at)
json.dump({'seed': seed, 'old': a, 'new': b, 'expect': {'added': 1, 'deleted': 1, 'text': 1, 'shifted': shifted}}, open(f'{out}/truth.json', 'w'), ensure_ascii=False)
print(out, a, b, 'shifted', shifted)

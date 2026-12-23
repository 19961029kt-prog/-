# 版5.24 の確かめ：スライドのPDF（PowerPoint で作って PDF にしたもの）の、追加・削除・入れ替えの組。中身はすべて架空。
# 使い方：python3 tools/mkslidepdf.py 出力フォルダ 種(数) 型
#   addswap＝3枚目の前に1枚足し、後ろの2枚を入れ替える／dup＝見出しが同じスライドが3枚あり、そのうち2枚を入れ替えて1枚の中身を変える
#   pic＝図だけのスライドを別の位置へ動かす／movechg＝1枚を別の位置へ動かし、その中の文を1つ書き換える
#   入れ替えた2枚は、どちらも「順番の入れ替え」と出てよい（正解の label の末尾の ? は、出ても出なくてもよい項目）
#   版5.25で足した型（どれもスライドの下にフッターの文字を入れる）：picadd＝絵だけのスライドが4枚ある資料に、絵だけのスライドを1枚足す／picswap＝絵だけのスライド2枚を入れ替える
#   picchg＝絵だけのスライド1枚の絵を描き替える／tmplrep＝同じひな形の報告スライドが並ぶ資料で、同じ位置の1枚を別の報告に替える
#   rewrite＝見出しはそのままで、1枚の中身を全部書き直す（同じスライドの書き換えのまま。スライドの削除と追加に分かれないこと）
#   samepos＝1枚消して、同じ位置に別の1枚を足す／none＝並べ替えない（文を2つ書き換えるだけ）
#   版5.26で足した型：para1＝ふつうの1枚の見出しと中身を全部言い換える／para2＝となり合うふつうの2枚の見出しと中身を全部言い換える
#   picmove＝絵だけのスライド1枚の絵の場所を大きく変える／picshrink＝絵だけのスライド1枚の絵を小さくして場所を変える
#   （どれも同じスライドのまま。para1・para2 は版5.27では削除と追加に分かれる＝既知の制限）
#   版5.30で足した型：titlechg＝1枚の見出しだけ別の言葉にする／half＝1枚の見出しと中身の半分を書き換える（どちらも同じスライドの書き換えのまま）
#   swapdiff＝同じ位置の1枚を、題材の違う別のスライドに替える（スライドの削除と追加）
#   版5.31で足した型（見出しと写真・図のスライドが交ざる資料。右上にロゴ）：
#     ptitle＝写真のスライドの見出しだけを替える／ppart＝見出しと写真の一部を替える／pfig＝図のスライドの見出しだけを替える（どれも同じスライド）
#     ptmpl＝同じ見出しのまま写真だけ替える（同じスライド。見た目の違い）
#     pboth＝写真も見出しも別のものに替える／pfigboth＝図も見出しも別のものに替える（スライドの削除と追加）
#     ptiny＝見出しだけのスライドの見出しを替える（同じスライド）／plogo＝ロゴと帯だけが共通の、別の文のスライドに替える（スライドの削除と追加）
import sys, os, random, json, subprocess, shutil
from pptx import Presentation
from pptx.util import Pt, Inches
from PIL import Image, ImageDraw
out, seed, kind = sys.argv[1], int(sys.argv[2]), sys.argv[3]; R = random.Random(seed); os.makedirs(out, exist_ok=True)
topics = ['駐輪場の見直し', '朝市の運営', '体育館の予約', '図書室の改装', '防災訓練', '花壇の手入れ', '回覧板の電子化', '夏祭りの準備', '公園の清掃', '集会所の鍵']
words = ['利用者', '当番', '費用', '時間帯', '場所', '連絡', '道具', '安全', '予約', '記録']
def body(k):
    return [f'{R.choice(words)}は{R.randint(2, 40)}件で、{R.choice(["先月より増えた", "前の年と同じ", "少し減った", "目標に届いた"])}。' for _ in range(R.randint(2, 4))]
n = R.randint(8, 11); names = R.sample(topics, min(n, len(topics)))
PK = kind in ('ptitle', 'ppart', 'pfig', 'ptmpl', 'pboth', 'pfigboth', 'ptiny', 'plogo')
FOOT = PK or kind in ('titlechg', 'half', 'swapdiff', 'picadd', 'picswap', 'picchg', 'tmplrep', 'rewrite', 'para1', 'para2', 'picmove', 'picshrink')
slides = [{'id': f's{k}', 'title': names[k % len(names)] if kind != 'dup' or k not in (3, 5, 7) else '進み具合のまとめ', 'lines': body(k), 'pic': False} for k in range(n)]
if kind == 'tmplrep':
    shops = ['北口', '南口', '東口', '西口', '駅前', '本町', '新町', '港']
    for k in range(1, n): slides[k]['title'] = f'{shops[k % len(shops)]}の売り場の報告'; slides[k]['lines'] = [f'来た人 {R.randint(300, 900)}人', f'売れた品 {R.randint(50, 300)}個', '先月より少し多い。']
if kind in ('picadd', 'picswap', 'picchg', 'picmove', 'picshrink'):
    for k in (2, 4, 6, 7): slides[k]['pic'] = True; slides[k]['title'] = ''; slides[k]['lines'] = []; slides[k]['color'] = (R.randint(0, 200), R.randint(0, 200), R.randint(0, 200)); slides[k]['shape'] = k
if kind == 'pic':
    for k in (2, 6): slides[k]['pic'] = True; slides[k]['title'] = ''; slides[k]['lines'] = []; slides[k]['color'] = (R.randint(0, 200), R.randint(0, 200), R.randint(0, 200)); slides[k]['shape'] = k
if PK:
    caps = ['川の朝', '工場の屋根', '駅前の広場', '畑の様子', '古い倉庫', '海辺の道', '橋の下', '山の上の池']
    for k in (2, 4, 6):
        slides[k].update(title=caps[k // 2], lines=[], photo=R.randint(1, 10 ** 6))
    for k in (3, 7):
        if k < n: slides[k].update(title=['売れた数', '来た人の数'][k // 4], lines=[], fig=[R.randint(2, 9) for _ in range(6)])
    slides[5].update(title='目次', lines=[])
new = [dict(s, lines=list(s['lines'])) for s in slides]
truth = []
def T(label, o='', nw=''): truth.append({'label': label, 'old': o, 'neu': nw})
def pos(lst, sid): return [x['id'] for x in lst].index(sid)
# 文の書き換え1つ（全部の型で）
k0 = 1; o = new[k0]['lines'][0]; new[k0]['lines'][0] = o.replace('件', '件ほど').replace('人', '人ほど', 1); T('文字の書き換え', o, new[k0]['lines'][0])
if kind == 'addswap':
    add = {'id': 'new', 'title': '新しい試み', 'lines': ['二つの班で一か月試した。', '待ち時間は半分になった。'], 'pic': False}
    new.insert(2, add); T('スライドの追加', '', '新しい試み')
    a, b = 5, 7; new[a], new[b] = new[b], new[a]; T('順番の入れ替え', '*', '*'); T('順番の入れ替え?', '*', '*')
elif kind == 'dup':
    ia, ib = pos(new, 's3'), pos(new, 's7'); new[ia], new[ib] = new[ib], new[ia]; T('順番の入れ替え', '*', '*'); T('順番の入れ替え?', '*', '*')
    x = new[pos(new, 's5')]; o = x['lines'][-1]; x['lines'][-1] = o.replace('件', '件ちょうど'); T('文字の書き換え', o, x['lines'][-1])
elif kind == 'pic':
    s = new.pop(pos(new, 's2')); new.insert(len(new) - 1, s); T('順番の入れ替え', '*', '*')
elif kind == 'movechg':
    s = new.pop(pos(new, 's4')); new.insert(1, s); o = s['lines'][0]; s['lines'][0] = o.replace('件', '件あまり'); T('順番の入れ替え', '*', '*'); T('文字の書き換え', o, s['lines'][0])
elif kind == 'samepos':
    k = 4; gone = new[k]; new[k] = {'id': 'rep', 'title': '近所の声', 'lines': ['音が気になる、が12人。', '続けてほしい、が30人。'], 'pic': False}
    T('スライドの削除', gone['title'], ''); T('スライドの追加', '', '近所の声')
elif kind == 'picadd':
    p = {'id': 'pnew', 'title': '', 'lines': [], 'pic': True, 'color': (30, 160, 90), 'shape': 9}; new.insert(5, p); T('スライドの追加', '', '')
elif kind == 'picswap':
    ia, ib = pos(new, 's4'), pos(new, 's7'); new[ia], new[ib] = new[ib], new[ia]; T('順番の入れ替え', '*', '*'); T('順番の入れ替え?', '*', '*')
elif kind == 'picchg':
    x = new[pos(new, 's4')]; new[pos(new, 's4')] = dict(x, color=(220, 40, 40), shape=12); T('見た目の違い', '', ''); T('見た目の違い?', '', '')
elif kind == 'tmplrep':
    k = 4; gone = new[k]; new[k] = {'id': 'rep', 'title': '屋上の売り場の報告', 'lines': [f'来た人 {R.randint(300, 900)}人', f'売れた品 {R.randint(50, 300)}個', '先月より少し多い。'], 'pic': False}
    T('スライドの削除', gone['title'], ''); T('スライドの追加', '', '屋上の売り場の報告')
elif kind == 'rewrite':
    x = new[4]; x['lines'] = ['ここは全部書き直した。', '道具は来月にそろえる。', '担当は三人にふやす。']
    for _ in range(8): T('文字の?', '*', '*')
elif kind in ('para1', 'para2'):
    alt = [('今の困りごと', ['朝の受付に列ができ、十五分ほど待つ人がいる。', '紙の名簿を手で数えている。']), ('これからの段取り', ['来月までに係を二つに分け、交代で受け持つ。', '名簿は表にして、だれでも見られるようにする。'])]
    for q, k in enumerate((4, 5) if kind == 'para2' else (4,)):
        x = new[k]; x['title'], x['lines'] = alt[q][0], list(alt[q][1])
    for _ in range(14): T('文字の?', '*', '*')
    T('見た目の違い?', '', ''); T('見た目の違い?', '', '')
elif kind == 'titlechg':
    x = new[4]; o = x['title']; x['title'] = '話し合いで決まったこと'; T('文字の書き換え', o, x['title'])
    T('見た目の違い?', '', '')
elif kind == 'half':
    x = new[4]; x['title'] = '決まったことと残り'; x['lines'] = ['ここは新しく書いた一文。'] + x['lines'][1:]
    for _ in range(6): T('文字の?', '*', '*')
    T('見た目の違い?', '', '')
elif kind == 'swapdiff':
    k = 4; gone = new[k]; new[k] = {'id': 'rep', 'title': '雨の日の段取り', 'lines': ['屋根のある場所に受付を移す。', '長靴を十足そろえて貸す。', '中止は朝七時に決める。'], 'pic': False}
    T('スライドの削除', gone['title'], ''); T('スライドの追加', '', '雨の日の段取り')
elif kind == 'ptitle':
    x = new[4]; o = x['title']; x['title'] = '夜明けの水ぎわ'; T('文字の', o, ''); T('文字の?', '', x['title']); T('見た目の違い?', '', '')
elif kind == 'ppart':
    x = new[4]; o = x['title']; x['title'] = '直したあとの様子'; x['part'] = True; T('文字の', o, ''); T('文字の?', '', x['title']); T('見た目の違い', '', ''); T('見た目の違い?', '', '')
elif kind == 'pfig':
    x = new[3]; o = x['title']; x['title'] = '月ごとの伸び'; T('文字の', o, ''); T('文字の?', '', x['title']); T('見た目の違い?', '', '')
elif kind == 'ptmpl':
    x = new[4]; x['photo'] = x['photo'] + 7; T('見た目の違い', '', ''); T('見た目の違い?', '', '')
elif kind == 'pboth':
    x = new[4]; gone = dict(x); new[4] = dict(x, id='rep', title='祭りの夜店', photo=x['photo'] + 99); T('スライドの削除', gone['title'], ''); T('スライドの追加', '', '祭りの夜店')
elif kind == 'pfigboth':
    x = new[3]; gone = dict(x); new[3] = dict(x, id='rep', title='休んだ人', fig=[R.randint(2, 9) for _ in range(4)], figc=(200, 90, 30)); T('スライドの削除', gone['title'], ''); T('スライドの追加', '', '休んだ人')
elif kind == 'ptiny':
    x = new[5]; o = x['title']; x['title'] = 'きょう話すこと'; T('文字の', o, ''); T('文字の?', '', x['title']); T('見た目の違い?', '', '')
elif kind == 'plogo':
    k = 0; gone = new[k]; new[k] = {'id': 'rep', 'title': '雨の日の段取り', 'lines': ['屋根のある場所に受付を移す。', '長靴を十足そろえて貸す。'], 'pic': False}
    T('スライドの削除', gone['title'], ''); T('スライドの追加', '', '雨の日の段取り')
elif kind in ('picmove', 'picshrink'):
    x = new[pos(new, 's4')]; new[pos(new, 's4')] = dict(x, place=((7.5, 3.6, 5, 2.8) if kind == 'picshrink' else (4.2, 2.2, 8.8, 4.9)))
    T('見た目の違い', '', ''); T('見た目の違い?', '', '')
elif kind == 'none':
    o = new[5]['lines'][0]; new[5]['lines'][0] = o.replace('件', '件まで'); T('文字の書き換え', o, new[5]['lines'][0])
def build(lst, base):
    prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    for s in lst:
        sl = prs.slides.add_slide(prs.slide_layouts[6])
        bar = sl.shapes.add_shape(1, 0, 0, prs.slide_width, Inches(0.35)); bar.fill.solid(); bar.line.fill.background()
        if FOOT:
            ft = sl.shapes.add_textbox(Inches(0.5), Inches(7.0), Inches(8), Inches(0.4)); ft.text_frame.text = 'みどり町　広報係　※試験用の架空の資料です'; ft.text_frame.paragraphs[0].runs[0].font.size = Pt(11)
        if PK:
            lg = sl.shapes.add_shape(9, Inches(12.2), Inches(0.5), Inches(0.7), Inches(0.7)); lg.fill.solid(); lg.line.fill.background()
        if s.get('photo'):
            RR = random.Random(s['photo']); im = Image.new('RGB', (800, 450)); d = ImageDraw.Draw(im)
            c0 = (RR.randint(40, 200), RR.randint(40, 200), RR.randint(40, 200))
            for yy in range(450): d.line([0, yy, 800, yy], fill=tuple(min(255, v + yy // 4) for v in c0))
            for _ in range(14):
                x0, y0 = RR.randint(-50, 750), RR.randint(-50, 400); r = RR.randint(30, 140); d.ellipse([x0, y0, x0 + r, y0 + r], fill=(RR.randint(0, 255), RR.randint(0, 255), RR.randint(0, 255)))
            if s.get('part'): d.rectangle([520, 60, 760, 260], fill=(250, 240, 30))
            pp = f'{out}/ph_{s["id"]}_{s["photo"]}{"p" if s.get("part") else ""}.png'; im.save(pp); sl.shapes.add_picture(pp, Inches(2.2), Inches(1.9), Inches(8.9), Inches(5.0))
        if s.get('fig'):
            im = Image.new('RGB', (800, 450), (255, 255, 255)); d = ImageDraw.Draw(im); c = s.get('figc', (40, 90, 170))
            d.line([50, 400, 760, 400], fill=(0, 0, 0), width=3); d.line([50, 400, 50, 30], fill=(0, 0, 0), width=3)
            for t, v in enumerate(s['fig']): d.rectangle([80 + t * 110, 400 - v * 38, 150 + t * 110, 400], fill=c)
            pp = f'{out}/fg_{s["id"]}_{len(s["fig"])}_{sum(s["fig"])}.png'; im.save(pp); sl.shapes.add_picture(pp, Inches(2.2), Inches(1.9), Inches(8.9), Inches(5.0))
        if s['pic']:
            im = Image.new('RGB', (800, 450), (250, 250, 250)); d = ImageDraw.Draw(im); c = s['color']
            for t in range(6): d.rectangle([60 + t * 110, 380 - (t + 2) * 35 - s['shape'] * 5, 140 + t * 110, 380], fill=c)
            p = f'{out}/pic_{s["id"]}.png'; im.save(p); pl = s.get('place', (2, 1, 9, 5.1)); sl.shapes.add_picture(p, Inches(pl[0]), Inches(pl[1]), Inches(pl[2]), Inches(pl[3])); continue
        tb = sl.shapes.add_textbox(Inches(0.7), Inches(0.7), Inches(12), Inches(1)); tb.text_frame.text = s['title']; tb.text_frame.paragraphs[0].runs[0].font.size = Pt(36)
        if not s['lines']: continue
        bd = sl.shapes.add_textbox(Inches(0.9), Inches(2.0), Inches(11.5), Inches(4.5)); tf = bd.text_frame
        for q, line in enumerate(s['lines']):
            para = tf.paragraphs[0] if q == 0 else tf.add_paragraph(); para.text = line; para.runs[0].font.size = Pt(24)
    prs.save(base + '.pptx'); d = base + '_lo'; os.makedirs(d, exist_ok=True)
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', d, base + '.pptx'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    shutil.move(os.path.join(d, os.path.basename(base) + '.pdf'), base + '.pdf'); os.rmdir(d)
build(slides, f'{out}/sl_old'); build(new, f'{out}/sl_new')
json.dump({'kind': kind, 'items': truth}, open(f'{out}/truth.json', 'w'), ensure_ascii=False)
print(out, kind, len(truth))

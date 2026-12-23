# 版5.24 の確かめ：スライドのPDF（PowerPoint で作って PDF にしたもの）の、追加・削除・入れ替えの組。中身はすべて架空。
# 使い方：python3 tools/mkslidepdf.py 出力フォルダ 種(数) 型
#   addswap＝3枚目の前に1枚足し、後ろの2枚を入れ替える／dup＝見出しが同じスライドが3枚あり、そのうち2枚を入れ替えて1枚の中身を変える
#   pic＝図だけのスライドを別の位置へ動かす／movechg＝1枚を別の位置へ動かし、その中の文を1つ書き換える
#   入れ替えた2枚は、どちらも「順番の入れ替え」と出てよい（正解の label の末尾の ? は、出ても出なくてもよい項目）
#   samepos＝1枚消して、同じ位置に別の1枚を足す／none＝並べ替えない（文を2つ書き換えるだけ）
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
slides = [{'id': f's{k}', 'title': names[k % len(names)] if kind != 'dup' or k not in (3, 5, 7) else '進み具合のまとめ', 'lines': body(k), 'pic': False} for k in range(n)]
if kind == 'pic':
    for k in (2, 6): slides[k]['pic'] = True; slides[k]['title'] = ''; slides[k]['lines'] = []; slides[k]['color'] = (R.randint(0, 200), R.randint(0, 200), R.randint(0, 200)); slides[k]['shape'] = k
new = [dict(s, lines=list(s['lines'])) for s in slides]
truth = []
def T(label, o='', nw=''): truth.append({'label': label, 'old': o, 'neu': nw})
def pos(lst, sid): return [x['id'] for x in lst].index(sid)
# 文の書き換え1つ（全部の型で）
k0 = 1; o = new[k0]['lines'][0]; new[k0]['lines'][0] = o.replace('件', '件ほど'); T('文字の書き換え', o, new[k0]['lines'][0])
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
elif kind == 'none':
    o = new[5]['lines'][0]; new[5]['lines'][0] = o.replace('件', '件まで'); T('文字の書き換え', o, new[5]['lines'][0])
def build(lst, base):
    prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
    for s in lst:
        sl = prs.slides.add_slide(prs.slide_layouts[6])
        bar = sl.shapes.add_shape(1, 0, 0, prs.slide_width, Inches(0.35)); bar.fill.solid(); bar.line.fill.background()
        if s['pic']:
            im = Image.new('RGB', (800, 450), (250, 250, 250)); d = ImageDraw.Draw(im); c = s['color']
            for t in range(6): d.rectangle([60 + t * 110, 380 - (t + 2) * 35 - s['shape'] * 5, 140 + t * 110, 380], fill=c)
            p = f'{out}/pic_{s["id"]}.png'; im.save(p); sl.shapes.add_picture(p, Inches(2), Inches(1), Inches(9), Inches(5.1)); continue
        tb = sl.shapes.add_textbox(Inches(0.7), Inches(0.7), Inches(12), Inches(1)); tb.text_frame.text = s['title']; tb.text_frame.paragraphs[0].runs[0].font.size = Pt(36)
        bd = sl.shapes.add_textbox(Inches(0.9), Inches(2.0), Inches(11.5), Inches(4.5)); tf = bd.text_frame
        for q, line in enumerate(s['lines']):
            para = tf.paragraphs[0] if q == 0 else tf.add_paragraph(); para.text = line; para.runs[0].font.size = Pt(24)
    prs.save(base + '.pptx'); d = base + '_lo'; os.makedirs(d, exist_ok=True)
    subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', d, base + '.pptx'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    shutil.move(os.path.join(d, os.path.basename(base) + '.pdf'), base + '.pdf'); os.rmdir(d)
build(slides, f'{out}/sl_old'); build(new, f'{out}/sl_new')
json.dump({'kind': kind, 'items': truth}, open(f'{out}/truth.json', 'w'), ensure_ascii=False)
print(out, kind, len(truth))

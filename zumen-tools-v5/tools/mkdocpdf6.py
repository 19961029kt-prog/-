# 版5.18 の確かめ用：架空の「仕様書」の旧版・新版を Word で作り、LibreOffice で PDF にする（中身はすべて架空）。
# 直すときに見ていない組を作るための道具。こうへいさんのテスト文書とは、語・数・段組み・字の大きさを変えてある。
# 入れるもの：表題＋発行者と日付の行、「第n条」の条文と番号つきの項（番号＋空き＋本文）、ページをまたぐ表（見出し行をくり返す）、
#   2段組みの用語の説明（語＋空き＋説明）、英数字まじりの本文、ページの頭の書き換え（除かれるはず）、太字だけの変更（出ないはず）
# 使い方：python3 tools/mkdocpdf6.py 出力フォルダ 種(数) [HANG=1 で用語の説明を「ぶら下げ」（2行目が説明の始まりから）にする]
import sys, os, random, subprocess, json
from docx import Document
from docx.shared import Pt, Mm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

out, seed = sys.argv[1], int(sys.argv[2])
HANG = os.environ.get('HANG') == '1'
R = random.Random(seed)
FS0 = R.choice([10, 10.5, 11])
FS = FS0; ORG = R.choice(['東浜鉄道株式会社　施設部', '北湾交通株式会社　電気課', '南陵電鉄株式会社　信号通信部'])
TITLE = R.choice(['連動装置改良工事　特記仕様書', '踏切制御装置更新工事　特記仕様書', '列車検知装置取替工事　特記仕様書'])
NOUN = ['継電器', '制御盤', '配線架', '電源装置', '表示器', '検知器', '端子箱', '中継器', '接地線', '試験端子']
VERB = ['点検する', '記録する', '交換する', '確認する', '調整する', '報告する']
STN = ['北浜', '東栄', '若松台', '新港', '丘の上', '川口', '中町', '桜木', '西原', '緑町', '本郷', '湊', '大橋', '上野原', '花園', '旭', '柳町', '浜田', '高台', '松が丘', '白石', '黒崎台', '入江', '岬', '平和台', '駅前', '南町', '北町', '山手', '鶴見台']

def sent(k):
    a, b = R.choice(NOUN), R.choice(NOUN)
    return f'{a}は、{b}の状態を{R.choice(["確かめたうえで", "記録したうえで", "照らし合わせて"])}{R.choice(VERB)}。' + (f'作業の範囲は、{R.randint(2, 40)}m以内とする。' if k % 2 else f'ATS-{R.choice("PSX")}形の場合も同じとする。')

MARK = {}
def build(new):
    R.seed(seed); R.random(); STN.sort(); R.shuffle(STN)   # 旧版と新版で同じ乱数の並び
    d = Document()
    st = d.styles['Normal']; st.font.size = Pt(FS); st.font.name = 'Noto Sans CJK JP'
    st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Noto Sans CJK JP')
    sec = d.sections[0]; sec.page_width, sec.page_height = Mm(210), Mm(297); sec.left_margin = sec.right_margin = Mm(R.choice([22, 25]))
    sec.header.paragraphs[0].text = f'{TITLE}（{"改2" if new else "改1"}）'; sec.header.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p = d.add_paragraph(); r = p.add_run(TITLE); r.bold = True; r.font.size = Pt(FS + 6); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for t in [ORG, ('2027年3月' if new else '2026年11月')]:
        p = d.add_paragraph(t); p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    d.add_paragraph('※この文書はソフトウェアの確認用に作った架空のものです。')
    truth = []
    n_art = R.randint(8, 10)
    for a in range(1, n_art + 1):
        h = d.add_paragraph(); h.add_run(f'第{a}条（{R.choice(["適用", "工事の範囲", "工期", "使用材料", "施工", "試験", "安全", "提出書類", "検査", "記録"])}）').bold = True
        items = [sent(a + k) for k in range(R.randint(2, 4))]
        if a == 2:   # 期間の書き換え
            items[0] = f'本工事の工期は、契約の日から{"2028年3月31日" if new else "2027年12月25日"}までとする。'
            if new or True: truth.append(('chg', '工期'))
        if a == 3 and new: items.insert(len(items), '受注者は、作業の前日までに作業計画を提出し、監督員の確認を受けるものとする。');
        if a == 3: truth.append(('ins', '作業計画')) if not new else None
        if a == 4 and not new: items.insert(len(items), '撤去した機器は、発注者の指定する場所へ運搬するものとする。')
        if a == 4 and not new: truth.append(('del', '撤去した機器'))
        if a == 5: items[0] = items[0].rstrip('。') + ('（夜間に限る）。' if new else '。'); truth.append(('chg', '夜間に限る')) if not new else None
        if a == 6 and new: items[-1] = items[-1]   # 太字だけの変更（下で）
        for k, t in enumerate(items):
            if k == 0:
                q = d.add_paragraph(t); q.paragraph_format.first_line_indent = Pt(FS)
                if a == 6 and new: [setattr(x, 'bold', True) for x in q.runs]
            else:
                q = d.add_paragraph(f'{k + 1}\t{t}'); pf = q.paragraph_format; pf.left_indent = Pt(FS * 2); pf.first_line_indent = Pt(-FS * 2)
                pf.tab_stops.add_tab_stop(Pt(FS * 2))
        if a == 4:   # 工事数量の表（ページをまたぐ。見出し行をくり返す）
            d.add_paragraph('工事数量は、次の表のとおりとする。')
            rows = [(s + '駅', R.randint(2, 16), R.randint(60, 900), '') for s in (STN + [x + '東' for x in STN])[:R.randint(40, 48)]]
            k1, k2, k3 = 5, 9, R.randint(30, 36)
            if new:
                rows[k1] = (rows[k1][0], rows[k1][1] + 2, rows[k1][2] + 40, '配線変更あり')
                rows.insert(k2, ('新' + STN[29] + '駅', 3, 120, ''))
                MARK['tbl3new'] = rows[k3 + 1][0]; del rows[k3 + 1]
            if new: MARK.update(tbl1=rows[k1][0], tbl2=rows[k2][0], tbl3=None)
            else: MARK['tbl3'] = rows[k3][0]
            truth += [('chg', 'tbl1'), ('ins', 'tbl2'), ('del', 'tbl3')] if not new else []
            tb = d.add_table(rows=1, cols=4); tb.style = 'Table Grid'
            for c, t in enumerate(['駅名', '機器（台）', 'ケーブル（m）', '備考']): tb.rows[0].cells[c].text = t
            trPr = tb.rows[0]._tr.get_or_add_trPr(); hdr = OxmlElement('w:tblHeader'); hdr.set(qn('w:val'), 'true'); trPr.append(hdr)
            for rw in rows:
                cs = tb.add_row().cells
                for c, v in enumerate(rw): cs[c].text = str(v)
            cs = tb.add_row().cells; cs[0].text = '合計'; cs[1].text = str(sum(r[1] for r in rows)); cs[2].text = f'{sum(r[2] for r in rows):,}'
            truth.append(('chg', '合計')) if not new else None
    # 2段組みの用語の説明（新しい節）
    s2 = d.add_section(WD_SECTION.NEW_PAGE)
    cols = s2._sectPr.xpath('./w:cols'); c = cols[0] if cols else OxmlElement('w:cols')
    c.set(qn('w:num'), '2'); c.set(qn('w:space'), str(int(R.choice([10, 12]) * 56.7)))
    if not cols: s2._sectPr.append(c)
    p = d.add_paragraph(); p.add_run('別紙　用語の説明').bold = True; p.runs[0].font.size = Pt(FS + 2)
    terms = [('連動', '信号機・転てつ器などを互いに関係づけて、安全に動かすしくみをいう。'), ('進路', '列車が進む道筋をいい、始まりと終わりの信号機で表す。'),
             ('鎖錠', '転てつ器が動かないように、電気的又は機械的に止めることをいう。'), ('軌道回路', 'レールに電流を流して、列車の在線を検知する回路をいう。'),
             ('信号電流', '軌道回路に流す電流をいい、商用周波数と異なる周波数を用いる。'), ('絶縁継目', '軌道回路の境で、レールどうしを電気的に分ける継目をいう。'),
             ('照査', '装置の動作が条件どおりかを確かめることをいう。'), ('予告', '列車の接近を前もって知らせることをいう。'),
             ('保守用車', '線路の保守に使う車両をいい、営業列車とは別に運転する。'), ('監視盤', '装置の状態をまとめて表示し、異常を知らせる盤をいう。'),
             ('取扱者', '装置の扱いについて所定の教育を修了した者をいう。'), ('試験成績書', '試験の結果をまとめ、受注者が提出する書類をいう。')]
    R.shuffle(terms)
    k_chg, k_ins, k_del = 2, 6, 9
    if new:
        MARK.update(term_chg=terms[k_chg][0], term_del=terms[k_del][0] if k_del < k_ins else terms[k_del + 1][0] if False else None)
        terms[k_chg] = (terms[k_chg][0], terms[k_chg][1].replace('をいう。', 'をいい、記録を残すものとする。'))
        terms.insert(k_ins, ('復帰', '故障などで止まった装置を、元の状態に戻すことをいう。'))
        MARK['term_del'] = terms[k_del + 1][0]; del terms[k_del + 1]
    for t, desc in terms:
        q = d.add_paragraph(); r = q.add_run(t); r.bold = True; q.add_run('\t' + desc)
        pf = q.paragraph_format; pf.tab_stops.add_tab_stop(Pt(FS * 6))
        if HANG: pf.left_indent = Pt(FS * 6); pf.first_line_indent = Pt(-FS * 6)
    d.add_paragraph('以上').alignment = WD_ALIGN_PARAGRAPH.RIGHT
    name = f'doc_{"new" if new else "old"}'
    os.makedirs(out, exist_ok=True); d.save(f'{out}/{name}.docx')
    return truth

t = build(False); build(True)
t = [('chg', '日付')] + t + [('chg', '用語の書き換え'), ('ins', '用語の追加'), ('del', '用語の削除')]
subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', out, f'{out}/doc_old.docx', f'{out}/doc_new.docx'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=240)
json.dump({'seed': seed, 'hang': HANG, 'mark': MARK, 'expect': [{'t': a, 'what': b} for a, b in t]}, open(f'{out}/truth.json', 'w'), ensure_ascii=False, indent=1)
print(out, len(t), 'changes')

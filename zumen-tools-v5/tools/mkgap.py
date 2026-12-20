# 有料ツールとのギャップ表・検証結果・重なる線の再検討を1つのExcelにまとめる（版5.4）
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter

import json, os, statistics
OUT = sys.argv[1]
DATA = sys.argv[2] if len(sys.argv) > 2 else None   # 版5.3の検証結果（bench.json・area.json・cloud_b.json・cloud_a.json・speed.json）
LD = lambda n: json.load(open(os.path.join(DATA, n), encoding='utf-8')) if DATA and os.path.exists(os.path.join(DATA, n)) else None
wb = Workbook()
thin = Side(style='thin', color='BBBBBB'); B = Border(left=thin, right=thin, top=thin, bottom=thin)
HF = PatternFill('solid', fgColor='1F4E79'); HFont = Font(bold=True, color='FFFFFF')
FILL = {'不足': PatternFill('solid', fgColor='FCE4D6'), '版5.2で対応': PatternFill('solid', fgColor='E2EFDA'), '版5.4で対応': PatternFill('solid', fgColor='A9D08E'), '版5.5で一部対応': PatternFill('solid', fgColor='FFE699'), '版5.6で対応（3つまで）': PatternFill('solid', fgColor='8FD19E'), '版5.7で一部対応': PatternFill('solid', fgColor='FFE699'), '版5.4で改善': PatternFill('solid', fgColor='FFF2CC'), '版5.3で対応': PatternFill('solid', fgColor='C6EFCE'), '同等': None, '強み': PatternFill('solid', fgColor='DDEBF7')}

def sheet(ws, head, rows, widths, judge_col=None):
    ws.append(head)
    for c in ws[1]: c.fill = HF; c.font = HFont; c.alignment = Alignment(wrap_text=True, vertical='center'); c.border = B
    for r in rows:
        ws.append(r)
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical='top'); c.border = B
        if judge_col is not None:
            f = FILL.get(row[judge_col].value)
            if f:
                for c in row: c.fill = f
    for i, w in enumerate(widths): ws.column_dimensions[get_column_letter(i + 1)].width = w
    ws.freeze_panes = 'C2'

# ---------- 1. ギャップ表 ----------
ws = wb.active; ws.title = 'ギャップ表'
head = ['観点', '項目', 'Bluebeam Revu（Compare Documents / Overlay Pages）', 'Adobe Acrobat（PDFを比較）', 'AutoCAD（DWG比較）', '図面差分チェッカー 版5.7', '判定', '差を埋める案・備考']
G = [
 ['検出精度', '線・図形の追加と削除', '○ 差分を雲マークで囲む（Compare Documents）', '○ 図形・画像の違いを検出', '○ 図形（オブジェクト）単位で検出', '○ 図形の線を0.1mm以下の間隔の点にして比較。ダミー26組で全検出', '同等', ''],
 ['検出精度', '色だけの変更', '要確認', '要確認（書式の変更は主に文字向け）', '要確認（プロパティ変更の扱い）', '○「色変更」として別の種類で表示（版5.0から）', '強み', '公開情報では他社の扱いを確認できず'],
 ['検出精度', '線の太さ・実線と破線の違い', '要確認', '要確認', '要確認（ByBlock・ByLayerの入れ子の変更は検出されないと公式に記載）', '○「線種・太さ」として表示（版5.1から）', '強み', ''],
 ['検出精度', '塗りの色・塗りの追加・ハッチングの変更', '要確認', '要確認', '○ ハッチも図形として比較（詳細は要確認）', '○ 版5.2で対応。塗りの中にも約1mm間隔で点を置いて比較し「塗り」「塗りの色」と表示。ハッチは間隔の変更を検出', '版5.2で対応', '版5.1では塗りの色変更・塗りの追加を見落としていた'],
 ['検出精度', '既存の線にぴったり重ねた線の追加', '要確認（見た目の比較では見えない変更は拾えないと推定）', '要確認（同上）', '○ 図形単位なので重なった図形も別の図形として出ると推定（要確認）', '○ 版5.2で対応（同じ色の重ね描き・別の色を重ねた場合）。一部は検出できない（「重なる線の再検討」シート）', '版5.2で対応', 'PDFの作り方によっては原理的に見えない'],
 ['検出精度', '文字の追加・削除・書き換え', '○（文字単位の扱いは要確認）', '○ 文字の差分が得意。置換・挿入・削除の要約あり', '○ 文字の図形として検出', '○ 1文字単位で検出し「旧→新」を表示。版5.2で1件1行の一覧（CSV）を追加', '版5.2で対応', '一覧化はAcrobatの要約に相当'],
 ['検出精度', '線で描いた文字（アウトライン化した文字）', '○ 図形として検出（推定）', '○ 図形として検出（推定）', '○ 図形として検出', '○ 図形の変更として検出。ただし文字としては読めないので文字の一覧には出ない', '同等', '読み取り（OCR）は今後の候補'],
 ['検出精度', 'スキャン図面（紙の図面）', '○ Compare Documentsはスキャンにも対応（Overlay Pagesは非対応）', '要確認', '× DWGのみ', '○ 画像として比較（傾き・ずれを補正）', '同等', ''],
 ['検出精度', '位置合わせ', '○ ページ・自動・手動3点・範囲選択', '要確認', '－ 同じ座標で比較', '○ 自動（ずれ・回転・A3↔A4の縮尺違いも補正）。版5.4で手動の基準点（2〜3組をだいたいでクリック、周りの図形で細かく合わせる）に対応', '版5.4で対応', '自動が外れるダミー7組（10°回転・同じ紙で75%・一部を2倍に拡大・縦向き など）で、自動は4組で外れ、手動は7組すべて検出・誤検出0（「手動位置合わせの検証」シート）。実図面での効き目は未確認'],
 ['検出精度', '比べる範囲を絞る（表題欄を除くなど）', '○ Select Window', '○ 比較対象の種類を絞るフィルター（範囲指定は要確認）', '要確認', '○ 版5.3で対応。「囲んだ範囲だけ」「囲んだ範囲を除く」を図の上で囲むかmmで指定。境目の線・塗りは内側の部分だけ、文字は中心で判定', '版5.3で対応', '範囲は全ページ同じ位置。ページごとに変える機能は無い'],
 ['検出精度', 'ページの追加・削除・順番の入れ替え', '要確認', '○（要確認）', '－ 1図面単位', '○ ページを自動で対応付け、追加・削除も表示', '同等', ''],
 ['対応形式', 'PDF図面', '○', '○', '× DWG同士のみ', '○', '同等', ''],
 ['対応形式', 'DXF（CADデータそのもの）', '× PDFにして比較', '× PDFにして比較', '○ DWG比較（モデル空間）', '△ 版5.5でDXFに対応（モデル空間を図面に描き直して比べる。レイヤの色・線種・太さ・ブロック・文字・ハッチ・寸法も）', '版5.5で一部対応', 'ダミーDXF 24組で全検出・誤検出0（「DXFの検証」シート）。実図面のDXFでは未確認'],
 ['対応形式', 'DWGの直接読み込み', '× PDFにして比較', '× PDFにして比較', '○ DWGのみ', '× 読めない。当面は「CADでDXFに保存し直してから使う」運用（2026-12-20 承認）。DWGを選ぶと手順を案内', '不足', '閉じずに残す。業務で使えると確かめられた無料の直接の読み込み手段は、まだ無い（「DXF・DWGでできること」シート）'],
 ['対応形式', 'ペーパー空間（レイアウト）の比較', '－ PDFにした結果を比較', '－ PDFにした結果を比較', '要確認', '△ 版5.7でDXFのレイアウトを1枚ずつのページとして比べる（図枠・表題欄＋ビューポートの中のモデル空間を縮尺どおりに切り抜き、ビューポートで凍結したレイヤも反映）。回転・3Dの向きのビューポートとR12形式のビューポートは描かず、種類と件数を画面に出す', '版5.7で一部対応', '閉じずに残す。ダミー12組で全検出・誤検出0（「ペーパー空間の検証」シート）だが、実図面のレイアウトでは未確認。印刷の設定（用紙・ペン設定）は使わない'],
 ['対応形式', 'Word・Excel・PowerPoint', '× PDFにして比較（要確認）', '要確認（PDFにしてから比較が基本）', '×', '○ そのまま比較（版5.0から）。PowerPointは目安の絵', '強み', '旧形式（.doc/.xls/.ppt）は保存し直しが必要'],
 ['対応形式', '3つ以上のファイルを重ねる', '○ Overlay Pagesは2つ以上を色分けで重ねる', '× 2つまで（要確認）', '× 2つまで', '△ 版5.6で3つまで。1回目・2回目の改訂を切り替えて見る＋どの版に線があるかで7色に分けた重ね図、2回とも変わった所の一覧', '版5.6で対応（3つまで）', 'ダミー8組（PDF7・DXF1）で全検出・誤検出0、重ね図の色も正しい（「3版の重ね合わせの検証」シート）。4つ以上は不可。実図面では未確認'],
 ['処理速度', '速さ', '公開の数値なし（要確認）', '公開の数値なし（要確認）', '公開の数値なし（要確認）', 'A3のダミーで約4〜6秒。A1に2万本の重い図面は、3回の中央値で版5.3の81.1秒→版5.4の32.6秒（約6割短縮）。全体が0.1mmずれた最も遅い場合は89.6秒→73.2秒（約2割短縮）（「速さの測定（版5.4）」シート。試験環境で計測、実ブラウザは未確認）', '版5.4で改善', '他社の公開の数値が無く、比べられないため未完了のまま。変わっていない線の並びを先に見分ける方法なので、全体がずれた図面では短縮の幅が小さい'],
 ['結果の見やすさ', '差分箇所の拡大', '○ 一覧から選ぶと拡大', '○', '○ 矢印で次の変更へ移り拡大', '○ 原寸の拡大図、N・Pキーで前後へ', '同等', ''],
 ['結果の見やすさ', '同期ズーム・並べて表示', '○ 並べて表示（同期は要確認）', '○ 並べて表示・1ページ表示（同期スクロールは要確認）', '○ 1画面で色分け', '○ 同じ位置・同じ倍率で並べる、十字線つき', '同等', ''],
 ['結果の見やすさ', '重ねて色分け', '○ Overlay Pages', '要確認', '○ 共通は灰、違いは赤・緑', '○ 重ね表示（削除・追加・色変更を色分け）', '同等', ''],
 ['結果の見やすさ', '一覧と座標の連携', '○ Markups Listから該当箇所へ', '○ 変更の要約から該当箇所へ', '○ 変更セットを順に表示', '○ 一覧を押すとその場所へ。CSVにmm単位の座標', '同等', ''],
 ['実務の使いやすさ', '比較レポートの出力', '○ 差分を雲マークで書き込んだPDF', '○ 比較結果の文書と要約', '○ スナップショットの出力', '○ 差分レポートPDF（一覧・全体図・図形のままの拡大図）と変更箇所CSV。版5.2で文字の変更一覧CSV、版5.3で雲マーク付き注釈PDFを追加', '同等', ''],
 ['実務の使いやすさ', '雲マークなど編集できる注釈としてPDFに書き込む', '○', '要確認', '○ リビジョン雲として図面に取り込める', '○ 版5.3で対応。新版の写しに雲マーク（雲形のSquare注釈）と番号札（FreeText注釈）を書き込む。番号は一覧と同じ、雲は差分の外側', '版5.3で対応', 'Acrobat・Bluebeam・Edgeでの表示は要確認（PDFium・pdf.js・popplerで確認済み）'],
 ['実務の使いやすさ', '確認済みの印・メモ', '○ マークアップの状態管理', '要確認', '要確認', '○ 変更箇所ごとに確認済み・メモ、CSVとレポートに反映', '同等', ''],
 ['実務の使いやすさ', '導入と費用', '有料（サブスクリプション）', '有料（Acrobat Pro）', '有料（AutoCAD）', '無料。1ファイルのHTML、インストール不要', '強み', ''],
 ['実務の使いやすさ', '図面を外に出さずに使えるか', 'デスクトップ版は手元で処理（要確認）', 'デスクトップ版は手元で処理（要確認）', '手元で処理', '○ 通信なしで手元のブラウザだけで動く', '強み', ''],
 ['実務の使いやすさ', '動作確認', '製品として保証', '製品として保証', '製品として保証', '△ Edge・Chromeでの画面確認はこうへいさんの確認待ち', '不足', ''],
]
sheet(ws, head, G, [12, 24, 30, 30, 30, 42, 12, 34], judge_col=6)

# ---------- 2. 検証結果 ----------
NAMES = ['same', 'line_add', 'symbol_del', 'text_25', 'text_15', 'color', 'move_03', 'move_05', 'move_10', 'group_move', 'overlap', 'overlap_color', 'long', 'scale', 'reorder',
         'shift_01', 'shift_5', 'thick', 'dash', 'vectext', 'scan', 'fill_color', 'fill_add', 'hatch', 'text_adddel', 'heavy']
ws2 = wb.create_sheet('検証結果（26組）')
head2 = ['検証の内容（ダミー図面）', '正解の変更', '版5.1で検出', '版5.2で検出', '版5.2の誤検出', '版5.2での表示', '版5.2で新たに追加した検証']
R = [
 ['変更なし（作り直しただけ）', 0, 0, 0, 0, '変更なし', ''],
 ['線を1本追加（60mm）', 1, 1, 1, 0, '追加', ''],
 ['記号（信号機）を1つ削除', 1, 1, 1, 0, '削除', ''],
 ['2.5mmの文字の1文字書き換え（8k427→8k437）', 1, 1, 1, 0, '「地上子 8k427」→「地上子 8k437」、文字の一覧に1件', ''],
 ['1.5mmの極小文字の1文字書き換え', 1, 1, 1, 0, '「測点 No.128」→「測点 No.129」、文字の一覧に1件', ''],
 ['線の色だけ変更（黒→赤）', 1, 1, 1, 0, '色変更', ''],
 ['四角を0.3mm 右へ移動', 1, 1, 1, 0, '移動', ''],
 ['四角を0.5mm 右へ移動', 1, 1, 1, 0, '移動', ''],
 ['四角を1.0mm 右へ移動', 1, 1, 1, 0, '移動', ''],
 ['記号のまとまりを80mm移動', 2, 2, 2, 0, '移動元・移動先', ''],
 ['既存の線にぴったり重なる線を追加（同じ色）', 1, 0, 1, 0, '重ね描き', '○（版5.1では正解0として扱っていた）'],
 ['既存の黒い線の上に赤い線を重ねて追加', 1, 0, 1, 0, '重ね描き', '○'],
 ['長さ5mの図面の右端に文字を追加', 1, 1, 1, 0, '追加', ''],
 ['A3の旧版、A4に縮小した新版で線を1本追加', 1, 1, 1, 0, '追加', ''],
 ['3ページの順番入れ替え（2,1,3）＋第3葉に線を追加', 1, 1, 1, 0, '追加', ''],
 ['全体が0.1mmずれただけ（出し直し）', 0, 0, 0, 0, '変更なし', ''],
 ['全体が5mmずれた上で線を1本追加', 1, 1, 1, 0, '追加', ''],
 ['線の太さだけ変更（0.35→0.7mm）', 1, 1, 1, 0, '線種・太さ', ''],
 ['実線を破線に変更', 1, 1, 1, 0, '線種・太さ', ''],
 ['線で描いた数字の1文字書き換え（427→437）', 1, 1, 1, 0, '変更（図形として）', ''],
 ['スキャン図面（ノイズ・0.3°傾き・1mmずれ）で線を1本追加', 1, 1, 1, 0, '追加', ''],
 ['塗りの色だけ変更（灰→赤）', 1, 0, 1, 0, '色変更（塗りの変更）', '○'],
 ['枠の中を塗りつぶした（塗りの追加）', 1, 0, 1, 0, '塗り', '○'],
 ['ハッチングの間隔を変更（3mm→2mm）', 1, 1, 1, 0, '変更（枠はハッチの範囲内に収まるよう改善）', '○'],
 ['文字の削除1か所と追加1か所（離れた場所）', 2, 2, 2, 0, '文字削除・文字追加、文字の一覧に2件', '○'],
 ['A1に2万本の太線・破線（重い図面）で線を1本追加', 1, 1, 1, 0, '追加（処理時間：版5.1 約66〜77秒、版5.2 約76〜97秒）', ''],
]
BJ = {r['name']: r for r in (LD('bench.json') or [])}
if BJ:   # 版5.3（範囲の指定なし）の結果を右に足す
    head2 += ['版5.3で検出', '版5.3の誤検出', '版5.3の比較時間（秒）']
    R = [r + [BJ[n]['hit'], BJ[n]['fp'], round(BJ[n]['ms'] / 1000, 1)] for r, n in zip(R, NAMES)]
sheet(ws2, head2, R, [44, 10, 11, 11, 12, 40, 22, 11, 12, 14])
n = len(R); tot = sum(r[1] for r in R); h51 = sum(r[2] for r in R); h52 = sum(r[3] for r in R)
ws2.append([f'合計（{n}組）', tot, h51, h52, 0, '', ''] + ([sum(r[7] for r in R), sum(r[8] for r in R), ''] if BJ else []))
for c in ws2[ws2.max_row]: c.font = Font(bold=True); c.border = B
ws2.append(['※ 試験環境（jsdom＋node-canvas）で、答えの分かっている自作ダミー図面を比べて採点。旧版・新版の変更箇所CSVの枠が正解の位置と重なれば検出、どの正解とも重ならない枠を誤検出として数えた。本物のブラウザでの確認ではない。'])

# ---------- 3. 重なる線の再検討 ----------
ws3 = wb.create_sheet('重なる線の再検討')
head3 = ['場合', '版5.2で検出できるか', '理由・仕組み']
O = [
 ['同じ線を同じ色でもう1本重ねて描いた', '○ 検出できる', 'PDFの中では線が2本ある。同じ場所の線の点の数が旧版のほぼ倍（1.7倍以上）になったことで見分ける'],
 ['黒い線の上に赤い線を重ねた（見た目は赤に変わる）', '○ 検出できる', '同じ場所に旧版の色の線が残ったまま、旧版に無い色の線が増えたことで見分ける'],
 ['重ねた線が既存の線より短い・一部だけ重なる', '○ 検出できる見込み（ダミーで確かめたのは長さ約40mmの線）', '重なった部分だけ点の数が増える仕組みなので一部でも拾える。ただし、ごく短いもの（1mm未満程度）は線の端の小さな違いと同じ扱いで除かれる'],
 ['線を重ねる代わりに既存の線を描き直した（PDFの中で1本のまま）', '× 検出できない', '旧版と新版で中身が全く同じになるため、どの方法でも違いが無い'],
 ['CADがPDFを作るときに重なった線を1本にまとめた', '× 検出できない', '同上。PDFに出た時点で重ねた線の情報が消えている'],
 ['スキャン図面（紙）で線を重ねた', '× 検出できない', '画像では重なった線は1本の線と同じ見た目になる'],
 ['文字を同じ位置に重ねて書いた', '△ 文字の数が増えれば文字の追加として出ることがある', '文字は1文字1点で比べるため、同じ文字が同じ位置に重なると一致して見えることがある'],
 ['結論', '「重なる線の追加は見つからない」は既知の限界から外せた（PDFの中に線として残る場合）', 'PDFの作り方で消える場合は原理的に見つけられないので、使い方PDFにはその条件を残した'],
]
sheet(ws3, head3, O, [40, 30, 70])

# ---------- 範囲指定の検証（版5.3） ----------
AJ = LD('area.json')
if AJ:
    ws5 = wb.create_sheet('範囲指定の検証')
    MODE = {'in': '範囲だけ', 'out': '範囲を除く'}
    rows = [[r['desc'], (MODE[r['area']['mode']] + f"（{r['area']['x']},{r['area']['y']} から {r['area']['w']}×{r['area']['h']}mm）" + ('・ドラッグで指定' if r['area'].get('drag') else '')) if r.get('area') else '指定なし',
             r['truth'], r['hit'], r['fp'], r.get('outside', 0) + r.get('forbid', 0), ' / '.join(f"{x['kind']}（{x['x']},{x['y']}）{x['note'] or ''}" for x in r['rep'])] for r in AJ]
    sheet(ws5, ['検証の内容（ダミー図面）', '比べる範囲（mm、左上から）', '正解の変更', '検出', '誤検出', '範囲外の検出', '出た変更箇所（種別・位置mm・内容）'], rows, [40, 34, 10, 8, 8, 12, 70])
    ws5.append([f'合計（{len(AJ)}組）', '', sum(r['truth'] for r in AJ), sum(r['hit'] for r in AJ), sum(r['fp'] for r in AJ), sum(r.get('outside', 0) + r.get('forbid', 0) for r in AJ), ''])
    for c in ws5[ws5.max_row]: c.font = Font(bold=True); c.border = B
    for t in ['範囲外の検出：「範囲だけ」は変更箇所の枠が範囲から0.5mmを超えてはみ出したもの、「範囲を除く」は枠の中心が除いた範囲の中にあるもの、ほかに「出してはいけない場所」（境目のすぐ外の文字）に重なった枠を数えた。',
              '境目の扱い：線・塗りは範囲の内側にかかる部分だけを示す。文字・注記は変わった文字のまとまりの中心で判定。位置合わせと照合はページ全体で行ってから範囲で切る。変更箇所の枠は範囲の内側に収める。']:
        ws5.append([t])

# ---------- 注釈PDFの検証（版5.3） ----------
CB, CA = LD('cloud_b.json') or [], LD('cloud_a.json') or []
if CB or CA:
    ws6 = wb.create_sheet('注釈PDFの検証')
    rows = []
    for grp, L in (('従来の組', CB), ('範囲の組', CA)):
        for r in L:
            rows.append([grp, r['case'], r['clouds'], r['numbers_match'], r['box_inside_cloud'], r['tag_over_box'], r['px_changed_inside_boxes'],
                         'はい' if r['page_content_same'] else 'いいえ', 'はい' if r['src_unchanged'] else 'いいえ', '開けた' if r['poppler_open'] else '開けない', r['pdfjs'], r['export_ms']])
    sheet(ws6, ['組', 'ダミー', '雲の数', '番号の対応（雲の注釈とCSVの同じ番号の行が一致）', '差分の枠が雲の内側', '番号札が差分の枠に重なった数', '差分の枠の中で変わった画素（PDFiumで元と描き比べ）',
                'ページの中身・用紙・向きが元と同じ', '元のファイルが変わっていない', 'poppler で開けた', 'pdf.js（注釈の数と描けた注釈）', '書き出し時間（ミリ秒）'], rows, [10, 14, 8, 16, 12, 12, 16, 14, 12, 12, 34, 12])
    allr = CB + CA
    ws6.append(['合計', f'{len(allr)}ファイル', sum(r['clouds'] for r in allr), '', '', sum(r['tag_over_box'] for r in allr), sum(r['px_changed_inside_boxes'] for r in allr), '', '', '', '', ''])
    for c in ws6[ws6.max_row]: c.font = Font(bold=True); c.border = B
    for t in ['変更の無い組（変更なし・0.1mmずれ・境目の0.1mmずれ・スキャンで変更を除いた組）は雲を書き込む所が無いので対象外。',
              '確かめたリーダー：PDFium（ChromeのPDF表示と同じ部品）で描画、poppler（pdftoppm）で描画、pdf.js（FirefoxのPDF表示と同じ部品）で注釈の読み込みと描画命令。Adobe Acrobat・Bluebeam・Edgeでの表示は未確認（要確認）。',
              '注釈の形式：雲＝Square注釈（雲形の指定 BE /S /C と、雲形の見た目を書き込み）、番号札＝FreeText注釈（雲の注釈とグループ化）。注釈の一覧には「No.1（追加）…」の形で内容が入る。']:
        ws6.append([t])

# ---------- 速さの測定（版5.3） ----------
MJ = LD('manual.json')
if MJ:
    ws8 = wb.create_sheet('手動位置合わせの検証')
    sheet(ws8, MJ['head'], MJ['rows'], [12, 40, 14, 10, 12, 10, 12, 10, 46, 40, 12])
ALLJ = LD('all.json')
if ALLJ:
    ws9 = wb.create_sheet('全組の再確認（版5.7）')
    sheet(ws9, ['組', 'ダミー', '検証の内容', '正解の変更', '検出', '誤検出', '範囲外の検出', '比較時間（秒）'], ALLJ, [14, 16, 50, 10, 8, 8, 12, 12])
    ws9.append(['合計', f'{len(ALLJ)}組', '', sum(r[3] for r in ALLJ), sum(r[4] for r in ALLJ), sum(r[5] for r in ALLJ), sum(r[6] or 0 for r in ALLJ), ''])
    for c in ws9[ws9.max_row]: c.font = Font(bold=True); c.border = B
M2 = LD('manual2.json')
if M2:
    wsm = wb.create_sheet('手動位置合わせ（自動で合わない組）')
    sheet(wsm, M2['head'], M2['rows'], [12, 40, 30, 10, 12, 10, 26, 12, 10, 46, 40, 12])
PSJ = LD('paper.json')
if PSJ:
    wsp = wb.create_sheet('ペーパー空間の検証')
    sheet(wsp, ['ダミー', '検証の内容', '正解の変更', '検出', '誤検出', '比較時間（秒）', '表示（文字の変更など）'], PSJ, [14, 60, 10, 8, 8, 12, 50])
    wsp.append(['合計', f'{len(PSJ)}組', sum(r[2] for r in PSJ), sum(r[3] for r in PSJ), sum(r[4] for r in PSJ), '', ''])
    for c in wsp[wsp.max_row]: c.font = Font(bold=True); c.border = B
T3 = LD('three.json')
if T3:
    wst = wb.create_sheet('3版の重ね合わせの検証')
    sheet(wst, ['ダミー', '検証の内容', '正解（1回目）', '検出（1回目）', '誤検出（1回目）', '正解（2回目）', '検出（2回目）', '誤検出（2回目）', '重ね図の色の確認', '2回とも変わった所（期待）', '比較時間（秒）'], T3, [12, 50, 10, 10, 10, 10, 10, 10, 14, 18, 12])
    wst.append(['合計', f'{len(T3)}組', sum(r[2] for r in T3), sum(r[3] for r in T3), sum(r[4] for r in T3), sum(r[5] for r in T3), sum(r[6] for r in T3), sum(r[7] for r in T3), '', '', ''])
    for c in wst[wst.max_row]: c.font = Font(bold=True); c.border = B
DX = LD('dxf.json')
if DX:
    wsd = wb.create_sheet('DXFの検証')
    sheet(wsd, ['ダミー', '検証の内容', '正解の変更', '検出', '誤検出', '比較時間（秒）', '表示（文字の変更など）'], DX, [14, 54, 10, 8, 8, 12, 50])
    wsd.append(['合計', f'{len(DX)}組', sum(r[2] for r in DX), sum(r[3] for r in DX), sum(r[4] for r in DX), '', ''])
    for c in wsd[wsd.max_row]: c.font = Font(bold=True); c.border = B
CAN = [
 ['DXF', '線・ポリライン（円弧の部分も）・円・円弧・楕円・スプライン', '○ 読む', '形や位置の変更、追加・削除'],
 ['DXF', '文字（TEXT・MTEXT）、ブロックの属性', '○ 読む', '文字の書き換え（「文字の変更一覧」にも出る）。字形は持たない書体で描くので見た目はCADと少し違う'],
 ['DXF', 'ブロック（入れ子・配列）、寸法', '○ 読む', 'ブロックの定義を変えると、使っている所すべてが変更として出る'],
 ['DXF', 'ハッチング（塗りつぶし・模様）、SOLID', '○ 読む', '塗りの追加・模様の間隔の変更'],
 ['DXF', '色（図形・レイヤ・ブロック）、線種、線の太さ', '○ 図面の設定どおり', 'レイヤの色を変えると、そのレイヤの図形が色の変更として出る'],
 ['DXF', '非表示・凍結のレイヤ', '○ 描かない', 'レイヤを非表示にすると、その図形は削除として出る'],
 ['DXF', '文字コード', '○ UTF-8（AutoCAD 2007以降）と Shift_JIS（それより前の日本語）', 'ほかの言語の古い形式も $DWGCODEPAGE で判断'],
 ['DXF', 'メートル単位などの大きな図面', '○ 長い辺1500mm以下に縮めて描く（1/2〜1/100000）', '結果の位置は描き直した紙の上の mm'],
 ['DXF', 'ペーパー空間（レイアウト）', '○ 版5.7で読む', 'レイアウト1つにつき1ページ。紙の上の図形と、ビューポートから見たモデル空間（縮尺どおり・四角で切り抜き・ビューポートで凍結したレイヤは描かない）'],
 ['DXF', '回転したビューポート・3Dの向きのビューポート', '× 描かない', '種類と件数を画面に出す（その部分の変更は見つけられない）'],
 ['DXF', 'AutoCAD R12 形式のペーパー空間', '△ 紙の上の図形だけ', 'R12 形式のビューポートは読まない'],
 ['DXF', '四角以外の切り抜きのビューポート', '△ 四角で切り抜く', '切り抜きの形が四角でないときは、外側の四角で切り抜く（はみ出した部分も描く）'],
 ['DXF', '印刷の設定（用紙・ペン設定・印刷範囲）', '× 使わない', '図形のある範囲で描く。ペン設定で色を変えて印刷する図面は、画面の色と印刷の色が違う'],
 ['DXF', '3Dの図形・画像・OLE・多重引出線・バイナリ形式のDXF', '× 読まない', '描かなかった図形は種類と件数を画面に出す。バイナリDXFはテキスト形式で保存し直すよう案内'],
 ['DWG', 'このツールで直接読む', '× 読めない', 'DWGを選ぶと「CADでDXFに保存し直して」と案内する'],
 ['DWG', '図面を作ったCAD（AutoCAD・AutoCAD LT など）でDXFに保存し直す', '○ 無料（今あるCADの機能）', 'いちばん確実。AutoCAD 2007以降のDXF形式がおすすめ'],
 ['DWG', 'ODA File Converter（DWG→DXFの変換ソフト）', '？ 業務で使えるかは未確認', '無料で配布されている。ODAの説明ページには非会員は非商用に限るとの記載がある（ウェブの要約で確認、利用条件の原文は未確認）。確認できるまでは使わない'],
 ['DWG', 'Autodesk DWG TrueView（無料の表示ソフト）', '× DXFに変換できない', 'DWGの版の変換だけ。DXFへの保存はできない'],
 ['DWG', 'LibreCAD（無料・オープンソースのCAD）', '△ 候補', 'DWGを開いてDXFで保存できる（libdxfrw、R14〜2015程度）。パソコンへの導入が必要で、新しい版のDWGは読めない可能性。未検証'],
 ['DWG', 'LibreDWG（無料・GPLv3のライブラリ）をツールに組み込む', '△ 技術的には可能', 'WebAssembly版がある。ただし GPLv3 のためツール全体をGPLv3で配る必要があり、新しい版のDWGの読み込みは完全でない。実図面のDWGで確かめてから判断'],
]
wsc = wb.create_sheet('DXF・DWGでできること')
sheet(wsc, ['形式', '項目', 'できるか', '補足'], CAN, [8, 46, 34, 70])
SP4 = LD('speed54.json')
if SP4:
    ws10 = wb.create_sheet('速さの測定（版5.4）')
    ws10.append(['測定条件：' + SP4['cond']]); ws10.merge_cells('A1:H1'); ws10['A1'].alignment = Alignment(wrap_text=True, vertical='top'); ws10.row_dimensions[1].height = 75
    ws10.append([])
    ws10.append(['測ったもの', '版', '1回目（秒）', '2回目（秒）', '3回目（秒）', '中央値（秒）', '最小〜最大（秒）', '版5.3との差（中央値）'])
    for c in ws10[3]: c.fill = HF; c.font = HFont; c.border = B
    for case, lab in (('heavy', 'A1・2万本の重い図面で線を1本追加（同じCADから出し直した図面）'), ('heavy_shift', '同じ図面で、新版の全体が0.1mmずれた場合（同じ並びが無く、最も遅い場合）')):
        base = statistics.median(SP4['runs']['5.3'][case])
        for v in ('5.3', '5.4'):
            r = SP4['runs'][v][case]; m = statistics.median(r)
            ws10.append([lab, f'版{v}'] + [round(x, 1) for x in r] + [round(m, 1), f'{min(r):.1f}〜{max(r):.1f}', '－' if v == '5.3' else f'{(m / base - 1) * 100:+.0f}%'])
            for c in ws10[ws10.max_row]: c.border = B
    ws10.append([]); 
    for t in SP4['notes']: ws10.append([t])
    for i, w in enumerate([54, 8, 11, 11, 11, 12, 16, 18]): ws10.column_dimensions[get_column_letter(i + 1)].width = w
SP = LD('speed.json')
if SP:
    ws7 = wb.create_sheet('速さの測定（版5.3まで）')
    ws7.append(['測定条件：' + SP['cond']]); ws7['A1'].alignment = Alignment(wrap_text=True); ws7.row_dimensions[1].height = 60
    ws7.append([])
    head = ['測ったもの', '1回目（秒）', '2回目（秒）', '3回目（秒）', '中央値（秒）', '版5.2との差（中央値）']
    ws7.append(head)
    for c in ws7[3]: c.fill = HF; c.font = HFont; c.border = B
    base = statistics.median(SP['runs']['v5.2'])
    for k, lab in (('v5.2', '版5.2（範囲の指定なし）'), ('v5.3', '版5.3（範囲の指定なし）'), ('v5.3範囲', '版5.3（範囲だけ比べる・ページの約4分の3）')):
        v = SP['runs'][k]; m = statistics.median(v)
        ws7.append([lab] + [round(x, 1) for x in v] + [round(m, 1), '－' if k == 'v5.2' else f'{(m / base - 1) * 100:+.0f}%'])
        for c in ws7[ws7.max_row]: c.border = B
    ws7.append([]); ws7.append(['雲マーク付きPDFの書き出し：' + SP['cloud']])
    for i, w in enumerate([44, 12, 12, 12, 12, 20]): ws7.column_dimensions[get_column_letter(i + 1)].width = w
    ws7['A1'].alignment = Alignment(wrap_text=True, vertical='top'); ws7.merge_cells('A1:F1')

# ---------- 4. 出典 ----------
ws4 = wb.create_sheet('出典')
ws4.append(['出典（公開情報。2026年12月に確認）'])
for u in ['Bluebeam Revu：Compare Documents と Overlay Pages の違い https://support.bluebeam.com/revu/features/compare-documents-vs-overlay-pages.html',
          'Adobe Acrobat：PDFを比較 https://www.adobe.com/acrobat/features/compare-pdfs.html',
          'AutoCAD 2025：DWG比較 https://help.autodesk.com/cloudhelp/2025/ENU/AutoCAD-LT/files/GUID-2D69E78D-5C82-464F-B864-CD29D5720EB9.htm',
          'ODA File Converter（ODA の説明：非会員は非商用に限る） https://www.opendesign.com/node/3218',
          'LibreDWG（GPLv3、読み込みの対応版） https://en.wikipedia.org/wiki/LibreDWG',
          'LibreDWG の WebAssembly 版（@mlightcad/libredwg-web、GPLv3） https://mlightcad.github.io/realdwg-web/',
          'LibreCAD（GPLv2、DXFで保存、DWGは libdxfrw で読む） https://en.wikipedia.org/wiki/LibreCAD',
          'libdxfrw（DWG R14〜2015 を読む） https://sourceforge.net/p/libdxfrw/profile',
          'DWG TrueView は表示専用で DXF に変換できない（Autodesk フォーラム） https://forums.autodesk.com/t5/dwg-trueview-forum/dxf-conversion/td-p/8232353',
          '「要確認」は公開情報で確かめられなかった項目。実際の製品を使っての確認はしていない（購入・試用はしていない）。']:
    ws4.append([u])
ws4.column_dimensions['A'].width = 140
wb.save(OUT)
print('saved', OUT)

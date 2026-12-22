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
head = ['観点', '項目', 'Bluebeam Revu（Compare Documents / Overlay Pages）', 'Adobe Acrobat（PDFを比較）', 'AutoCAD（DWG比較）', 'SABUN 版5.15', '判定', '差を埋める案・備考']
G = [
 ['検出精度', '線・図形の追加と削除', '○ 差分を雲マークで囲む（Compare Documents）', '○ 図形・画像の違いを検出', '○ 図形（オブジェクト）単位で検出', '○ 図形の線を0.1mm以下の間隔の点にして比較。ダミー26組で全検出', '同等', ''],
 ['検出精度', '色だけの変更', '要確認', '要確認（書式の変更は主に文字向け）', '要確認（プロパティ変更の扱い）', '○「色変更」として別の種類で表示（版5.0から）', '強み', '公開情報では他社の扱いを確認できず'],
 ['検出精度', '線の太さ・実線と破線の違い', '要確認', '要確認', '要確認（ByBlock・ByLayerの入れ子の変更は検出されないと公式に記載）', '○「線種・太さ」として表示（版5.1から）', '強み', ''],
 ['検出精度', '塗りの色・塗りの追加・ハッチングの変更', '要確認', '要確認', '○ ハッチも図形として比較（詳細は要確認）', '○ 版5.2で対応。塗りの中にも約1mm間隔で点を置いて比較し「塗り」「塗りの色」と表示。ハッチは間隔の変更を検出', '版5.2で対応', '版5.1では塗りの色変更・塗りの追加を見落としていた'],
 ['検出精度', '既存の線にぴったり重ねた線の追加', '要確認（見た目の比較では見えない変更は拾えないと推定）', '要確認（同上）', '○ 図形単位なので重なった図形も別の図形として出ると推定（要確認）', '○ 版5.2で対応（同じ色の重ね描き・別の色を重ねた場合）。一部は検出できない（「重なる線の再検討」シート）', '版5.2で対応', 'PDFの作り方によっては原理的に見えない'],
 ['検出精度', '文字の追加・削除・書き換え', '○（文字単位の扱いは要確認）', '○ 文字の差分が得意。置換・挿入・削除の要約あり', '○ 文字の図形として検出', '○ 1文字単位で検出し「旧→新」を表示。版5.2で1件1行の一覧（CSV）を追加', '版5.2で対応', '一覧化はAcrobatの要約に相当'],
 ['検出精度', '文章のPDF：表・段落の切れ目・2段組み（版5.10〜5.11）', '要確認（文書の比較は Compare Documents の文字比較）', '○ 文書の比較が得意（表・段組みの扱いは要確認）', '－', '△ 版5.10で、表を1行ずつ（セルをまとめて）比べ、セルの中の折り返し・ページをまたぐ表の行と段落をつなぎ、行の頭の「（5Ch）」「123.5」を見出しと間違えないように直した。版5.11で、罫線の無い表（列の間が狭い表も）と2段組み（左の段→右の段の順、段・ページをまたぐ段落をつなぐ）に対応。自作のダミー2つ（47か所）で、余計な変更0・見落とし0（「文章のPDFの検証」シート）。版5.15で、段の中の小さな表が隣の段を巻き込む不具合と、「(1)」などの箇条書きを表と取り違える不具合を直し、段落の区切りだけ違う所・1つの変更のかけらをまとめるようにした。疑似実文書と同じ条件の自作ダミー6組で、余計な変更 版5.14の5〜44件→版5.15の0〜8件、見落とし0（「文章のPDFの検証（版5.15）」シート）', '一部対応', '本物の文書（約110ページ）では直す前に約1万件出ていた。疑似実文書（版5.12、相棒側）では誤検出17件。本物の文書での確認は、こうへいさんの確認待ち。3段以上の段組み・図の回り込みは未確認。セルごとに文字の高さの位置がずれた小さな表で余計が残る（ダミーの1組で8件）'],
 ['検出精度', '線で描いた文字（アウトライン化した文字）', '○ 図形として検出（推定）', '○ 図形として検出（推定）', '○ 図形として検出', '○ 図形の変更として検出。ただし文字としては読めないので文字の一覧には出ない', '同等', '読み取り（OCR）は今後の候補'],
 ['検出精度', 'スキャン図面（紙の図面）', '○ Compare Documentsはスキャンにも対応（Overlay Pagesは非対応）', '要確認', '× DWGのみ', '○ 画像として比較（傾き・ずれを補正）', '同等', ''],
 ['検出精度', '位置合わせ', '○ ページ・自動・手動3点・範囲選択', '要確認', '－ 同じ座標で比較', '○ 自動（ずれ・回転・A3↔A4の縮尺違いも補正）。版5.4で手動の基準点（2〜3組をだいたいでクリック、周りの図形で細かく合わせる）に対応。DXFどうし（DWGを変換したものも）は自動で合わせず、図面の座標のまま重ねる（版5.7。画面にもそう出す）。手動は使える', '版5.4で対応', '自動が外れるダミー7組（10°回転・同じ紙で75%・一部を2倍に拡大・縦向き など）で、自動は4組で外れ、手動は7組すべて検出・誤検出0（「手動位置合わせの検証」シート）。原点が (+300, +200)mm ずれたDXFの組は、手動で合わせると検出1・誤検出0、手動なしでは誤検出28（「原点ずれのDXF（手動）」シート）。実図面での効き目は未確認'],
 ['検出精度', '比べる範囲を絞る（表題欄を除くなど）', '○ Select Window', '○ 比較対象の種類を絞るフィルター（範囲指定は要確認）', '要確認', '○ 版5.3で対応。「囲んだ範囲だけ」「囲んだ範囲を除く」を図の上で囲むかmmで指定。境目の線・塗りは内側の部分だけ、文字は中心で判定', '版5.3で対応', '範囲は全ページ同じ位置。ページごとに変える機能は無い'],
 ['検出精度', 'ページの追加・削除・順番の入れ替え', '要確認', '○（要確認）', '－ 1図面単位', '○ ページを自動で対応付け、追加・削除も表示', '同等', ''],
 ['対応形式', 'PDF図面', '○', '○', '× DWG同士のみ', '○', '同等', ''],
 ['対応形式', 'DXF（CADデータそのもの）', '× PDFにして比較', '× PDFにして比較', '○ DWG比較（モデル空間）', '△ 版5.5でDXFに対応（モデル空間を図面に描き直して比べる。レイヤの色・線種・太さ・ブロック・文字・ハッチ・寸法も）', '版5.5で一部対応', 'ダミーDXF 24組で全検出・誤検出0（「DXFの検証」シート）。実図面のDXFでは未確認'],
 ['対応形式', 'DWGの直接読み込み', '× PDFにして比較', '× PDFにして比較', '○ DWGのみ', '△ 試作のみ（DWGに対応した版ではない）。版5.9で、本体とは別のファイルの「DWG試作版」の読み込み部品を acadrust（MPL-2.0）に替えた（ブラウザの中でDWGをDXFに変換して比べる。ファイルはどこにも送らない）。LibreDWG（GPL-3.0）は比べるための対照の試作版だけに残す。本体（版5.9）は今までどおり「CADでDXFに保存し直す」運用', '不足（試作のみ）', '閉じずに残す。自作のダミーDWG 47組・50か所で、acadrust版は45か所検出・誤検出2、LibreDWG版は38か所・誤検出1（「DWG試作の検証（2つの部品）」シート。外れの多くはダミーDWGを作る側の欠け）。AutoCADで保存した本物のDWG・実ブラウザでの時間は未確認。ODAは会員が有料なので進めない'],
 ['対応形式', 'ペーパー空間（レイアウト）の比較', '－ PDFにした結果を比較', '－ PDFにした結果を比較', '要確認', '△ 版5.7でDXFのレイアウトを1枚ずつのページとして比べる（図枠・表題欄＋ビューポートの中のモデル空間を縮尺どおりに切り抜き、ビューポートで凍結したレイヤも反映）。版5.8で、回転したビューポート（ねじれ角）・3Dの向きのビューポート（高さ0の平面として平行に投影）・四角以外の切り抜き（その形で切り抜く）・R12形式のビューポートも描く。透視（遠近法）のビューポートは描かず、種類と件数を画面に出す', '版5.8で一部対応', '閉じずに残す。ダミー24組（版5.7の12組＋版5.8の12組）で全検出・誤検出0。回転の向き・3Dの向きの横軸の取り方・切り抜きは、AutoCADの表示と同じかを実図面で未確認（画面にも「CADと見え方が違うかもしれない所」として出す）'],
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
    ws9 = wb.create_sheet('全組の再確認（版5.8〜5.9）')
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
PT = LD('pdftext.json')
if PT:
    wsx = wb.create_sheet('文章のPDFの検証（版5.10〜5.11）')
    sheet(wsx, ['型', 'ダミーで作った間違いの型', '正解の変更', '版5.9で検出', '版5.9の余計な変更', '版5.10で検出', '版5.10の余計な変更', '版5.11で検出', '版5.11の余計な変更'], PT['rows'], [8, 60, 10, 12, 14, 12, 14, 12, 14])
    R = PT['rows']; wsx.append(['合計', f"一覧の件数：版5.9 {PT['items'][0]}件 → 版5.10 {PT['items'][1]}件 → 版5.11 {PT['items'][2]}件"] + [sum(r[i] for r in R) for i in range(2, 9)])
    for c in wsx[wsx.max_row]: c.font = Font(bold=True); c.border = B
    wsx.append([]); wsx.append(['', '架空の内容で作ったダミー2つ（tools/mkdocpdf.py＝その1、tools/mkdocpdf2.py＝その2）。本物の文書は使っていない。余計な変更＝正解の変更を含まない一覧の行'])
PT3 = LD('pdftext3.json')
if PT3:
    wsy = wb.create_sheet('文章のPDFの検証（版5.15）')
    sheet(wsy, ['組', '条件', '正解の変更', '版5.14 一覧の件数', '版5.14 見つけた', '版5.14 見落とし', '版5.14 余計（分割）', '版5.14 余計（混線）', '版5.14 合体', '版5.14 60〜80%帯（本当の書き換え／見かけ）',
                '版5.14の読み方＋まとめだけ入れたときの余計', '版5.15 一覧の件数', '版5.15 見つけた', '版5.15 見落とし', '版5.15 余計（分割）', '版5.15 余計（混線）', '版5.15 合体', '版5.15 60〜80%帯（本当の書き換え／見かけ）'],
          PT3['rows'], [10, 26, 8, 9, 9, 9, 9, 9, 8, 14, 14, 9, 9, 9, 9, 9, 8, 14])
    R3 = PT3['rows']; wsy.append(['合計', f'{len(R3)}組'] + [sum(r[i] for r in R3) if isinstance(R3[0][i], int) else '' for i in range(2, 18)])
    for c in wsy[wsy.max_row]: c.font = Font(bold=True); c.border = B
    wsy.append([])
    for t in ['疑似実文書テスト（版5.12、相棒側で実施）と同じ条件で自作した架空の文書（tools/mkdocpdf3.py）：A4・8ページ、2段組み、罫線の無い表、図と表、段落の区切りのわな。仕込んだ変更は30件（追加8・削除8・書き換え14、書き換えのうち12件は同じ文字が60〜80%）。本物の文書・相棒側のテスト文書は使っていない。',
              '別の組1〜5は、文の選び方・文字の大きさ・段の間を変えて作り直したもの（直したあとに試した組）。基本の組は、直すときに見ていた組。',
              '分割＝変更した段落のかけらが別の項目として出たもの。混線＝変わっていない文章が、読み方の違いで変わったように見えたもの。合体＝2つ以上の変更を含む1件。60〜80%帯の割合はツールの計算（版5.12と同じ式）。',
              '採点：test/t-pdftext-bench3.cjs。架空の文書での結果で、本物の文書での確認は別に必要。']:
        wsy.append(['', t])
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
 ['DXF', '回転したビューポート（ねじれ角）', '○ 版5.8で回して描く', '向きがAutoCADの表示と同じかは実図面で未確認。画面に件数を出す'],
 ['DXF', '3Dの向きのビューポート', '△ 版5.8で平行に投影して描く', '図形を高さ0の平面として投影（高さ・厚みは使わない）。向きの決め方は任意軸のきまりで、AutoCADの表示と同じかは未確認'],
 ['DXF', '透視（遠近法）のビューポート', '× 描かない', '種類と件数を画面に出す（その部分の変更は見つけられない）'],
 ['DXF', 'AutoCAD R12 形式のペーパー空間', '○ 版5.8でビューポートも読む', 'ビューポートの値は拡張データ（ACAD・MVIEW）から読む'],
 ['DXF', '四角以外の切り抜きのビューポート', '○ 版5.8でその形で切り抜く', '切り抜きに使っている図形（ポリライン・円など）の形で切り抜く。線は形の中だけに切る。塗りは一部でも形の中にあれば残す（はみ出した部分は描かない）。形が読めないときは四角で切り抜く'],
 ['DXF', '印刷の設定（用紙・ペン設定・印刷範囲）', '× 使わない', '図形のある範囲で描く。ペン設定で色を変えて印刷する図面は、画面の色と印刷の色が違う'],
 ['DXF', '3Dの図形・画像・OLE・多重引出線・バイナリ形式のDXF', '× 読まない', '描かなかった図形は種類と件数を画面に出す。バイナリDXFはテキスト形式で保存し直すよう案内'],
 ['DWG', 'このツール（本体・版5.8）で直接読む', '× 読めない', 'DWGを選ぶと「CADでDXFに保存し直して」と案内する（承認済みの運用）'],
 ['DWG', 'DWG試作版（版5.9、別ファイル）で読む', '△ 試作', 'ブラウザの中で acadrust（MPL-2.0）を使ってDXFに変換してから比べる。自作のダミーDWG（2004・2010・2013・2018形式）47組・50か所で45か所検出・誤検出2。2000形式はダミーを作れず未確認。本物のDWGは未確認'],
 ['DWG', 'LibreDWG対照版（版5.9、別ファイル）', '△ 比べるためだけ', 'GPL-3.0 なので本体・試作版には入れない。同じダミーで38か所検出・誤検出1'],
 ['DWG', 'DWGから変換したときのビューポート', '△ 版5.9で読み方を直した', '表示・非表示は「切ってある」印で見る。番号の無いビューポートが紙の図形をほとんど覆うときは紙全体のものと見なして描かない（画面に件数を出す）'],
 ['DWG', '図面を作ったCAD（AutoCAD・AutoCAD LT など）でDXFに保存し直す', '○ 無料（今あるCADの機能）', 'いちばん確実。AutoCAD 2007以降のDXF形式がおすすめ'],
 ['DWG', 'ODA File Converter（DWG→DXFの変換ソフト）', '？ 業務で使えるかは未確認', '無料で配布されている。ODAのFAQには「ODAの会員でなければ非商用の用途に限る」とある（取得したページの文で確認）。社内の業務が非商用に当たるかは原文に定義がなく未確認。会員は有料（Commercial 初年 3,000ドル）なので、ここで止めて判断を待つ'],
 ['DWG', 'Autodesk DWG TrueView（無料の表示ソフト）', '× DXFに変換できない（ヘルプで確認できず）', 'ヘルプにはDWGの版の変換（R14まで）の記載だけで、DXFへの保存は確認できなかった。業務での利用条件は公式の原文を未確認'],
 ['DWG', 'LibreCAD（無料・オープンソースのCAD）', '△ 候補', 'DWGを開いてDXFで保存できる（libdxfrw、R14〜2015程度）。パソコンへの導入が必要で、新しい版のDWGは読めない可能性。未検証'],
]
DWGM = [
 ['LibreDWG（GNU）を WebAssembly にした @mlightcad/libredwg-web 0.9.15', 'GPL-3.0（またはそれ以降）', 'GNU のページ「GNU General Public License（version 3 or any later）」「beta development stage」「The writer is good enough for R2000」、npm の登録情報 license：GPL-3.0', '社内の決まりで GPL の部品を使ってよいか', '無料', '○ ブラウザの中で動く（WebAssembly 7.9MB。試作版のHTMLは約15MB）', '版5.9では対照の試作版だけに残す（本体・試作版には入れない）。ダミーDWG 47組・50か所で38か所検出・誤検出1。2つ目のレイアウト・回転や3Dの向きのビューポート・L字の切り抜きのビューポートを読めないことがあった。94ファイルの変換は合わせて約0.24秒（3回の中央値、試験環境）', 'GNU の FAQ：「1つの組織の中で写しを作って使うのは配布に当たらない」「委託先に渡して社外で使わせるのは配布に当たる」。社外に渡すなら、試作版もGPL-3.0として元のソースの入手先を示す必要がある。社内で使ってよいかは、こうへいさん（TOYOSHI）・社内の決まりの判断'],
 ['acadrust 0.4.1（Rust のライブラリ）', 'MPL-2.0', 'docs.rs の記載「MPL-2.0」「DWG (R13–R2018)」、読み書きとも R13〜2018', '本物のDWGでの読み込みの確かさ（2026年に出た0.x版で新しい）', '無料', '○ この調査で WebAssembly に作れた（1.1MB）', '版5.9で試作版の部品に採用（相棒の判断、2026-12-20）。ダミーDWG 47組・50か所で45か所検出・誤検出2（「DWG試作の検証（2つの部品）」シート）。94ファイルの変換は合わせて約0.17秒（3回の中央値、試験環境）。ダミーDWGもこのライブラリで書いたので、自分で書いたものを読む確認が混じる', 'MPL-2.0 は、そのライブラリのファイルを直したときだけ公開が要る（ツール全体には広がらない）。試作版には利用条件と入手先を書いてある。社外に渡すときも、acadrust のソースの入手先を示せばよい（社内の決まりでの確認は未確認）'],
 ['ACadSharp（C# のライブラリ）', 'MIT', 'GitHub の記載「MIT license」、読む：AC1014〜AC1032 など、書く：AC1014〜AC1032', 'ブラウザの中で動かす方法（.NET が要る）', '無料', '△ そのままでは動かない（.NET の WebAssembly にすると重い）', '試していない', '一番ゆるい利用条件。パソコンで変換する道具にするなら候補'],
 ['ODA File Converter（ODA の無料ソフト）', 'ODA の FAQ：「ODAの会員でなければ非商用の用途に限る」', 'FAQ の上の文（取得したページの文）。ODA Community User Agreement（2025年9月版）には ODA File Converter の名前は無い', '社内の業務が「非商用」に当たるか（原文に定義なし）＝業務で使えるかは未確認', '無料。ただし業務で使うには会員が要る可能性。会員費：Commercial 初年 3,000ドル・更新 2,250ドル（ODA の価格ページ）', '× パソコンに入れる別のソフト', '試していない（課金・契約が要るかもしれないので止めた）', 'ここで止める。使うならODAへの問い合わせと社内の判断が先'],
 ['ODA Drawings SDK（ODA の有料の部品）', 'ODA の会員契約', 'ODA の価格ページ（会員の種類と費用）', '－', '有料（会員）', '△', '試していない（課金が要る）', '対象外（課金なしの条件）'],
 ['Autodesk DWG TrueView（無料の表示ソフト）', 'Autodesk の利用条件（原文は未確認）', 'ヘルプ：DWGの版の変換（R14まで）', 'DXFに保存できるか（ヘルプでは確認できず）、業務での利用条件（公式の原文を未確認。フォーラムの利用者の回答だけ）', '無料', '× パソコンに入れる別のソフト', '試していない', 'DWG→DXFの用途には使えない見込み'],
 ['ネットの変換サイト・Autodesk のクラウド（Platform Services）', '各社の利用条件', '－', '－', 'クラウドは有料（使った分）', '－', '使わない', '図面を社外に送るので対象外'],
]
wsm2 = wb.create_sheet('DWGの読み込み方法と利用条件')
sheet(wsm2, ['方法', '利用条件（ライセンス）', '原文で確かめたこと', 'まだ確かめていないこと', '費用', 'ブラウザの中で動くか', 'この調査での試し', '判断に要ること'], DWGM, [30, 22, 46, 30, 26, 24, 44, 50])
DC = LD('dwgcmp.json')
if DC:
    wsw = wb.create_sheet('DWG試作の検証（2つの部品）')
    sheet(wsw, ['ダミー', '検証の内容', '正解の変更', 'acadrust版の検出', 'acadrust版の誤検出', 'LibreDWG版の検出', 'LibreDWG版の誤検出', '2つの結果', 'acadrust版の時間（秒）', 'LibreDWG版の時間（秒）', '外れた理由'], DC, [16, 56, 10, 10, 10, 10, 10, 8, 10, 10, 60])
    wsw.append(['合計', f'{len(DC)}組', sum(r[2] for r in DC), sum(r[3] for r in DC), sum(r[4] for r in DC), sum(r[5] for r in DC), sum(r[6] for r in DC), f"同じ {sum(r[7] == '同じ' for r in DC)}組", '', '', ''])
    for c in wsw[wsw.max_row]: c.font = Font(bold=True); c.border = B
    wsw.append([])
    for t in ['ダミーDWGは、自作のダミーDXF（「DXFの検証」「ペーパー空間の検証」「ペーパー空間の残りの検証」の組）を acadrust で DWG（2004・2010・2013・2018形式）に書き直したもの。AutoCADで保存した本物のDWGは未確認。',
              '時間は、試験環境（Node.js 22、4コア、ブラウザの代わりの jsdom）で1組を比べ終わるまで。実際のパソコン・ブラウザでの時間は未確認。',
              '変換だけの時間（試験環境、94ファイル・1.46MB、3回の中央値）：acadrust 165ミリ秒（部品の準備 4ミリ秒）、LibreDWG 240ミリ秒（部品の準備 39ミリ秒）。',
              'ファイルの大きさ：acadrust版の試作版 6.5MB（部品 1.1MB）、LibreDWG対照版 15.7MB（部品 7.9MB）、本体 5.1MB。']:
        wsw.append([t])
P2 = LD('paper2.json')
if P2:
    wsq = wb.create_sheet('ペーパー空間の残りの検証')
    sheet(wsq, ['ダミー', '検証の内容', '正解の変更', '検出', '誤検出', '比較時間（秒・試験環境）', '補足'], P2, [16, 64, 10, 8, 8, 12, 50])
    wsq.append(['合計', f'{len(P2)}組', sum(r[2] for r in P2), sum(r[3] for r in P2), sum(r[4] for r in P2), '', ''])
    for c in wsq[wsq.max_row]: c.font = Font(bold=True); c.border = B
    wsq.append([]); wsq.append(['答えの位置は、ツールと同じ求め方（ねじれ角は反時計回り、3Dの向きの横軸は任意軸のきまり）で計算した。この求め方がAutoCADの表示と同じかは実図面で未確認'])
OR = LD('origin.json')
if OR:
    wso = wb.create_sheet('原点ずれのDXF（手動）')
    sheet(wso, ['ダミー', '検証の内容', '正解の変更', '検出', '誤検出', '比較時間（秒・試験環境）', '補足'], OR, [16, 64, 10, 8, 8, 12, 50])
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
          'DWG TrueView のヘルプ（DWGの版の変換） https://help.autodesk.com/cloudhelp/2024/ENU/DWGTrueView/files/GUID-3B781BF9-BE26-4E33-854E-BE5C6BCF8243.htm',
          'GNU LibreDWG（GPL-3.0以降、beta、書き込みはR2000） https://www.gnu.org/software/libredwg/',
          'GNU の GPL の FAQ（組織の中の写し・委託先への配布） https://www.gnu.org/licenses/gpl-faq.html',
          '@mlightcad/libredwg-web（npm の登録情報 license: GPL-3.0、版0.9.15） https://cdn.jsdelivr.net/npm/@mlightcad/libredwg-web@0.9.0/README.md',
          'acadrust（MPL-2.0、DWG R13〜2018） https://docs.rs/crate/acadrust/0.4.1',
          'MPL-2.0 の本文 https://www.mozilla.org/en-US/MPL/2.0/',
          'ACadSharp（MIT、DWGの読み書きの対応版） https://github.com/DomCR/ACadSharp',
          'ODA の価格（会員の種類と費用） https://www.opendesign.com/pricing.md',
          'ODA Community User Agreement（2025年9月版） https://www.opendesign.com/files/2025-09/ODA%20Community%20User%20Agreement%2009-2025.pdf',
          '「要確認」は公開情報で確かめられなかった項目。実際の製品を使っての確認はしていない（購入・試用はしていない）。']:
    ws4.append([u])
ws4.column_dimensions['A'].width = 140
wb.save(OUT)
print('saved', OUT)

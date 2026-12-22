# 図面差分チェッカー 版5.9（図面・文書・表・スライド）

旧版と新版のファイルを比べ、違う所に色を付けて示すツール。処理はすべてブラウザ内で行い、ファイルは送信しない。

トップで種類を選ぶ：図面（PDF）／文章のPDF／スライドのPDF／Word（.docx）／Excel（.xlsx・.xlsm・.csv）／PowerPoint（.pptx）。
図面は版4.4の比較をそのまま使う（`src/v44.html`）。

## 作り方

```
npm i pdfjs-dist@3.11.174 pdf-lib@1.17.1 fflate@0.8.2
node tools/build.mjs        # dist/図面差分チェッカー_v5.6.html（1ファイル・オフラインで動く）
```

## フォルダ

| 場所 | 中身 |
|---|---|
| `src/v44.html` | 版4.4（図面の比較）。build.mjs が取り出して組み込む |
| `src/boot.js` | 同梱の PDF.js・日本語 CMap・標準フォント・pdf-lib の読み込み（ネットワークを使わない） |
| `src/js/00〜30` | 画面に依らない部分：差分の計算、Word・Excel・PowerPoint・PDF文字の読み取り、比較 |
| `src/js/40〜50` | 画面：共通部品、文章（PDF・Word）、スライド（PDF・PowerPoint）、Excel、トップと切り替え |
| `tools/` | build.mjs、見本ファイル（ダミー）を作る Python |
| `test/` | Node での計算の確認、jsdom で6種類を動かす確認（run-ui.cjs） |

SharePoint（SPFx）に載せるときは、`ZDC.env`（pdfjsLib・docOptions・loadPdfLib）を SPFx 側で用意すれば、同じ JS を使える。

## 図面の検出精度の検証（版5.9）

`bench/` に、答え（どこが変わったか）の分かっているダミー図面の組と `truth.json` がある（実図面は使わない）。
`python3 tools/mkbench.py bench` で作り直し、`node test/bench.cjs dist/図面差分チェッカー_v5.6.html bench /tmp/bench` で採点する。
版5.1 では、線の太さだけの変更と、実線→破線の変更も見つかるようにした（種別「線種・太さ」）。
版5.2 では、塗りの色・塗りの追加（種別「塗り」「塗りの色」）、既存の線に重ねて描いた線（種別「重ね描き」）を見つけるようにし、
クリップ（切り抜き）を考慮してハッチの枠が範囲内に収まるようにした。図面の画面に「文字の変更一覧（CSV）」を追加。ダミー26組で全検出・誤検出0。
有料ツールとの比較は `tools/mkgap.py`（Excelのギャップ表を作る）。
版5.3 では「比べる範囲の指定」（囲んだ範囲だけ／除く）と「雲マーク付き注釈PDF」（新版の写しに雲形の Square 注釈と番号の FreeText 注釈）を追加。
範囲の検証は `python3 tools/mkarea.py bench_area bench` で作り、`node test/bench.cjs dist/図面差分チェッカー_v5.6.html bench_area /tmp/ba`。
注釈PDFは `CLOUD=1` を付けて bench.cjs を動かし、`python3 test/verify_cloud.py /tmp/ba bench_area bench` で確かめる（PDFium・poppler・pdf.js）。
版5.4 では「位置を手動で合わせる」（旧版と新版で同じ点を2〜3組クリックし、周りの図形で細かく合わせる）を追加し、重い図面の比較を速くした
（変わっていない線の並びを先に見分けて照合を省く、近くの線を探す表を作り直す）。
手動の検証は `python3 tools/mkmanual.py bench_manual`、重ね描きの追加分は `python3 tools/mkextra.py bench_extra`、
速さは `bench_speed/`（A1・2万本と、それを0.1mmずらした版）を bench.cjs で版5.3と交互に3回ずつ測る。全46組で全検出・誤検出0。
自動の位置合わせが外れる組（10°回転・同じ紙で75%・一部を2倍に拡大・縦向きなど7組）は `python3 tools/mkmanual2.py bench_manual2`（`bench_manual2_auto` は同じ図で手動なし）。
採点は、正解の場所から30mmを超えてはみ出す枠を「検出」に数えず誤検出に数える。

版5.5 では DXF を読めるようにした（`src/dxf.js`。モデル空間の図形を図面のPDFに描き直し、今までの図面の比較に流す。旧版・新版がどちらもDXFなら2つを合わせた範囲・同じ縮尺で描く）。
DWG は直接読まず、CADでDXFに保存し直すよう案内する。DXFのダミーは `python3 tools/mkdxf.py bench_dxf`（ezdxf が必要）、重いDXFは `bench_dxf_heavy/`。
変更箇所の一覧・CSVに、その場所にある図形のレイヤ名を出す。
版5.6 では「3つの版の重ね合わせ」を追加（旧版→新版・新版→3つ目の版を続けて比べ、改訂ごとに切り替えて見る。旧版の座標に3つを重ね、線がどの版にあるかで7色に分けた重ね図と、2回とも変わった所の一覧）。
ダミーは `python3 tools/mk3.py bench_three`（`_v1`・`_v2`・`_v3`）。bench.cjs は truth の `three: true` で3版の組として採点する（`OVPNG=1` で重ね図の画像も保存）。
版5.7 では DXF のペーパー空間（レイアウト）を読むようにした。モデル空間を1ページ目、レイアウトをタブの順に2ページ目からにして、同じ名前のページどうしを比べる。
レイアウトには紙の上の図形（図枠・表題欄など）と、ビューポートから見たモデル空間（縮尺どおり・四角で切り抜き・ビューポートで凍結したレイヤは描かない）を描く。
回転・3Dの向きのビューポートと R12 形式のビューポートは描かず、種類と件数を画面に出す。DXFどうしは同じ座標なので自動の位置合わせをしない（手動は使える）。
ダミーは `python3 tools/mkpaper.py bench_paper`（12組）。全97組・118か所で全検出・誤検出0（ダミー・試験環境。実図面は未確認）。
版5.8 では、ペーパー空間の残り（回転したビューポート・3Dの向きのビューポート（平行に投影）・四角以外の切り抜き・R12 形式のビューポート）を描くようにした。透視のビューポートは描かず件数を出す。
ダミーは `python3 tools/mkpaper2.py bench_paper2`。DXFどうしは自動の位置合わせをしないことを画面（位置合わせの欄）に出し、原点ずれのダミー `python3 tools/mkorigin.py bench_dxf bench_origin` を手動の位置合わせで確かめる。
DWG の直接読み込みは、本体とは別の試作版で試す：`npm i --no-save @mlightcad/libredwg-web@0.9.15` のあと `DWG=1 node tools/build.mjs`（`dist/図面差分チェッカー_v5.8_DWG試作.html`。LibreDWG は GPL-3.0 なので本体には入れない）。
ダミーDWGは `cargo build --release --manifest-path tools/dxf2dwg-rs/Cargo.toml`（acadrust、MPL-2.0）→ `python3 tools/mkdwg.py bench_dxf bench_dwg`。
本体の全110組・132か所で全検出・誤検出0。DWG試作版はダミーDWG 23組・22か所で20か所検出・誤検出0（ダミー・試験環境。AutoCADで保存した本物のDWG・実図面は未確認）。main へのマージは実機確認のあと。
版5.9 では、DWG 試作版の読み込み部品を acadrust（MPL-2.0）に替えた：`cargo build --release --target wasm32-unknown-unknown --manifest-path tools/dwg-wasm-rs/Cargo.toml` のあと `DWG=acadrust node tools/build.mjs`（`dist/図面差分チェッカー_v5.9_DWG試作.html`）。
LibreDWG（GPL-3.0）は比べるための対照の試作版だけ（`DWG=libredwg node tools/build.mjs` → `_DWG試作_LibreDWG対照.html`）。どちらも main・本体には入れない。
ペーパー空間のダミーも DWG にした（`bench_dwg_paper/`）。ダミーDWG 47組・50か所で、acadrust 版は45か所・誤検出2、LibreDWG 版は38か所・誤検出1（試験環境。本物のDWG・実ブラウザは未確認）。

## 文章のPDFの検証（版5.15）

疑似実文書テスト（版5.12、相棒側）と同じ条件の架空の文書を `python3 tools/mkdocpdf3.py bench_pdftext3` で作る（A4・8ページ、2段組み、罫線の無い表、図、段落の区切りのわな。追加8・削除8・書き換え14、書き換えのうち12件は同じ文字が60〜80%。`VAR=1 FS=10 GAP=4` で別の組）。
採点は `node test/t-pdftext-bench3.cjs bench_pdftext3 v`（見つけた・見落とし・余計を「分割」「混線」に分ける・合体・60〜80%帯の内訳）。版5.15 の変更：

- 2段組みの段の中の表は、その段の中だけ（隣の段の行を表に巻き込まない）。「(1)」「・」などの記号＋本文だけの行が並ぶ所は、表ではなく箇条書き。記号の無いぶら下げの段落もつなぐ。
- 表の列の始まりに、行の中の広い隙間も使う。ページの頭から始まる表は前のページの表の列の位置も使う。番号だけの狭い1列目は、ほかの列も続いているときだけ折り返しと見なす。
- 文章のPDFでは `compareBlocks(..., { reseg: true })`：変更の行が続く所を文字の並びで比べ直し、4文字以上同じ所で旧と新の段落を結んだまとまりを1件にする。違う文字が無いまとまりは「段落の区切りだけの違い」（行の種類 `seg`、数えない）。元の書き換えの組はほどかない。同じ文字の割合の計算式と7割は変えていない。Word などでは使わない（`test/t-regroup.cjs`）。

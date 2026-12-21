# 使い方・説明資料用の画面写真を撮る（ダミーの図面だけを使う）。pip の PyQt6・PyQt6-WebEngine が要る
#   QT_QPA_PLATFORM=offscreen python3 tools/screens/shot.py dist/SABUN_vX.html 出力先 test/pdf/old.pdf test/pdf/new.pdf
# 版5.14の画面写真をダミーの図面で撮る（QtWebEngine、画面なし）
import sys, base64, json, os
from PyQt6.QtCore import QUrl, QTimer, QSize
from PyQt6.QtWidgets import QApplication
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWebEngineCore import QWebEngineSettings
app = QApplication(sys.argv)
v = QWebEngineView(); v.resize(1400, 900)
s = v.settings(); s.setAttribute(QWebEngineSettings.WebAttribute.LocalContentCanAccessFileUrls, True)
html = sys.argv[1]; out = sys.argv[2]
old_b = base64.b64encode(open(sys.argv[3], 'rb').read()).decode(); new_b = base64.b64encode(open(sys.argv[4], 'rb').read()).decode()
step = {'n': 0}
def js(code, cb=None): v.page().runJavaScript(code, cb or (lambda r: None))
def grab(name):
    v.grab().save(os.path.join(out, name)); print('saved', name, flush=True)
def poll(cond, then, tries=600):
    def chk(r):
        if r: then()
        elif tries <= 0: print('timeout', cond, flush=True); app.quit()
        else: QTimer.singleShot(500, lambda: poll(cond, then, tries - 1))
    js(cond, chk)
def loaded(ok):
    if step['n']: return
    step['n'] = 1
    QTimer.singleShot(2500, top)
def top():
    grab('fig1_top.png')
    js("ZDC.shell.go('drawing')")
    QTimer.singleShot(1500, files)
def files():
    js(f"""(function(){{const b=(s,n)=>{{const r=atob(s),u=new Uint8Array(r.length);for(let i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return new File([u],n,{{type:'application/pdf'}})}};
    const set=(id,f)=>{{const dt=new DataTransfer();dt.items.add(f);const el=document.getElementById(id);el.files=dt.files;el.dispatchEvent(new Event('change',{{bubbles:true}}))}};
    set('fileOld',b('{old_b}','旧版_説明用.pdf'));set('fileNew',b('{new_b}','新版_説明用.pdf'));}})()""")
    poll("!document.getElementById('run').disabled", run)
def run():
    js("document.getElementById('run').click()")
    QTimer.singleShot(1500, lambda: poll("document.getElementById('result').classList.contains('on') && !document.title.includes('%') && !document.getElementById('run').disabled", done))
def done():
    QTimer.singleShot(2500, lambda: (js("window.scrollTo(0, document.getElementById('result').getBoundingClientRect().top + window.scrollY - 70)"), QTimer.singleShot(1500, lambda: (grab('fig2_result.png'), js("JSON.stringify({t:document.title, s:document.getElementById('summary').innerText.slice(0,200), e:document.getElementById('err').innerText})", lambda r: (print(r, flush=True), app.quit()))))))
v.loadFinished.connect(loaded)
v.load(QUrl.fromLocalFile(html)); v.show()
QTimer.singleShot(400000, app.quit)
app.exec()

# 실행: python tests/run_all.py (준비 방법은 CLAUDE.md)
# 의견함 버튼 시험. 실제 의견함 서버에는 아무것도 보내지 않는다
import os, json, threading, socketserver, http.server, functools, sys
from playwright.sync_api import sync_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.ThreadingTCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(('127.0.0.1',8765),functools.partial(H,directory=ROOT)); srv.daemon_threads=True
threading.Thread(target=srv.serve_forever,daemon=True).start()
res=[]; errs=[]; posted=[]
def check(n,c):
    res.append(bool(c)); print(('PASS ' if c else 'FAIL ')+n)
def fake(route):
    if route.request.method=='POST': posted.append(json.loads(route.request.post_data))
    route.fulfill(status=200,content_type='application/json',headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type'},body=json.dumps({'ok':True,'left':4,'posts':[]}))
try:
 with sync_playwright() as p:
  br=p.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox'])
  g=br.new_page(viewport={'width':390,'height':800}); g.route('**/bwj-feedback.kimsky4409.workers.dev/**',fake); g.on('pageerror',lambda e:errs.append(str(e)))
  g.goto('http://127.0.0.1:8765/index.html'); g.wait_for_selector('#intro',state='detached',timeout=9000)
  check('휴대폰 폭에서 넘치지 않음',g.evaluate("document.documentElement.scrollWidth<=innerWidth"))
  g.click('[data-act=feedback]'); g.click('.kd[data-k=idea]'); g.fill('#bwjTx','시험용 요청 글입니다'); g.click('#bwjSend'); g.wait_for_selector('#bwj-fb .ok')
  check('이 앱 이름으로 보내짐',len(posted)==1 and posted[0]['game']=='우리 반 설문조사' and posted[0]['kind']=='idea')
  s=br.new_page(); s.goto('http://127.0.0.1:8765/index.html#s=abcdefgh'); s.wait_for_selector('#go')
  check('학생 화면에는 의견 버튼이 없음',s.locator('[data-act=feedback]').count()==0)
  br.close()
finally:
  srv.shutdown()
print('errors',errs); print(sum(res),'/',len(res)); sys.exit(0 if res and all(res) and not errs else 1)

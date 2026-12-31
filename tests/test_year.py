# 실행: python tests/run_all.py (준비 방법은 CLAUDE.md)
import os, tempfile, time, json, threading, socketserver, http.server, subprocess, functools
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
SH=os.path.join(tempfile.gettempdir(),'class-survey-shots'); os.makedirs(SH,exist_ok=True)
PS=subprocess.Popen(['node','-e',"require('peer').PeerServer({port:9000,host:'127.0.0.1',path:'/'})"],cwd=HERE); time.sleep(1.2)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.ThreadingTCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(('127.0.0.1',8765),functools.partial(H,directory=ROOT)); srv.daemon_threads=True
threading.Thread(target=srv.serve_forever,daemon=True).start()
INIT="window.SV_PEER_OPT={host:'127.0.0.1',port:9000,path:'/',secure:false};window.SV_TIMEOUT=5000;"
res=[]; errs=[]
def check(n,c,x=''):
    res.append(bool(c)); print(('PASS ' if c else 'FAIL ')+n+('' if c else ' | '+str(x)[:300]))
try:
 with sync_playwright() as p:
  br=p.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox','--disable-features=WebRtcHideLocalIpsWithMdns'])
  def ctx(w,h):
      c=br.new_context(viewport={'width':w,'height':h}); c.add_init_script(INIT); return c
  def page(c,url='http://127.0.0.1:8765/index.html'):
      g=c.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.on('dialog',lambda d:d.accept()); g.goto(url); g.wait_for_selector('#intro',state='detached',timeout=9000); return g
  def nowide(g): return g.evaluate("document.documentElement.scrollWidth<=window.innerWidth")
  cT=ctx(1280,850); T=page(cT)
  names=['가람','나래','다온','라온','마루','바다','사랑','아라','자람','하늘']
  T.fill('#rosterText','\n'.join(f'{i+1} {n}' for i,n in enumerate(names))); T.click('text=명단 적용')
  check('명단 10명 적용','10명이 적용' in T.inner_text('#app'))
  T.click('[data-tab=q]'); check('기본 20문항','20개 사용' in T.inner_text('#app'))
  T.locator('.qrow').nth(5).locator('button').click(); check('문항 빼기','19개 사용' in T.inner_text('#app'))
  T.fill('#newQ','<img src=x onerror=alert(1)> 새 문항'); T.click('text=문항 추가'); check('문항 추가','20개 사용' in T.inner_text('#app'))
  T.screenshot(path=f'{SH}/t_q.png')
  T.click('[data-tab=open]'); T.click('#openBtn'); T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=10000)
  link=T.inner_text('#link'); check('QR 표시',T.locator('img.qr').count()==1); T.screenshot(path=f'{SH}/t_open.png')
  def join(g,no,name):
      g.fill('#no',str(no)); g.fill('#name',name); g.click('#go')
  def solve(g,stop_before_send=False):
      for _ in range(40):
          if g.locator('.names').count():
              if not g.locator('.names button.on').count(): g.locator('.names button:not([disabled])').first.click()
          g.fill('#text','늘 친절하게 도와주는 좋은 친구예요')
          last=g.inner_text('#next')=='보내기'
          if last and stop_before_send: return
          g.click('#next')
          if last: return
  cA=ctx(390,800); A=page(cA,link); time.sleep(1.5)
  join(A,1,'나래'); time.sleep(2); check('번호·이름 불일치 거절','다시 확인' in A.inner_text('#msg'),A.inner_text('#app'))
  A.screenshot(path=f'{SH}/s_start.png')
  join(A,1,'가람'); A.wait_for_selector('.names',timeout=10000)
  check('자기 이름은 목록에 없음',A.locator('.names button').count()==9 and '1 가람' not in A.inner_text('.names'))
  A.click('#next'); check('친구 안 고르면 안내','골라' in A.inner_text('#msg'))
  A.locator('.names button').first.click(); A.fill('#text','짧음'); A.click('#next'); check('이유 최소 글자','10자' in A.inner_text('#msg'))
  A.screenshot(path=f'{SH}/s_q.png'); check('휴대폰 가로 넘침 없음',nowide(A))
  for _ in range(3):
      A.fill('#text','늘 친절하게 도와주는 좋은 친구예요')
      if not A.locator('.names button.on').count(): A.locator('.names button[data-no="2"]').click()
      A.click('#next')
  check('같은 친구 3번 넘으면 비활성',A.locator('.names button[data-no="2"]').is_disabled())
  A.reload(); A.wait_for_selector('#intro',state='detached'); time.sleep(1.5); join(A,1,'가람'); A.wait_for_selector('#next')
  check('새로고침 후 이어 쓰기','4 / 20' in A.inner_text('#app'),A.inner_text('#app'))
  solve(A); A.wait_for_selector('#done',timeout=15000); check('학생 A 제출',True)
  check('제출 후 태블릿에 답 없음',A.evaluate("Object.keys(localStorage).every(k=>k.startsWith('sv_wait')?localStorage[k]==='[]':!k.startsWith('sv_draft'))"))
  T.wait_for_function("document.querySelector('#app').innerText.includes('제출 현황 1 / 10')",timeout=5000); check('교사 PC 제출 현황 1',True)
  cB=ctx(800,1000); B=page(cB,link); time.sleep(1.5); join(B,1,'가람'); time.sleep(2); check('같은 번호 중복 거절','이미 제출' in B.inner_text('#msg'),B.inner_text('#app'))
  # 선생님 PC가 꺼진 상태에서 보내기
  join(B,2,'나래'); B.wait_for_selector('.names'); solve(B,stop_before_send=True)
  T.close(); time.sleep(1.5); B.click('#next'); B.wait_for_selector('#resend',timeout=20000); check('전송 실패 시 다시 보내기 표시',True)
  raw=B.evaluate("JSON.stringify(localStorage)"); check('보관한 답은 암호화(원문 없음)','친절하게' not in raw and 'sv_wait' in raw)
  B.screenshot(path=f'{SH}/s_wait.png')
  join(B,2,'나래'); check('보관 중인 번호는 새로 쓰기 막음','다시 보내기' in B.inner_text('#msg'))
  B.click('#resend'); time.sleep(7); check('꺼진 상태 재전송은 보관 유지',B.locator('#resend').count()==1)
  T=page(cT); T.click('[data-tab=open]'); T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=20000)
  B.click('#resend'); B.wait_for_function("document.querySelector('#msg').innerText.includes('모두 보냈')",timeout=20000); check('교사 PC 켠 뒤 재전송 성공',True)
  T.wait_for_function("document.querySelector('#app').innerText.includes('제출 현황 2 / 10')",timeout=5000); check('제출 현황 2',True)
  T.click('[data-tab=result]'); txt=T.inner_text('#app'); check('살펴볼 학생 표시','살펴볼 학생' in txt)
  T.click('#presentBtn'); check('공개 선택 전에는 발표 안 열림',T.locator('#present').count()==0)
  T.locator('.ans').first.locator('text=답 비공개').click(); T.click('#presentBtn'); pt=T.inner_text('#present')
  check('발표: 고른 답 1개, 이름 숨김',T.locator('#present .pc').count()==1 and '—' not in pt,pt); T.screenshot(path=f'{SH}/t_present.png'); T.click('#present >> text=닫기')
  T.locator('.ans').first.locator('text=이름 숨김').click(); T.click('#presentBtn'); check('발표: 이름 공개','— ' in T.inner_text('#present')); T.click('#present >> text=닫기')
  T.screenshot(path=f'{SH}/t_result.png'); T.click('text=학생별'); check('학생별 보기','친구들이 뽑아 준 것' in T.inner_text('#app'))
  T.set_viewport_size({'width':390,'height':800})
  for t in ['roster','q','open','result','backup']:
      T.click(f'[data-tab={t}]'); check('교사 화면 휴대폰 폭 '+t,nowide(T))
  with T.expect_download() as d: T.click('text=백업 파일 저장')
  j=json.load(open(d.value.path())); check('백업에 답·열쇠 포함',len(j['responses'])==2 and j['keys']['priv'])
  br.close()
finally:
  PS.kill(); srv.shutdown()
print('errors',errs); print(sum(res),'/',len(res))
raise SystemExit(0 if res and all(res) and not errs else 1)

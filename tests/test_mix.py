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
  names=['가람','나래','다온','라온']
  T.fill('#rosterText','\n'.join(f'{i+1} {n}' for i,n in enumerate(names))); T.click('text=명단 적용')
  st=lambda: T.evaluate("JSON.parse(localStorage.sv_teacher)")
  T.click('#mode_year'); check('기본은 20문항, 관계도 탭 없음','20개 사용' in T.inner_text('#app') and T.locator('[data-tab=map]').count()==0 and T.locator('[data-add]').count()==5)
  T.click('[data-add="2"]'); check('관계 질문을 더하면 색칠도 함께','25개 사용' in T.inner_text('#app') and T.locator('[data-tab=map]').count()==1,T.inner_text('#app')[:300])
  ids=[q['id'] for q in st()['questions']]; check('색칠이 관계 질문보다 앞',ids.index('m0')<ids.index('m1') and ids[0]=='b1')
  T.click('[data-add="3"]'); T.click('[data-add="4"]'); T.click('[data-add="5"]'); txt=T.inner_text('#app')
  check('전부 더하면 39개와 경고','39개 사용' in txt and '지칠' in txt)
  check('학년말에서는 올해·새 학년으로 표시','이번 달' not in txt and '올해 칭찬하고 싶은' in txt and '새 학년 다짐' in txt)
  T.screenshot(path=f'{SH}/y_q.png')
  for g in (4,5): T.locator(f'.grp[data-g="{g}"] button').click()
  check('묶음 빼기','30개 사용' in T.inner_text('#app'),T.inner_text('#app')[:300])
  # 월말 색칠을 먼저 받아 두고 학년말과 비교
  def run(color_of):
      T.click('[data-tab=open]'); T.click('#openBtn'); T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=10000); link=T.inner_text('#link')
      c=ctx(390,800); g=page(c,link); time.sleep(1); g.fill('#no','1'); g.fill('#name','가람'); g.click('#go'); g.wait_for_selector('#next',timeout=10000)
      seen=[]
      for _ in range(60):
          head_=g.inner_text('.qhead'); seen.append((head_,g.locator('#noneBtn').count()))
          if g.locator('.crow').count():
              for n in (2,3,4): g.click(f'.crow[data-no="{n}"] [data-c="{color_of}"]')
          elif g.locator('input[data-c]').count(): g.fill(f'input[data-c=b]','3')
          elif g.locator('#noneBtn').count(): g.click('#noneBtn')
          elif g.locator('.names').count(): g.locator('.names button:not([disabled])').first.click()
          if g.locator('#text').count(): g.fill('#text','첫째 줄 열 글자 넘게 적음\n둘째 줄\n셋째 줄')
          if g.locator('#nothing').count(): g.click('#nothing')
          last=g.inner_text('#next')=='보내기'; g.click('#next')
          if last: break
          if g.inner_text('.qhead')==head_: raise Exception('멈춤 '+head_+g.inner_text('#msg'))
      g.wait_for_selector('#done',timeout=15000); c.close(); return seen
  T.click('#mode_month'); T.click('[data-tab=q]'); check('월말에는 추억 20문항 더하기 버튼','19개 사용' in T.inner_text('#app') and T.locator('[data-add="0"]').count()==1)
  run('g'); T.click('#mode_year')
  seen=run('b'); check('학년말+관계도 30문항 제출',len(seen)==30,len(seen))
  check('추억 문항엔 없음 버튼 없음, 칭찬엔 있음',all(n==0 for h_,n in seen[:20]) and any('칭찬' in h_ and n==1 for h_,n in seen))
  T.click('[data-tab=map]'); T.locator('svg.map .node[data-no="1"]').click(); p1=T.inner_text('#person'); check('학년말 관계도에서 월말 색칠과 비교','초록 → 파랑' in p1,p1[-400:])
  T.click('#mode_month'); T.click('[data-tab=backup]'); T.click('#closeBtn'); T.click('[data-tab=q]'); T.click('[data-add="0"]')
  check('월말에 추억 20문항 더하기','39개 사용' in T.inner_text('#app') and [q['id'] for q in st()['questions']][-1]=='b20')
  T.set_viewport_size({'width':390,'height':800}); check('문항 화면 휴대폰 폭',nowide(T))
  # 예전 저장 규칙(월말 perQ=3) 이어받기
  T.evaluate("(()=>{const d=JSON.parse(localStorage.sv_teacher);delete d.rules.praisePer;d.rules.perQ=3;d.open=false;localStorage.sv_teacher=JSON.stringify(d)})()")
  T.reload(); T.wait_for_selector('#intro',state='detached'); r=st()['rules']; check('예전 월말 규칙 이어받기',r['praisePer']==3 and r['perQ']==1,r)
  br.close()
finally:
  PS.kill(); srv.shutdown()
print('errors',errs); print(sum(res),'/',len(res))
raise SystemExit(0 if res and all(res) and not errs else 1)

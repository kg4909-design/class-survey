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
  T.click('#mode_month'); T.click('[data-tab=q]')
  check('설정은 처음에 켜져 있음',T.is_checked('#r_grow'))
  def openlink():
      T.click('[data-tab=open]')
      if '받는 중' not in T.inner_text('#status'): T.click('#openBtn')
      T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=10000); return T.inner_text('#link')
  def answer(g):
      if g.locator('.crow').count():
          for n in [x for x in (1,2,3,4) if g.locator(f'.crow[data-no="{x}"]').count()]: g.click(f'.crow[data-no="{n}"] [data-c="g"]')
      elif g.locator('input[data-c]').count(): g.fill('input[data-c=b]','3')
      elif g.locator('#noneBtn').count(): g.click('#noneBtn')
      elif g.locator('.names').count(): g.locator('.names button:not([disabled])').first.click()
      if g.locator('#text').count(): g.fill('#text','첫째 줄 열 글자 넘게 적음\n둘째 줄\n셋째 줄')
      if g.locator('#nothing').count(): g.click('#nothing')
  def run(no,w,h,tag):
      link=openlink(); c=ctx(w,h); g=page(c,link); time.sleep(1); g.fill('#no',str(no)); g.fill('#name',names[no-1]); g.click('#go'); g.wait_for_selector('#next',timeout=10000)
      log=[]; wide=[]
      for i in range(60):
          pet=g.locator('#pet'); src=g.locator('.qhead img').get_attribute('src'); 
          log.append((src, pet.inner_text().split() if pet.count() else [], 'up' in (pet.get_attribute('class') or '') if pet.count() else False, g.locator('.crow,input[data-c],#nothing').count()>0))
          wide.append(nowide(g))
          if tag and (i in (0,5,10,15)): g.screenshot(path=f'{SH}/grow_{tag}_{i}.png')
          if i==10:
              g.click('text=이전'); back=g.locator('.qhead img').get_attribute('src'); g.click('#next'); log.append(('back',back))
          answer(g); last=g.inner_text('#next')=='보내기'; head_=g.inner_text('.qhead h2'); g.click('#next')
          if last: break
          if g.inner_text('.qhead h2')==head_: raise Exception('멈춤 '+head_+g.inner_text('#msg'))
      try: g.wait_for_selector('#done',timeout=15000)
      except Exception: print('DBG',len(log),g.inner_text('#app')[:400]); raise
      time.sleep(.9); done=g.inner_text('#done'); dsrc=g.locator('#done img').get_attribute('src')
      if tag: g.screenshot(path=f'{SH}/grow_{tag}_done.png')
      c.close(); return log,done,dsrc,all(wide)
  log,done,dsrc,w=run(1,390,800,'m')
  back=[x for x in log if x[0]=='back'][0][1]; q=[x for x in log if x[0]!='back']; n=len(q)
  lv=[int(x[0][-5]) for x in q]
  check('19문항 제출, 1→4단계 순서대로',n==19 and lv==sorted(lv) and set(lv)=={1,2,3,4},lv)
  check('한 아이에게 한 마리',len({x[0][:-5] for x in q})==1 and q[0][0].startswith('art/rabbit'),q[0])
  check('절반 지점에서 Lv.3',lv[10]==3 and lv[9]==2,lv)
  check('이전으로 가도 단계 유지',back==q[10][0],(back,q[10][0]))
  check('튀는 효과는 단계가 오른 문항만, 민감 문항 제외',all(x[2]==(i>0 and lv[i]>lv[i-1]) and not (x[2] and x[3]) for i,x in enumerate(q) if not x[3]) and not any(x[2] and x[3] for x in q),[i for i,x in enumerate(q) if x[2]])
  check('한마디는 처음과 오른 문항에서만',[i for i,x in enumerate(q) if len(x[1])>1]==[i for i in range(n) if i==0 or lv[i]>lv[i-1]],[(i,x[1]) for i,x in enumerate(q) if len(x[1])>1])
  check('완료 화면 Lv.5 왕관',dsrc=='art/rabbit5.svg' and 'Lv.5' in done and '끝까지' in done,(dsrc,done))
  check('휴대폰 폭에서 안 넘침',w)
  T.click('[data-tab=q]'); check('답이 있어도 켜고 끌 수 있음',not T.is_disabled('#r_grow') and T.is_disabled('#r_noSelf'))
  T.click('#r_grow'); log,done,dsrc,w=run(2,1024,768,None)
  q=[x for x in log if x[0]!='back']
  check('끄면 예전처럼 번갈아 나오고 Lv 없음',all(not x[1] for x in q) and len({x[0] for x in q})==4 and dsrc=='art/friends.svg' and 'Lv' not in done,(q[:2],done))
  br.close()
finally:
  PS.kill(); srv.shutdown()
print('errors',errs); print(sum(res),'/',len(res))
raise SystemExit(0 if res and all(res) and not errs else 1)

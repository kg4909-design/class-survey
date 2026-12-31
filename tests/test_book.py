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
  
  names=['김가람','이나래','박다온','최라온']
  T.fill('#rosterText','\n'.join(f'{i+1} {n}' for i,n in enumerate(names))); T.click('text=명단 적용')
  st=lambda: T.evaluate("JSON.parse(localStorage.sv_teacher)")
  T.click('#mode_month')
  def month(color,ym,text):
      T.click('[data-tab=open]')
      if '받는 중' not in T.inner_text('#status'): T.click('#openBtn')
      T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=10000); link=T.inner_text('#link')
      for no in (1,2):
          c=ctx(390,800); g=page(c,link); time.sleep(1); g.fill('#no',str(no)); g.fill('#name',names[no-1]); g.click('#go'); g.wait_for_selector('#next',timeout=10000)
          for _ in range(60):
              if g.locator('.crow').count():
                  for n in (1,2,3,4):
                      if n!=no: g.click(f'.crow[data-no="{n}"] [data-c="{color}"]')
              elif g.locator('input[data-c]').count(): g.fill('input[data-c=b]','3')
              elif g.locator('.names').count():
                  b_=g.locator('.names button:not([disabled])'); b_.first.click()
                  if '2명' in g.inner_text('.qhead h2') and b_.count()>1: b_.nth(1).click()
              elif g.locator('#noneBtn').count(): g.click('#noneBtn')
              if g.locator('#text').count(): g.fill('#text',text+'\n둘째 줄\n셋째 줄')
              last=g.inner_text('#next')=='보내기'; h_=g.inner_text('.qhead h2'); g.click('#next')
              if last: break
              if g.inner_text('.qhead h2')==h_: raise Exception('멈춤 '+h_+g.inner_text('#msg'))
          g.wait_for_selector('#done',timeout=15000); c.close()
      T.click('[data-tab=result]'); T.fill('#closeYm',ym); T.click('#closeBtn')
  month('g','2027-03','나래랑 최라온이랑 같이 놀아서 즐거웠어요')
  d=st(); e=d['history'][0]
  check('마감하면 답·문항·명단까지 저장',len(e['responses'])==2 and e['ym']=='2027-03' and len(e['qs'])==19 and len(e['roster'])==4 and d['responses']=={})
  check('마감 뒤 모아보기로 이동',T.locator('#months').count()==1 and '3월' in T.inner_text('#months'))
  month('b','2027-04','나래랑 최라온이랑 같이 놀아서 즐거웠어요')
  txt=T.inner_text('#months'); check('월 버튼 두 개',txt.split()==['3월','4월'],txt)
  T.click('#months >> text=3월'); v=T.inner_text('.wrap'); check('3월 결과·관계도','3월 설문' in v and '반 전체 관계도' in v and '제출 2 / 4명' in v,v[:300])
  T.locator('details summary').first.click(); check('문항별 답 펼치기',T.locator('details[open] .ans').count()==2)
  T.click('#months >> text=4월'); T.locator('svg.map .node[data-no="2"]').click(); p1=T.inner_text('#person'); check('4월 관계도에서 지난달과 비교','초록 → 파랑' in p1,p1[-300:])
  T.screenshot(path=f'{SH}/book_month.png',full_page=True)
  T.click('#byStudent'); T.click('#students [data-no="2"]')
  f=T.inner_text('#flow'); rows={r.split('\t')[0]:r.split('\t')[1:] for r in f.split('\n') if '\t' in r}
  check('색 흐름표',rows.get('나를 초록으로 칠한 친구')==['1','0'] and rows.get('나를 파랑으로 칠한 친구')==['0','1'],rows)
  check('같은 글 표시',T.locator('.chip.same').count()>=3)
  T.fill('#memo','4월 상담: 짝 바꾸기 살펴보기'); T.click('#addMemo'); check('교사 메모 저장','짝 바꾸기' in T.inner_text('.memo') and len(st()['notes'])==1)
  n=T.locator('.pick').count(); 
  for i in range(n): T.locator('.pick').nth(i).check()
  priv=T.locator('.qcmp').filter(has_text='빨강').locator('.pick').count(); safe=T.locator('.qcmp').filter(has_text='도움이 필요').locator('.pick').count()
  check('민감 문항은 상담용에 못 넣음',n>0 and safe==0 and priv==0,(n,safe,priv))
  T.screenshot(path=f'{SH}/book_student.png',full_page=True)
  T.click('#counselBtn'); box=T.inner_text('#present'); T.screenshot(path=f'{SH}/book_counsel.png')
  check('상담용은 다른 이름을 가림',all(x not in box for x in ('김가람','가람','박다온','최라온','라온')) and '○○' in box and '이나래' in box,box[:500])
  check('상담용에 색·메모·마음 안전 없음','파랑' not in box and '빨강' not in box and '짝 바꾸기' not in box and '도움이 필요' not in box,box)
  T.click('#closeCounsel'); check('닫기',T.locator('#present').count()==0)
  T.set_viewport_size({'width':390,'height':800}); check('학생별 휴대폰 폭',nowide(T)); T.screenshot(path=f'{SH}/book_phone.png')
  T.click('#byMonth'); check('월별 휴대폰 폭',nowide(T))
  T.set_viewport_size({'width':1280,'height':850})
  T.click('#mode_year'); T.click('[data-tab=book]'); check('학년말 화면에서도 월 기록이 보임','4월' in T.inner_text('#months'))
  T.click('#mode_month'); T.click('[data-tab=book]')
  T.reload(); T.wait_for_selector('#intro',state='detached'); T.click('[data-tab=book]'); check('새로고침 뒤에도 남음','3월' in T.inner_text('#months'))
  # 예전 방식 기록(색칠만)
  T.evaluate("(()=>{const d=JSON.parse(localStorage.sv_teacher);d.history.unshift({at:new Date(2027,0,5).getTime(),colors:{'1':{'2':'y'}}});localStorage.sv_teacher=JSON.stringify(d)})()")
  T.reload(); T.wait_for_selector('#intro',state='detached'); T.click('[data-tab=book]'); T.click('#byMonth'); T.click('#months >> text=1월'); check('예전 색칠 기록도 열림','색칠만' in T.inner_text('.wrap') and T.locator('svg.map').count()==1)
  T.click('#delRec'); check('기록 하나 지우기','1월' not in T.inner_text('#months') and len(st()['history'])==2)
  T.click('[data-tab=backup]'); T.click('#wipeBtn'); d=st(); check('모두 지우기(명단은 유지)',d['history']==[] and d['notes']=={} and len(d['roster'])==4)
  br.close()
finally:
  PS.kill(); srv.shutdown()
print('errors',errs); print(sum(res),'/',len(res))
raise SystemExit(0 if res and all(res) and not errs else 1)

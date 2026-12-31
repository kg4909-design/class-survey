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
  names=['가람','나래','다온','라온','마루','바다']
  T.fill('#rosterText','\n'.join(f'{i+1} {n}' for i,n in enumerate(names))); T.click('text=명단 적용')
  check('모드 버튼 2개',T.locator('#mode_month').count()==1 and T.locator('#mode_year').count()==1)
  T.click('#mode_year'); check('학년말 버튼 → 20문항 바로 표시','20개 사용' in T.inner_text('#app') and T.locator('.qrow').count()==20)
  T.click('#mode_month'); txt=T.inner_text('#app'); check('월말 버튼 → 19문항, 다섯 묶음','19개 사용' in txt and T.locator('.grp').count()==5,txt[:300]); T.screenshot(path=f'{SH}/m_q.png')
  T.locator('.grp').first.locator('button').click(); check('색칠 빼면 관계 질문도 빠짐','14개 사용' in T.inner_text('#app'),T.inner_text('#app')[:300]); T.locator('.grp').first.locator('button').click()
  T.click('[data-tab=open]'); T.click('#openBtn'); T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=10000); link=T.inner_text('#link')
  # 색 배정: 1-2 서로 파랑, 3-4 서로 빨강, 6번은 파랑을 못 받음
  def color(me,no):
      if {me,no}=={1,2}: return 'b'
      if {me,no}=={3,4}: return 'r'
      if no==6: return 'r' if me in(1,2,3) else 'y'
      return 'b' if no==(me%5)+1 else 'g'
  def fill(g,me,month_check=False):
      g.fill('#no',str(me)); g.fill('#name',names[me-1]); g.click('#go'); g.wait_for_selector('.crow',timeout=10000)
      if month_check:
          g.click('#next'); check('색 안 고르면 안내','색' in g.inner_text('#msg'))
      others=[n for n in range(1,7) if n!=me]
      for n in others: g.click(f'.crow[data-no="{n}"] [data-c="{color(me,n)}"]')
      if month_check: g.screenshot(path=f'{SH}/m_color.png'); check('색칠 화면 휴대폰 넘침 없음',nowide(g))
      for step in range(30):
          if g.locator('input[data-c]').count():
              if month_check:
                  g.fill('input[data-c=b]','1'); g.click('#next'); check('예상 인원 합계 검사','5명' in g.inner_text('#msg'),g.inner_text('#app'))
              for c,v in zip('bgyr',[2,3,0,0]): g.fill(f'input[data-c={c}]',str(v))
          elif g.locator('.names').count():
              g.locator('.names button:not([disabled])').first.click()
              if '2명' in g.inner_text('.qhead') and g.locator('.names button').count()>1: g.locator('.names button:not(.on)').first.click()
          if g.locator('#nothing').count():
              if me==5 and '힘들게' in g.inner_text('.qhead'): g.fill('#text','시험용: 쉬는 시간에 자꾸 밀어요')
              else: g.click('#nothing')
          elif g.locator('#text').count():
              g.fill('#text','첫째 줄 열 글자 넘게 적음\n둘째 줄\n셋째 줄')
          if month_check and '고마웠던' in g.inner_text('.qhead'):
              g.click('#noneBtn'); check('없음 선택: 친구 해제·까닭 칸 숨김',g.locator('.names button.on').count()==0 and g.locator('#text').count()==0)
              g.locator('.names button').first.click(); check('친구를 누르면 없음 해제',g.locator('#text').count()==1 and 'on' not in (g.get_attribute('#noneBtn','class') or ''))
              g.click('#noneBtn'); g.screenshot(path=f'{SH}/m_none.png')
          if month_check and '더 친해지고' in g.inner_text('.qhead'): g.click('#noneBtn')
          last=g.inner_text('#next')=='보내기'
          before=g.inner_text('.qhead') if g.locator('.qhead').count() else ''
          g.click('#next')
          if last: g.wait_for_selector('#done',timeout=15000); return step+1
          if g.inner_text('.qhead')==before: raise Exception('멈춤 '+before+' '+g.inner_text('#msg'))
  for me in range(1,7):
      c=ctx(390,800); g=page(c,link); time.sleep(1); got=fill(g,me,me==1)
      if me==1: check('학생이 19문항 끝까지',got==19,got)
      c.close()
  T.wait_for_function("document.querySelector('#app').innerText.includes('제출 현황 6 / 6')",timeout=8000); check('6명 제출 저장',True)
  T.click('[data-tab=result]'); txt=T.inner_text('#app')
  check('없음 답이 결과에 표시','(해당하는 친구 없음)' in txt)
  check('마음 안전 답이 맨 위에',T.locator('#safeBox').count()==1 and '밀어요' in T.inner_text('#safeBox') and '1건' in T.inner_text('#safeBox'),txt[:500])
  check('비공개 문항은 발표 잠금','발표 화면에 올릴 수 없음' in txt)
  T.screenshot(path=f'{SH}/m_result.png')
  for b in T.locator('button:has-text("답 전체 공개/해제")').all(): pass
  n=T.locator('button:has-text("답 전체 공개/해제")').count(); check('공개 버튼은 칭찬·돌아보기 10문항에만',n==10,n)
  for i in range(n): T.locator('button:has-text("답 전체 공개/해제")').nth(i).click()
  T.click('#presentBtn'); seen=[]
  while True:
      seen.append(T.inner_text('#present h1'))
      nx=T.locator('#present >> text=다음 ▶')
      if nx.is_disabled(): break
      nx.click()
  check('발표에는 색칠·관계·안전 문항 없음',len(seen)==10 and not any(('색' in x) or ('빨강' in x) or ('힘들게' in x) or ('파랑' in x) for x in seen),seen); T.click('#present >> text=닫기')
  T.click('[data-tab=map]'); check('관계도 점 6개',T.locator('svg.map .node').count()==6); l1=T.locator('svg.map line').count(); T.click('button[data-c=r]'); check('빨강 선 켜기',T.locator('svg.map line').count()>l1); T.click('button[data-c=r]')
  w=T.inner_text('#watch'); check('살펴볼 학생: 파랑 못 받음·서로 빨강','바다' in w and '다온 ↔ 라온' in w,w)
  check('빨강 몰림은 꺼진 상태로 시작','3개 이상' not in w); T.click('#heavyBtn'); check('빨강 몰림 보기','바다' in T.inner_text('#watch') and '3개 이상' in T.inner_text('#watch'))
  T.screenshot(path=f'{SH}/m_map.png')
  T.locator('svg.map .node[data-no="1"]').click(); p1=T.inner_text('#person'); check('학생 한 명 보기','서로 파랑인 친구' in p1 and '나래' in p1 and '예상 2명' in p1,p1[:600]); T.screenshot(path=f'{SH}/m_person.png',full_page=True)
  T.set_viewport_size({'width':390,'height':800})
  for t in ['roster','q','open','result','map','backup']:
      T.click(f'[data-tab={t}]'); check('교사 화면 휴대폰 폭 '+t,nowide(T))
  T.set_viewport_size({'width':1280,'height':850})
  # 학년말로 바꿔도 월말 답은 남는다
  T.click('#mode_year'); check('학년말은 따로(제출 0)',T.evaluate("Object.keys(JSON.parse(localStorage.sv_teacher).responses).length")==0)
  T.click('#mode_month'); check('월말 답 유지',T.evaluate("Object.keys(JSON.parse(localStorage.sv_teacher).responses).length")==6)
  # 다음 달: 새로 시작하면 색칠 기록이 비교용으로 남는다
  T.click('[data-tab=backup]'); T.click('#closeBtn')
  d=T.evaluate("JSON.parse(localStorage.sv_teacher)"); check('지난달 색칠 보관',len(d['history'])==1 and len(d['history'][0]['colors'])==6 and not d['responses'])
  T.click('[data-tab=open]'); T.click('#openBtn'); T.wait_for_function("document.querySelector('#status').innerText.includes('받는 중')",timeout=10000); link=T.inner_text('#link')
  old=color
  def color2(me,no): return 'g' if (me,no)==(1,2) else old(me,no)
  color=color2
  c=ctx(390,800); g=page(c,link); time.sleep(1); fill(g,1); c.close()
  T.click('[data-tab=map]'); p1=T.inner_text('#person'); check('지난번과 달라진 관계','파랑 → 초록' in p1,p1[-600:])
  # 예전 저장 자료(모드 없음) 이어받기
  T.evaluate("(()=>{const d=JSON.parse(localStorage.sv_teacher);for(const k of ['mode','other','history'])delete d[k];d.open=false;d.questions=d.questions.slice(0,0);d.questions=[{id:'b1',text:'옛 문항',type:'pick',on:true}];d.responses={};localStorage.sv_teacher=JSON.stringify(d)})()")
  T.reload(); T.wait_for_selector('#intro',state='detached'); T.click('[data-tab=q]'); check('예전 자료 이어받기','옛 문항' in T.inner_text('#app') and 'on' in T.get_attribute('#mode_year','class'))
  br.close()
finally:
  PS.kill(); srv.shutdown()
print('errors',errs); print(sum(res),'/',len(res))
raise SystemExit(0 if res and all(res) and not errs else 1)

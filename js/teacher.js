/* 선생님 화면: 명단 → 문항·규칙 → 설문 열기 → 결과·발표 → 백업. 모든 자료는 이 PC 브라우저에만 저장 */
(function (S) {
  'use strict';
  var h = S.h, KEY = 'sv_teacher', D, tab = 'roster', peer = null, status = 'off', root, byQ = true, fails = {}, retryT = 0;

  /* 월말과 학년말은 문항·답·링크를 따로 보관하고, 명단만 함께 쓴다 */
  var PER = ['title', 'room', 'sid', 'open', 'questions', 'rules', 'responses', 'reveal', 'history'];
  function freshSet(mode) {
    var m = mode === 'month';
    return { title: m ? '우리 반 설문조사 (월말)' : '우리 반 설문조사', room: S.rand(12), sid: S.rand(6), open: false, questions: m ? S.monthQuestions() : S.baseQuestions(),
      rules: { noSelf: true, maxSame: 3, perQ: 1, praisePer: 3, minReason: 10, usePin: false, grow: true }, responses: {}, reveal: {}, history: [] };
  }
  function fresh() { return Object.assign({ mode: 'year', other: {}, grade: '', relay: true, keys: null, roster: [] }, freshSet('year')); }
  /* 예전 저장 자료: 월말은 perQ가 칭찬 인원이었으므로 praisePer로 옮긴다 */
  function migRules(r, month) { if (r && r.grow == null) r.grow = true; if (r && r.praisePer == null) { r.praisePer = month ? r.perQ : 3; if (month) r.perQ = 1; } }
  function migrate(x) {
    x.mode = x.mode || 'year'; x.other = x.other || {}; x.history = x.history || [];
    migRules(x.rules, x.mode === 'month'); if (x.other.month) migRules(x.other.month.rules, true); if (x.other.year) migRules(x.other.year.rules, false);
    return x;
  }
  /* 학년말에 월말 묶음을 넣으면 "이번 달"을 "올해"로 바꿔 보여 준다 */
  function label(q, mode) { return (mode || D.mode) === 'year' && q.id.charAt(0) === 'm' ? q.text.replace(/이번 달에/g, '올해').replace(/이번 달/g, '올해').replace(/다음 달/g, '새 학년') : q.text; }
  function order() { return D.mode === 'month' ? [1, 2, 3, 4, 5, 0, 6] : [0, 1, 2, 3, 4, 5, 6]; }
  function blockQs(g) { return (g === 0 ? S.baseQuestions() : S.monthQuestions().filter(function (q) { return q.group === g; })); }
  function addBlock(g) {
    var need = g === 2 ? [1, 2] : [g];   // 관계 질문은 색칠이 있어야 한다
    need.forEach(function (k) {
      var have = D.questions.filter(function (q) { return S.group(q) === k; });
      if (have.length) have.forEach(function (q) { q.on = true; }); else D.questions = D.questions.concat(blockQs(k));
    });
    var o = order();   // 색칠이 관계 질문보다 앞에 오도록 묶음 순서로 정렬
    D.questions.sort(function (a, b) { return o.indexOf(S.group(a)) - o.indexOf(S.group(b)); });
  }
  function hasColor() { return usedQs().some(function (q) { return q.type === 'color'; }); }
  function lastColors(list) { return list.filter(function (e) { return Object.keys(e.colors || {}).length; }).pop() || null; }
  /* 지난 색칠: 학년말에서는 마지막 월말 색칠과 비교한다 */
  function prevColors() {
    var m = D.mode === 'year' && D.other.month;
    if (m) {
      var cq = m.questions.find(function (q) { return q.type === 'color'; }), colors = {}, at = 0;
      if (cq) Object.keys(m.responses).forEach(function (no) { var a = m.responses[no].answers[cq.id]; if (a) { colors[no] = a.colors; at = Math.max(at, m.responses[no].at); } });
      if (at) return { at: at, colors: colors };
      return lastColors(m.history || []);
    }
    return lastColors(D.history);
  }
  function switchMode(m) {
    if (m !== D.mode) {
      if (D.open && !confirm('지금 열려 있는 설문이 닫혀요. 바꿀까요?')) return;
      stopHost(); D.open = false;
      var keep = {}; PER.forEach(function (k) { keep[k] = D[k]; }); D.other[D.mode] = keep;
      var next = D.other[m] || freshSet(m); PER.forEach(function (k) { D[k] = next[k]; }); delete D.other[m];
      D.mode = m; persist();
    }
    tab = 'q'; render(); window.scrollTo(0, 0);
  }
  /* 색칠 문항을 빼면 색을 바탕으로 한 질문도 함께 빠진다 */
  function usedQs(set, mode) {
    var on = (set || D).questions.filter(function (q) { return q.on; }), color = on.some(function (q) { return q.type === 'color'; });
    return on.filter(function (q) { return color || (q.type !== 'rel' && q.type !== 'guess'); }).map(function (q) { return Object.assign({}, q, { text: label(q, mode) }); });
  }
  /* 지금 받은 답을 '모아보기'에 저장하고 새 설문을 연다. 저장에 실패하면 아무것도 바꾸지 않는다 */
  function archive(ym) {
    var before = JSON.stringify(D), at = Date.now();
    if (count()) {
      var qs = activeQs().map(function (q) { return { id: q.id, text: q.text, type: q.type, from: q.from, group: S.group(q) }; });
      var cq = qs.find(function (q) { return q.type === 'color'; }), colors = {};
      if (cq) Object.keys(D.responses).forEach(function (no) { var a = D.responses[no].answers[cq.id]; if (a) colors[no] = a.colors; });
      var responses = {}; Object.keys(D.responses).forEach(function (no) { responses[no] = { at: D.responses[no].at, answers: D.responses[no].answers }; });
      D.history = D.history.concat([{ id: S.rand(8), at: at, ym: ym || S.ymOf(at), colors: colors, qs: qs, roster: D.roster.map(function (s) { return { no: s.no, name: s.name }; }), responses: responses }]);
    }
    D.open = false; D.responses = {}; D.reveal = {}; D.sid = S.rand(6); D.room = S.rand(12);
    if (!S.save(KEY, D)) { D = JSON.parse(before); alert('저장 공간이 부족해 마감하지 못했어요. 답은 그대로 있습니다. 백업한 뒤 모아보기에서 오래된 기록을 지워 주세요.'); return false; }
    return true;
  }
  function closeCard() {
    var last = Object.values(D.responses).reduce(function (m, r) { return Math.max(m, r.at); }, 0);
    var ym = h('input', { type: 'month', id: 'closeYm', style: 'width:auto;margin:0', value: S.ymOf(last || Date.now()) });
    return h('div', { class: 'card noprint', id: 'closeCard' }, h('h2', null, count() ? '이번 설문 마감' : '새 설문 시작'),
      h('p', { class: 'sub' }, count() ? '받은 답 ' + count() + '건을 "모아보기"에 저장하고 새 설문을 시작합니다. 명단과 문항은 남고 링크는 새로 바뀝니다.' : '명단과 문항은 남기고 링크를 새로 바꿉니다.'),
      h('div', { class: 'row' }, count() > 0 && h('span', null, '몇 월 설문인가요?'), count() > 0 && ym,
        h('button', { class: 'pri', id: 'closeBtn', onclick: function () {
          var n = count();
          if (!confirm(n ? '답 ' + n + '건을 저장하고 새 설문을 시작할까요?' + (n < D.roster.length ? ' 아직 ' + (D.roster.length - n) + '명이 내지 않았어요.' : '') : '새 설문을 시작할까요? 학생 링크가 바뀝니다.')) return;
          stopHost(); if (archive(ym.value) && n) tab = 'book'; render(); window.scrollTo(0, 0);
        } }, count() ? '마감하고 저장' : '새 설문 시작')));
  }
  function persist() { if (!S.save(KEY, D)) alert('저장 공간이 부족해요. 백업 탭에서 파일로 저장해 주세요.'); }
  function set(fn) { fn(); persist(); render(); }
  function activeQs() { return usedQs(); }
  function nameOf(no) { var s = D.roster.find(function (x) { return x.no === no; }); return s ? s.name : no + '번(명단에 없음)'; }
  function count() { return Object.keys(D.responses).length; }

  /* 연결 상태가 바뀔 때는 '설문 열기' 탭만 다시 그린다(다른 탭에서 쓰던 글이 지워지지 않게) */
  function showStatus() { if (tab === 'open') render(); }

  /* ── 학생 태블릿 받기 ── */
  async function host() {
    stopHost();
    if (!D.open) return;
    status = 'wait';
    var opt = await S.peerOpt(D.relay);
    if (!D.open || peer) return;
    var p = peer = new window.Peer(S.peerId(D.room), opt);
    p.on('open', function () { status = 'ready'; showStatus(); });
    p.on('connection', function (c) { c.on('data', function (m) { handle(c, m).catch(function (e) { console.error(e); }); }); });
    p.on('disconnected', function () { if (peer === p && !p.destroyed) { status = 'wait'; showStatus(); setTimeout(function () { if (peer === p && p.disconnected && !p.destroyed) p.reconnect(); }, 3000); } });
    p.on('error', function (e) {
      if (peer !== p || (e && e.type === 'peer-unavailable')) return;
      status = e && e.type === 'unavailable-id' ? 'dup' : 'error'; showStatus();
      clearTimeout(retryT); retryT = setTimeout(host, 5000);
    });
  }
  function stopHost() { clearTimeout(retryT); var p = peer; peer = null; status = 'off'; if (p) p.destroy(); }

  function verify(who) {
    var s = D.roster.find(function (x) { return x.no === who.no; });
    var f = fails[who.no] || (fails[who.no] = { n: 0, t: 0 });
    if (f.n >= 6 && Date.now() - f.t < 60000) return '여러 번 틀렸어요. 1분 뒤에 다시 해 주세요.';
    if (!s || S.norm(s.name) !== S.norm(who.name) || (D.rules.usePin && String(who.pin) !== s.pin)) {
      f.n = Date.now() - f.t > 60000 ? 1 : f.n + 1; f.t = Date.now();
      return '번호' + (D.rules.usePin ? ', 이름, 확인번호' : '와 이름') + '을 다시 확인해 주세요.';
    }
    f.n = 0; return '';
  }
  function bundle() {
    return { sid: D.sid, title: D.title, rules: D.rules, questions: activeQs().map(function (q) { return { id: q.id, text: q.text, type: q.type, from: q.from, lines: q.lines, max: S.group(q) === 3 ? D.rules.praisePer : D.rules.perQ,
        none: q.type === 'rel' || (q.type === 'pick' && (S.group(q) === 3 || (D.mode === 'month' && S.group(q) === 6))) }; }),
      roster: D.roster.map(function (s) { return { no: s.no, name: s.name }; }), pub: D.keys.pub };
  }
  async function handle(c, m) {
    if (!m || typeof m !== 'object') return;
    var reply = function (r) { r.id = m.id; if (c.open) c.send(r); };
    if (!D.open) return reply({ ok: false, err: '선생님이 설문을 닫았어요.' });
    if (m.t === 'hello') return reply({ ok: true, title: D.title, usePin: D.rules.usePin, sid: D.sid });
    if (m.t === 'join') {
      var who = { no: parseInt(m.no, 10), name: m.name, pin: m.pin }, err = verify(who);
      if (err) return reply({ ok: false, err: err });
      if (D.responses[who.no]) return reply({ ok: false, err: '이 번호는 이미 제출했어요. 내가 낸 것이 아니라면 선생님께 말해 주세요.' });
      return reply({ ok: true, bundle: bundle() });
    }
    if (m.t === 'submit') {
      var body;
      try { if (JSON.stringify(m.box).length > 100000) throw 0; body = await S.open(D.keys.priv, m.box); }
      catch (e) { return reply({ ok: false, err: '답을 읽지 못했어요. 선생님께 알려 주세요.' }); }
      if (body.sid !== D.sid) return reply({ ok: false, err: '지난 설문의 답이라 받을 수 없어요. 선생님께 알려 주세요.' });
      var old = D.responses[body.no];
      if (old && old.subId === body.subId) return reply({ ok: true });   // 받았다는 답이 끊겨서 다시 보낸 경우
      var e2 = verify(body) || (old ? '이 번호는 이미 제출했어요. 선생님께 말해 주세요.' : '') || S.check(bundle(), body.no, body.answers);
      if (e2) return reply({ ok: false, err: e2 });
      D.responses[body.no] = { subId: body.subId, at: Date.now(), answers: body.answers };
      if (!S.save(KEY, D)) { delete D.responses[body.no]; return reply({ ok: false, err: '선생님 PC의 저장 공간이 부족해요.' }); }
      reply({ ok: true });
      if (tab === 'open' || tab === 'result') render();
    }
  }

  /* ── 1. 명단 ── */
  function parseRoster(text) {
    var out = [], seen = {}, auto = 0, bad = [];
    text.split(/\n/).forEach(function (line) {
      var t = line.trim(); if (!t || /^번호/.test(t)) return;
      var m = t.match(/^(\d+)\s*(?:번|[.,\t)])?\s*(\S.*)$/);
      var no = m ? +m[1] : auto + 1, name = (m ? m[2] : t).trim().slice(0, 20);
      auto = Math.max(auto, no);
      if (seen[no]) bad.push(no); seen[no] = 1;
      out.push({ no: no, name: name, pin: String(1000 + crypto.getRandomValues(new Uint16Array(1))[0] % 9000) });
    });
    return { list: out.sort(function (a, b) { return a.no - b.no; }), bad: bad };
  }
  function vRoster() {
    var ta = h('textarea', { rows: 10, id: 'rosterText', placeholder: '1 김하늘\n2 이바다\n(엑셀에서 번호·이름 두 칸을 복사해 붙여 넣어도 됩니다)', value: D.roster.map(function (s) { return s.no + ' ' + s.name; }).join('\n') });
    return h('div', { class: 'card' }, h('h2', null, '우리 반 명단'),
      h('div', { class: 'row' }, h('input', { type: 'text', class: 'grow', value: D.grade, placeholder: '예: 5학년 2반', onchange: function (e) { D.grade = e.target.value; persist(); } })),
      h('p', { class: 'sub' }, '한 줄에 한 명씩 "번호 이름"으로 적어 주세요.'), ta,
      h('button', { class: 'pri', onclick: function () {
        var r = parseRoster(ta.value);
        if (r.bad.length) return alert('번호가 겹쳐요: ' + r.bad.join(', '));
        var lost = Object.keys(D.responses).filter(function (no) { return !r.list.some(function (s) { return s.no === +no; }); });
        if (lost.length && !confirm('이미 제출한 ' + lost.join(', ') + '번이 새 명단에 없어요. 그래도 바꿀까요?')) return;
        set(function () { r.list.forEach(function (s) { var o = D.roster.find(function (x) { return x.no === s.no && x.name === s.name; }); if (o) s.pin = o.pin; }); D.roster = r.list; });
      } }, '명단 적용'),
      h('p', { class: D.roster.length ? 'ok' : 'sub' }, D.roster.length ? '✔ ' + D.roster.length + '명이 적용되어 있어요.' : '아직 명단이 없어요.'));
  }

  /* ── 2. 문항·규칙 ── */
  function vQuestions() {
    var locked = count() > 0, r = D.rules;
    var text = h('input', { type: 'text', class: 'grow', id: 'newQ', maxlength: 100, placeholder: '추가할 문항을 적어 주세요' });
    var type = h('select', { id: 'newType', style: 'width:auto' }, h('option', { value: 'pick' }, '친구 고르기'), h('option', { value: 'write' }, '글쓰기'));
    function num(label, key, min, max) {
      return h('label', { class: 'row' }, h('span', { class: 'grow' }, label), h('input', { type: 'number', class: 'short', id: 'r_' + key, min: min, max: max, value: r[key], disabled: locked,
        onchange: function (e) { set(function () { r[key] = Math.min(max, Math.max(min, parseInt(e.target.value, 10) || 0)); }); } }));
    }
    function flag(label, key, free) { return h('label', { class: 'row' }, h('input', { type: 'checkbox', id: 'r_' + key, checked: r[key], disabled: locked && !free, onchange: function (e) { set(function () { r[key] = e.target.checked; }); } }), label); }
    var max = S.maxSame(r, activeQs(), D.roster.length);
    var missing = order().filter(function (g) { return g < 6 && !D.questions.some(function (q) { return S.group(q) === g; }); });
    function row(q) {
      var i = D.questions.indexOf(q);
      return h('div', { class: 'qrow' + (q.on ? '' : ' off') }, h('span', { class: 't' }, (i + 1) + '. ' + label(q) + (q.type === 'write' && D.mode === 'year' ? ' (글쓰기)' : '')),
        h('button', { class: 'sm' + (q.on ? ' on' : ''), disabled: locked, 'aria-pressed': q.on, onclick: function () { set(function () { q.on = !q.on; }); } }, q.on ? '넣음' : '뺌'),
        q.id[0] === 'c' && h('button', { class: 'sm', disabled: locked, onclick: function () { set(function () { D.questions.splice(i, 1); }); } }, '삭제'));
    }
    return [locked && h('p', { class: 'warn' }, '제출한 답이 있어 문항과 규칙은 바꿀 수 없어요. 바꾸려면 결과 탭에서 "마감하고 저장"을 먼저 눌러 주세요.'),
      h('div', { class: 'card' }, h('h2', null, '설문 제목'), h('input', { type: 'text', id: 'title', value: D.title, maxlength: 40, onchange: function (e) { set(function () { D.title = e.target.value.trim() || '우리 반 설문'; }); } })),
      missing.length > 0 && h('div', { class: 'card', id: 'addBlocks' }, h('h2', null, '묶음 더하기'), h('p', { class: 'sub' }, '누르면 아래 문항에 더해집니다. 뺄 때는 "묶음 빼기"를 누르세요.'),
        h('div', { class: 'row' }, missing.map(function (g) { return h('button', { 'data-add': g, disabled: locked, onclick: function () { set(function () { addBlock(g); }); } }, '+ ' + S.GROUPS[g]); }))),
      h('div', { class: 'card' }, h('h2', null, '문항 (' + activeQs().length + '개 사용)'),
        activeQs().length > 30 && h('p', { class: 'warn' }, '문항이 ' + activeQs().length + '개라 학생이 지칠 수 있어요. 묶음을 빼거나 두 번에 나눠 해 주세요.'),
        hasColor() && h('p', { class: 'sub' }, '관계 색칠이 들어 있어요. 학생들이 서로의 화면을 보지 않게 자리를 띄워 주세요.'),
        h('div', { class: 'row' }, h('button', { class: 'sm', disabled: locked, onclick: function () { set(function () { D.questions.forEach(function (q) { q.on = true; }); }); } }, '모두 넣기'),
          h('button', { class: 'sm', disabled: locked, onclick: function () { set(function () { D.questions.forEach(function (q) { q.on = false; }); }); } }, '모두 빼기')),
        order().map(function (g) {
          var list = D.questions.filter(function (q) { return S.group(q) === g; });
          if (!list.length) return null;
          var all = list.every(function (q) { return q.on; });
          return [h('div', { class: 'row grp', 'data-g': g }, h('h3', { class: 'grow' }, S.GROUPS[g]), h('button', { class: 'sm', disabled: locked, onclick: function () { set(function () { if (all) list.forEach(function (q) { q.on = false; }); else if (g === 6) list.forEach(function (q) { q.on = true; }); else addBlock(g); }); } }, all ? '묶음 빼기' : '묶음 넣기')), list.map(row)];
        }),
        !hasColor() && D.questions.some(function (q) { return q.on && (q.type === 'rel' || q.type === 'guess'); }) && h('p', { class: 'warn' }, '관계 색칠을 빼면 관계 질문과 관계도도 함께 빠집니다.'),
        h('div', { class: 'row', style: 'margin-top:10px' }, text, type, h('button', { disabled: locked, onclick: function () {
          if (!text.value.trim()) return;
          set(function () { D.questions.push({ id: 'c' + S.rand(5), text: text.value.trim(), type: type.value, on: true }); });
        } }, '문항 추가'))),
      h('div', { class: 'card' }, h('h2', null, '선택 규칙'), flag('자기 자신은 고를 수 없음', 'noSelf'),
        num('같은 친구를 고를 수 있는 횟수 (0 = 제한 없음)', 'maxSame', 0, 30), num('한 문항에서 고를 수 있는 인원', 'perQ', 1, 5), D.questions.some(function (q) { return S.group(q) === 3; }) && num('칭찬 문항에서 고를 수 있는 인원', 'praisePer', 1, 5), num('이유 최소 글자 수 (0 = 안 써도 됨)', 'minReason', 0, 50),
        max > r.maxSame && D.roster.length > 0 && h('p', { class: 'sub' }, '친구 수에 비해 문항이 많아 실제로는 ' + max + '번까지 허용됩니다.'),
        flag('개인 확인번호 4자리도 입력하게 하기 (대신 제출 막기)', 'usePin'),
        flag('동물 친구가 자라며 진행도 보여 주기', 'grow', true))];
  }

  /* ── 3. 설문 열기 ── */
  function link() { return location.origin + location.pathname + '#s=' + D.room + (D.relay ? '' : '.d'); }
  function vOpen() {
    var ready = D.roster.length > 0 && activeQs().length > 0;
    var say = { off: ['sub', '설문이 닫혀 있어요.'], wait: ['sub', '연결 준비 중…'], ready: ['ok', '● 받는 중입니다. 이 창을 닫지 말고, PC가 절전되지 않게 해 주세요.'], dup: ['warn', '다른 탭이나 창에서 이 설문이 이미 열려 있어요. 하나만 남겨 주세요.'], error: ['warn', '연결 서버에 닿지 못했어요. 인터넷을 확인해 주세요. 다시 시도하는 중…'] }[status];
    var qr = null;
    if (D.open) { var q = window.qrcode(0, 'M'); q.addData(link()); q.make(); qr = h('img', { class: 'qr', alt: '학생 접속 QR', src: q.createDataURL(6, 12) }); }
    return [h('div', { class: 'card' }, h('h2', null, '설문 받기'),
      !ready && h('p', { class: 'warn' }, '먼저 명단을 적용하고 문항을 1개 이상 넣어 주세요.'),
      h('button', { class: 'pri', id: 'openBtn', disabled: !ready, onclick: async function () {
        if (!D.keys) D.keys = await S.makeKeys();
        set(function () { D.open = !D.open; }); host(); render();
      } }, D.open ? '설문 닫기' : '설문 열기'),
      h('p', { class: say[0], id: 'status' }, say[1]),
      D.open && [qr, h('div', { class: 'link', id: 'link' }, link()), h('button', { class: 'sm', onclick: function () { navigator.clipboard.writeText(link()).then(function () { alert('링크를 복사했어요.'); }); } }, '링크 복사')],
      h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: D.relay, onchange: function (e) { set(function () { D.relay = e.target.checked; }); host(); } }), '학교망이 직접 연결을 막으면 중계 서버를 거치기 (답은 저장되지 않음)')),
      h('div', { class: 'card' }, h('h2', null, '제출 현황 ' + count() + ' / ' + D.roster.length),
        h('div', { class: 'bar' }, h('i', { style: 'width:' + (D.roster.length ? count() / D.roster.length * 100 : 0) + '%' })),
        h('p', { class: 'sub' }, '✔ 표시된 학생을 누르면 제출을 지워 다시 낼 수 있게 합니다.'),
        h('div', { class: 'chips' }, D.roster.map(function (s) {
          var done = !!D.responses[s.no];
          return done ? h('button', { class: 'sm chip ok', onclick: function () { if (confirm(s.name + ' 학생의 제출을 지울까요? 지운 답은 되돌릴 수 없어요.')) set(function () { delete D.responses[s.no]; }); } }, '✔ ' + s.no + ' ' + s.name)
            : h('span', { class: 'chip' }, s.no + ' ' + s.name);
        }))),
      D.rules.usePin && D.roster.length > 0 && h('div', { class: 'card' }, h('h2', null, '개인 확인번호'), h('button', { class: 'sm', onclick: printPins }, '쪽지 인쇄'))];
  }
  function printPins() {
    var box = h('div', { id: 'present', style: 'background:#fff;color:#000' }, h('div', { class: 'noprint row' }, h('button', { onclick: function () { window.print(); } }, '인쇄'), h('button', { onclick: function () { box.remove(); document.body.classList.remove('pins'); } }, '닫기')),
      h('div', { class: 'names' }, D.roster.map(function (s) { return h('div', { style: 'border:1px dashed #777;padding:10px;text-align:center' }, s.no + '번 ' + s.name, h('br'), h('b', null, '확인번호 ' + s.pin)); })));
    document.body.classList.add('pins'); document.body.appendChild(box);
  }

  /* ── 4. 결과 ── */
  function rv(qid, no) { return D.reveal[qid + '_' + no] || { a: false, n: false }; }
  function setRv(qid, no, k, v) { var o = rv(qid, no); o[k] = v; D.reveal[qid + '_' + no] = o; }
  function answersFor(q) { return D.roster.filter(function (s) { return D.responses[s.no] && D.responses[s.no].answers[q.id]; }).map(function (s) { return { s: s, a: D.responses[s.no].answers[q.id] }; }); }
  function body(q, a) {
    if (q.type === 'write' || q.type === 'safe') return a.text;
    if (q.type === 'color') return S.COLORS.map(function (c) { var l = Object.keys(a.colors || {}).filter(function (no) { return a.colors[no] === c[0]; }); return c[1] + ' ' + l.length + (l.length ? ' (' + l.map(function (n) { return nameOf(+n); }).join(', ') + ')' : ''); }).join(' / ');
    if (q.type === 'guess') return S.COLORS.map(function (c) { return c[1] + ' ' + ((a.n || {})[c[0]] || 0); }).join(' · ');
    if (!(a.picks || []).length) return '(해당하는 친구 없음)';
    return '→ ' + a.picks.map(nameOf).join(', ') + (a.reason ? ' : ' + a.reason : '');
  }
  function toggles(q, no) {
    var o = rv(q.id, no);
    if (S.PRIVATE[q.type]) return h('span', { class: 'row sub noprint' }, '🔒 발표 화면에 올릴 수 없음');
    return h('span', { class: 'row noprint' },
      h('button', { class: 'sm' + (o.a ? ' on' : ''), onclick: function () { set(function () { setRv(q.id, no, 'a', !o.a); }); } }, o.a ? '답 공개' : '답 비공개'),
      h('button', { class: 'sm' + (o.n ? ' on' : ''), onclick: function () { set(function () { setRv(q.id, no, 'n', !o.n); }); } }, o.n ? '이름 공개' : '이름 숨김'));
  }
  function vResult() {
    var qs = activeQs(), got = {};
    Object.values(D.responses).forEach(function (r) { qs.forEach(function (q) { var a = r.answers[q.id]; if (q.type === 'pick' && a && a.picks) a.picks.forEach(function (p) { got[p] = (got[p] || 0) + 1; }); }); });
    var none = qs.some(function (q) { return q.type === 'pick'; }) ? D.roster.filter(function (s) { return !got[s.no]; }) : [];
    var safe = [];
    qs.forEach(function (q) { if (q.type === 'safe') answersFor(q).forEach(function (x) { if (!/^\s*(없어요|없음|없습니다|x|X)?[.!\s]*$/.test(x.a.text)) safe.push(h('div', { class: 'ans' }, h('b', null, x.s.name), ' ', h('span', { class: 'sub' }, q.text), h('br'), x.a.text)); }); });
    var head = h('div', { class: 'card noprint' }, h('div', { class: 'row' },
      h('button', { class: byQ ? 'on' : '', onclick: function () { byQ = true; render(); } }, '문항별'),
      h('button', { class: byQ ? '' : 'on', onclick: function () { byQ = false; render(); } }, '학생별'),
      h('button', { onclick: function () { window.print(); } }, '인쇄'),
      h('button', { class: 'pri', id: 'presentBtn', onclick: present }, '발표 화면 열기')),
      h('p', { class: 'sub' }, '처음에는 모두 비공개입니다. 이 화면에는 쓴 사람이 모두 보이므로, 교실 화면에는 "발표 화면"만 띄워 주세요.'));
    if (!count()) return [head, h('p', null, '아직 제출한 학생이 없어요.')];
    var alone = none.length ? h('div', { class: 'card' }, h('h2', { class: 'warn' }, '살펴볼 학생 (아직 아무에게도 뽑히지 않음)'), h('p', null, none.map(function (s) { return s.name; }).join(', ')), h('p', { class: 'sub' }, '선생님에게만 보입니다.' + (count() < D.roster.length ? ' 아직 다 내지 않아 바뀔 수 있어요.' : ''))) : null;
    var title = h('h1', { class: 'printonly' }, D.title + ' ' + D.grade);
    if (safe.length) head = [head, h('div', { class: 'card alert noprint', id: 'safeBox' }, h('h2', { class: 'warn' }, '먼저 확인해 주세요 (마음 안전 답 ' + safe.length + '건)'), safe, h('p', { class: 'sub' }, '선생님에게만 보입니다. 상담과 신고는 학교 절차를 따라 주세요.'))];
    head = [closeCard(), head];
    if (byQ) return [head, title, alone, qs.map(function (q, i) {
      var list = answersFor(q);
      function all(k) { var on = !list.every(function (x) { return rv(q.id, x.s.no)[k]; }); set(function () { list.forEach(function (x) { setRv(q.id, x.s.no, k, on); }); }); }
      var tally = {}; list.forEach(function (x) { (q.type === 'pick' && x.a.picks || []).forEach(function (p) { tally[p] = (tally[p] || 0) + 1; }); });
      return h('div', { class: 'card' }, h('h2', null, (i + 1) + '. ' + q.text),
        !S.PRIVATE[q.type] && h('div', { class: 'row noprint' }, h('button', { class: 'sm', onclick: function () { all('a'); } }, '답 전체 공개/해제'), h('button', { class: 'sm', onclick: function () { all('n'); } }, '이름 전체 공개/해제')),
        q.type === 'pick' && h('p', { class: 'sub' }, Object.keys(tally).sort(function (a, b) { return tally[b] - tally[a]; }).map(function (p) { return nameOf(+p) + ' ' + tally[p]; }).join(' · ')),
        list.map(function (x) { return h('div', { class: 'ans' }, h('b', null, x.s.name), ' ', body(q, x.a), toggles(q, x.s.no)); }));
    })];
    return [head, title, alone, D.roster.map(function (s) {
      var mine = D.responses[s.no], recv = [];
      D.roster.forEach(function (w) { var r = D.responses[w.no]; if (r) qs.forEach(function (q) { var a = r.answers[q.id]; if (q.type === 'pick' && a && a.picks && a.picks.indexOf(s.no) >= 0) recv.push(h('div', { class: 'ans' }, h('span', { class: 'sub' }, q.text), h('br'), (a.reason || '(이유 없음)') + ' — ' + w.name)); }); });
      return h('div', { class: 'card' }, h('h2', null, s.no + ' ' + s.name), h('h3', null, '친구들이 뽑아 준 것 (' + recv.length + ')'), recv.length ? recv : h('p', { class: 'sub' }, '없음'),
        h('h3', null, '내가 쓴 답'), mine ? qs.map(function (q) { var a = mine.answers[q.id]; return a ? h('div', { class: 'ans' }, h('span', { class: 'sub' }, q.text), h('br'), body(q, a)) : null; }) : h('p', { class: 'sub' }, '미제출'));
    })];
  }

  /* 발표 화면: 공개로 고른 답만 보여 주고, 득표수와 순위는 보여 주지 않는다 */
  function present() {
    var qs = activeQs().filter(function (q) { return !S.PRIVATE[q.type] && answersFor(q).some(function (x) { return rv(q.id, x.s.no).a && !x.a.none; }); }), i = 0;
    if (!qs.length) return alert('먼저 공개할 답을 골라 주세요.');
    var box = h('div', { id: 'present' });
    function draw() {
      var q = qs[i];
      var list = answersFor(q).filter(function (x) { return rv(q.id, x.s.no).a && !x.a.none; });
      list.sort(function (a, b) { return (a.a.reason || a.a.text || '').localeCompare(b.a.reason || b.a.text || ''); });   // 번호 순서로 누가 썼는지 짐작하지 못하게
      box.replaceChildren(h('div', { class: 'row' }, h('button', { disabled: i === 0, onclick: function () { i--; draw(); } }, '◀ 이전'), h('button', { disabled: i === qs.length - 1, onclick: function () { i++; draw(); } }, '다음 ▶'), h('button', { onclick: function () { box.remove(); } }, '닫기')),
        h('h1', null, q.text), h('div', { class: 'cards' }, list.map(function (x) {
          return h('div', { class: 'pc' }, q.type === 'pick' && h('b', null, x.a.picks.map(nameOf).join(', ')), h('div', null, q.type === 'write' ? x.a.text : x.a.reason), h('div', { class: 'sub' }, rv(q.id, x.s.no).n ? '— ' + x.s.name : ''));
        })));
    }
    draw(); document.body.appendChild(box);
  }

  /* ── 5. 백업 ── */
  function download() {
    var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(D)], { type: 'application/json' })), download: '우리반설문 백업 ' + new Date().toISOString().slice(0, 10) + '.json' });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function vBackup() {
    var file = h('input', { type: 'file', id: 'restore', accept: '.json', onchange: function (e) {
      var f = e.target.files[0]; if (!f) return;
      f.text().then(function (t) {
        var x = JSON.parse(t); if (!x.room || !Array.isArray(x.roster) || !Array.isArray(x.questions)) throw 0;
        if (!confirm('지금 자료를 백업 파일 내용으로 바꿀까요?')) return;
        stopHost(); D = migrate(x); D.open = false; persist(); render();
      }).catch(function () { alert('백업 파일을 읽지 못했어요.'); });
    } });
    return [h('div', { class: 'card' }, h('h2', null, '파일로 저장하기'), h('p', { class: 'sub' }, '명단, 답, 모아둔 기록, 교사 메모, 암호 열쇠가 모두 들어 있습니다. 학생 정보이므로 선생님만 보는 곳에 두세요.'), h('button', { class: 'pri', onclick: download }, '백업 파일 저장')),
      h('div', { class: 'card' }, h('h2', null, '불러오기'), file),
      closeCard(),
      h('div', { class: 'card' }, h('h2', null, '모아둔 기록 지우기'), h('p', { class: 'sub' }, '학년이 끝나면 지워 주세요. 마감해 둔 설문과 교사 메모가 모두 사라집니다. 먼저 백업해 두세요.'),
        h('button', { id: 'wipeBtn', onclick: function () {
          if (!confirm('마감해 둔 설문과 교사 메모를 모두 지울까요? 되돌릴 수 없어요.')) return;
          set(function () { D.history = []; Object.values(D.other).forEach(function (o) { o.history = []; }); D.notes = {}; });
        } }, '모아둔 기록 모두 지우기'))];
  }

  function render() {
    var y = window.scrollY, tabs = [['roster', '① 명단'], ['q', '② 문항·규칙'], ['open', '③ 설문 열기'], ['result', '④ 결과·발표']].concat(hasColor() ? [['map', '⑤ 관계도'], ['book', '⑥ 모아보기'], ['backup', '⑦ 백업']] : [['book', '⑤ 모아보기'], ['backup', '⑥ 백업']]);
    if (tab === 'map' && !hasColor()) tab = 'result';
    var view = { roster: vRoster, q: vQuestions, open: vOpen, result: vResult, backup: vBackup, book: function () { return S.bookView(D, { render: render, persist: persist, liveQs: usedQs }); }, map: function () { return S.mapView(D, activeQs(), nameOf, render, prevColors()); } }[tab]();
    var el = h('div', { class: 'wrap' }, h('div', { class: 'row noprint' }, h('img', { src: 'art/chick.svg', alt: '', style: 'width:46px' }), h('h1', { class: 'grow' }, '우리 반 설문조사'),
      h('button', { class: 'sm', 'data-act': 'feedback', onclick: function () { window.BWJ.openFb('우리 반 설문조사', 'v1'); } }, '💬 오류·요청·질문'), h('a', { class: 'badge', href: 'https://www.instagram.com/bwj_class/', target: '_blank', rel: 'noopener' }, h('img', { src: 'bwj_logo.jpg', alt: '배우자교실' }))),
      h('div', { class: 'modes noprint' }, [['month', '월말 설문조사', '관계도 · 칭찬 · 마음 안전'], ['year', '학년말 설문조사', '친구 추억 20문항']].map(function (m) {
        return h('button', { class: D.mode === m[0] ? 'on' : '', id: 'mode_' + m[0], 'aria-pressed': D.mode === m[0], onclick: function () { switchMode(m[0]); } }, h('b', null, m[1]), h('small', null, m[2]));
      })),
      h('div', { class: 'tabs noprint' }, tabs.map(function (t) { return h('button', { class: tab === t[0] ? 'on' : '', 'data-tab': t[0], onclick: function () { tab = t[0]; render(); window.scrollTo(0, 0); } }, t[1]); })), view);
    root.replaceChildren(el); window.scrollTo(0, y);
  }
  S.teacher = function (el) {
    root = el; D = migrate(S.load(KEY) || fresh()); persist(); render(); host();
    window.BWJ.watch();   // 선생님 답장이 오면 의견 버튼에 빨간 점을 띄운다
    window.addEventListener('beforeunload', function (e) { if (D.open) { e.preventDefault(); e.returnValue = ''; } });
  };
})(window.SV);

/* 학생 화면: 번호·이름 입력 → 한 문항씩 → 보내기. 실패하면 암호화해 보관하고 다시 보낸다 */
(function (S) {
  'use strict';
  var h = S.h, root, room, relay, DK, PK, draft = null, info = null, busy = false, seq = 0, shownLv = 0;
  var PETS = ['bear', 'rabbit', 'cat', 'chick'], CHEER = ['반가워!', '좋아, 잘하고 있어!', '절반 왔어!', '조금만 더!', '끝까지 해냈어!'];
  /* 자라는 친구: 번호마다 한 마리로 고정하고, 지나온 비율에 따라 1~4단계(다 보내면 5단계) */
  function petSrc(no, lv) { return 'art/' + PETS[no % 4] + lv + '.svg'; }

  /* 선생님 PC에 한 번 묻고 답을 받는다(연결 → 전송 → 응답 → 끊기) */
  function ask(msg) {
    return new Promise(async function (resolve) {
      var p, done = false, id = ++seq;
      function end(r) { if (done) return; done = true; clearTimeout(t); setTimeout(function () { if (p) p.destroy(); }, 200); resolve(r); }
      var t = setTimeout(function () { end({ net: true }); }, window.SV_TIMEOUT || 12000);
      try {
        p = new window.Peer(await S.peerOpt(relay));
        p.on('error', function () { end({ net: true }); });
        p.on('open', function () {
          var c = p.connect(S.peerId(room), { reliable: true, serialization: 'json' });
          c.on('open', function () { c.send(Object.assign({ id: id }, msg)); });
          c.on('data', function (r) { if (r && r.id === id) end(r); });
          c.on('close', function () { end({ net: true }); });
        });
      } catch (e) { end({ net: true }); }
    });
  }
  var NET = '선생님 컴퓨터에 연결하지 못했어요. 선생님 화면이 "받는 중"인지 확인해 주세요.';
  function pending() { return S.load(PK) || []; }
  function page() { var el = h('div', { class: 'wrap' }, [].slice.call(arguments)); root.replaceChildren(el); window.scrollTo(0, 0); }

  /* 보관 중인 답 보내기 */
  async function flush() {
    if (busy) return ''; busy = true; var msg = '';
    var list = pending();
    for (var i = 0; i < list.length; i++) {
      var r = await ask({ t: 'submit', box: list[i].box });
      if (r.ok) S.save(PK, pending().filter(function (x) { return x.subId !== list[i].subId; }));
      else msg = r.net ? NET : r.err;
    }
    busy = false; return msg;
  }

  function start(note) {
    var saved = S.load(DK), wait = pending();
    var no = h('input', { type: 'number', id: 'no', inputmode: 'numeric', placeholder: '번호' });
    var name = h('input', { type: 'text', id: 'name', placeholder: '이름', autocomplete: 'off' });
    var pin = h('input', { type: 'password', id: 'pin', inputmode: 'numeric', maxlength: 4, placeholder: '확인번호 4자리', autocomplete: 'off' });
    var usePin = (info && info.usePin) || (saved && saved.bundle.rules.usePin);
    var out = h('p', { class: 'warn', id: 'msg' }, note || '');
    async function go() {
      var n = parseInt(no.value, 10);
      if (!n || !name.value.trim()) { out.textContent = '번호와 이름을 모두 적어 주세요.'; return; }
      /* 이 태블릿에 쓰던 글이 있으면 같은 사람만 이어 쓸 수 있다(연결이 끊겨도 가능) */
      var mine = saved && saved.me.no === n && S.norm(saved.me.name) === S.norm(name.value) && (!saved.bundle.rules.usePin || saved.me.pin === pin.value);
      if (pending().some(function (w) { return w.no === n; })) { out.textContent = '이 번호는 보내지 못한 답이 있어요. 위의 "다시 보내기"를 눌러 주세요.'; return; }
      out.textContent = '확인하는 중…';
      var r = await ask({ t: 'join', no: n, name: name.value, pin: pin.value });
      if (r.ok) {
        var same = mine && saved.bundle.sid === r.bundle.sid;
        draft = { me: { no: n, name: name.value.trim(), pin: pin.value }, bundle: r.bundle, answers: same ? saved.answers : {}, step: same ? Math.min(saved.step, r.bundle.questions.length - 1) : 0 };
      } else if (r.net && mine) draft = saved;
      else { out.textContent = r.net ? NET : r.err; return; }
      keep(); shownLv = 0;
      for (var lv = 1; lv <= 5; lv++) new Image().src = petSrc(n, lv);   // 중간에 연결이 끊겨도 그림이 나오게 미리 받는다
      question('');
    }
    page(
      wait.length ? h('div', { class: 'card' }, h('h2', { class: 'warn' }, '아직 보내지 못한 답이 ' + wait.length + '개 있어요'),
        h('p', null, wait.map(function (w) { return w.no + '번 ' + w.name; }).join(', ')),
        h('button', { class: 'pri', id: 'resend', onclick: async function () { out.textContent = '보내는 중…'; var m = await flush(); start(m || '✔ 모두 보냈어요.'); } }, '다시 보내기')) : null,
      h('div', { class: 'card hero' }, h('img', { src: 'art/friends.svg', alt: '' }), h('h1', null, (info && info.title) || (saved && saved.bundle.title) || '우리 반 설문조사'),
        h('p', null, '반가워요! 내 번호와 이름을 적어 주세요.'),
        h('p', { class: 'sub' }, '선생님은 누가 무엇을 썼는지 볼 수 있어요. 선생님이 고른 답은 발표할 수 있어요. 급하거나 힘든 일은 선생님께 바로 말해 주세요.'),
        no, name, usePin ? pin : null, h('button', { class: 'pri', id: 'go', onclick: go }, '시작하기'), out));
  }
  function keep() { if (!S.save(DK, draft)) alert('이 태블릿에는 임시 저장을 할 수 없어요. 화면을 닫지 말고 끝까지 써 주세요.'); }

  function question(note) {
    var b = draft.bundle, i = draft.step, q = b.questions[i], a = draft.answers[q.id] || (draft.answers[q.id] = q.type === 'pick' || q.type === 'rel' ? { picks: [], reason: '' } : q.type === 'color' ? { colors: {} } : q.type === 'guess' ? { n: {} } : { text: '' });
    var chooses = q.type === 'pick' || q.type === 'rel';
    var pool = q.type === 'rel' ? S.pool(b, draft.me.no, draft.answers, q) : b.roster.filter(function (s) { return !(b.rules.noSelf && s.no === draft.me.no); });
    var limit = q.type === 'rel' ? (q.from === 'r' ? pool.length : 2) : q.max || b.rules.perQ;
    if (q.type === 'rel') a.picks = a.picks.filter(function (p) { return pool.some(function (s) { return s.no === p; }); });   // 색을 바꾸면 고른 친구도 맞춘다
    var max = S.maxSame(b.rules, b.questions, b.roster.length), used = {};
    b.questions.forEach(function (o) { if (o.id !== q.id && o.type === 'pick') ((draft.answers[o.id] || {}).picks || []).forEach(function (p) { used[p] = (used[p] || 0) + 1; }); });
    var out = h('p', { class: 'warn', id: 'msg' }, note || '');
    var grid = chooses && pool.length > 0 && h('div', { class: 'names' }, pool.map(function (s) {
      var on = a.picks.indexOf(s.no) >= 0, full = q.type === 'pick' && !on && max && (used[s.no] || 0) >= max;
      return h('button', { class: on ? 'on' : '', disabled: full, 'data-no': s.no, 'aria-pressed': on, onclick: function () {
        if (on) a.picks.splice(a.picks.indexOf(s.no), 1);
        else if (limit === 1) a.picks = [s.no];
        else if (a.picks.length < limit) a.picks.push(s.no);
        else { out.textContent = limit + '명까지 고를 수 있어요.'; return; }
        a.none = false; keep(); var y = window.scrollY; question(''); window.scrollTo(0, y);
      } }, s.no + ' ' + s.name);
    }));
    var text = null;
    if (!(q.type === 'color' || q.type === 'guess' || (q.type === 'rel' && !pool.length) || (q.none && a.none))) {
      var field = chooses ? 'reason' : 'text';
      text = h('textarea', { id: 'text', maxlength: 300, placeholder: chooses ? '고른 까닭을 적어 주세요' + (b.rules.minReason ? ' (' + b.rules.minReason + '자 이상)' : '') : '여기에 적어 주세요', oninput: function (e) { a[field] = e.target.value; keep(); } });
      text.value = a[field] || '';
    }
    var extra = null;
    if (q.type === 'safe') extra = h('div', null, h('p', { class: 'sub' }, '선생님만 봐요. 발표하지 않아요.'), h('button', { class: 'sm', id: 'nothing', onclick: function () { a.text = '없어요'; text.value = a.text; keep(); } }, '없어요'));
    if (q.type === 'color') extra = h('div', null, h('p', { class: 'sub' }, '선생님만 봐요. 발표하지 않아요.'),
      h('ul', { class: 'legend' }, S.COLORS.map(function (c) { return h('li', null, h('b', { style: 'color:' + c[3] }, '● ' + c[1]), ' ' + c[2]); })),
      pool.map(function (s) {
        return h('div', { class: 'crow', 'data-no': s.no }, h('span', { class: 't' }, s.no + ' ' + s.name), S.COLORS.map(function (c) {
          var on = a.colors[s.no] === c[0];
          return h('button', { class: 'cbtn' + (on ? ' sel' : ''), style: '--c:' + c[3], 'data-c': c[0], 'aria-pressed': on, onclick: function () { a.colors[s.no] = c[0]; keep(); var y = window.scrollY; question(''); window.scrollTo(0, y); } }, c[1]);
        }));
      }));
    if (q.type === 'guess') extra = h('div', null, h('p', { class: 'sub' }, '네 색을 더해 ' + pool.length + '명이 되게 적어 주세요.'),
      S.COLORS.map(function (c) { return h('label', { class: 'row' }, h('b', { class: 'grow', style: 'color:' + c[3] }, '● ' + c[1]), h('input', { type: 'number', class: 'short', 'data-c': c[0], inputmode: 'numeric', min: 0, max: pool.length, value: a.n[c[0]] == null ? '' : a.n[c[0]], oninput: function (e) { a.n[c[0]] = e.target.value === '' ? 0 : Number(e.target.value); keep(); } })); }));
    if (q.type === 'rel' && !pool.length) extra = h('p', { class: 'ok' }, '해당하는 친구가 없어요. "다음"을 눌러 주세요.');
    var noneBtn = q.none && !(q.type === 'rel' && !pool.length) && h('button', { id: 'noneBtn', class: a.none ? 'on' : '', 'aria-pressed': !!a.none, onclick: function () {
      a.none = !a.none; if (a.none) a.picks = [];
      keep(); var y = window.scrollY; question(''); window.scrollTo(0, y);
    } }, '해당하는 친구 없음');
    var last = i === b.questions.length - 1;
    /* 이전으로 돌아가도 단계는 내려가지 않는다. 민감한 문항에서는 움직이지 않고 조용히 바꾼다 */
    var face;
    if (b.rules.grow !== false) {
      draft.top = Math.max(draft.top || 0, i);
      var lv = Math.min(4, 1 + Math.floor(draft.top / b.questions.length * 4));
      var up = shownLv > 0 && lv > shownLv && ['color', 'guess', 'rel', 'safe'].indexOf(q.type) < 0;
      if (i === 0 || (shownLv > 0 && lv > shownLv)) draft.cheer = i;   // 한마디는 처음과 단계가 오른 문항에서만
      shownLv = lv; keep();
      face = h('div', { class: 'pet' + (up ? ' up' : ''), id: 'pet' }, h('img', { src: petSrc(draft.me.no, lv), alt: '' }), h('b', null, 'Lv.' + lv), draft.cheer === i && h('small', null, CHEER[lv - 1]));
    } else face = h('img', { src: 'art/' + PETS[i % 4] + '.svg', alt: '' });
    /* 지금 문항까지만 검사한다 */
    function problem() { return S.check({ rules: Object.assign({}, b.rules, { maxSame: max }), roster: b.roster, questions: b.questions.slice(0, i + 1) }, draft.me.no, draft.answers); }
    page(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('span', { class: 'grow sub' }, draft.me.no + '번 ' + draft.me.name), h('span', { class: 'sub' }, (i + 1) + ' / ' + b.questions.length),
        h('button', { class: 'sm', onclick: function () { draft = null; start('쓰던 답은 남아 있어요. 같은 번호와 이름으로 이어 쓸 수 있어요.'); } }, '잠깐 가리기')),
      h('div', { class: 'bar' }, h('i', { style: 'width:' + (i + 1) / b.questions.length * 100 + '%' })),
      h('div', { class: 'qhead' }, face, h('h2', null, q.text)),
      grid && h('p', { class: 'sub' }, '친구를 눌러 고르세요' + (limit > 1 ? ' (최대 ' + limit + '명)' : '') + (q.type === 'pick' && max ? '. 같은 친구는 ' + max + '번까지' : '') + '.' + (q.type === 'rel' ? ' 선생님만 봐요.' : '')),
      extra && q.type !== 'safe' ? extra : null, grid, q.type === 'safe' ? extra : null, noneBtn, text, out,
      h('div', { class: 'row' }, h('button', { disabled: i === 0, onclick: function () { draft.step--; keep(); question(''); } }, '이전'), h('span', { style: 'flex:1' }),
        h('button', { class: 'pri', id: 'next', onclick: function () {
          var e = problem(); if (e) { out.textContent = e; return; }
          if (!last) { draft.step++; keep(); question(''); return; }
          if (confirm('보낼까요? 보낸 뒤에는 고칠 수 없어요.')) send();
        } }, last ? '보내기' : '다음'))));
  }

  async function send() {
    page(h('div', { class: 'card' }, h('h2', null, '보내는 중…')));
    draft.bundle.questions.forEach(function (q) { var a = draft.answers[q.id]; if (q.none && a && a.none) a.reason = ''; });
    var subId = S.rand(10);
    var box = await S.seal(draft.bundle.pub, { sid: draft.bundle.sid, subId: subId, no: draft.me.no, name: draft.me.name, pin: draft.me.pin, answers: draft.answers });
    if (!S.save(PK, pending().concat([{ subId: subId, no: draft.me.no, name: draft.me.name, box: box }]))) return question('이 태블릿에 저장하지 못했어요. 선생님께 알려 주세요.');
    var r = await ask({ t: 'submit', box: box });
    if (r.ok) {
      var done = draft.bundle.rules.grow !== false ? h('div', { class: 'pet big up', id: 'pet' }, h('img', { src: petSrc(draft.me.no, 5), alt: '' }), h('b', null, 'Lv.5'), h('small', null, CHEER[4])) : h('img', { src: 'art/friends.svg', alt: '' });
      S.save(PK, pending().filter(function (x) { return x.subId !== subId; })); S.drop(DK); draft = null;
      return page(h('div', { class: 'card hero', id: 'done' }, done, h('h1', { class: 'ok' }, '✔ 보냈어요!'), h('p', null, '수고했어요. 태블릿을 선생님 안내대로 정리해 주세요.'), h('button', { onclick: function () { start(''); } }, '다른 친구 시작하기')));
    }
    if (!r.net) {   // 규칙에 맞지 않아 거절된 경우: 보관함에서 빼고 고칠 수 있게
      S.save(PK, pending().filter(function (x) { return x.subId !== subId; }));
      return question(r.err);
    }
    S.drop(DK); draft = null;
    start('아직 보내지 못했어요. 답은 암호화해 이 태블릿에 남겨 두었어요. "다시 보내기"를 눌러 주세요.');
  }

  S.student = async function (el, roomId, useRelay) {
    root = el; room = roomId; relay = useRelay; DK = 'sv_draft_' + room; PK = 'sv_wait_' + room;
    start('연결하는 중…');
    var r = await ask({ t: 'hello' });
    if (r.ok) info = r;
    var msg = r.ok ? '' : r.net ? NET : r.err;
    if (r.ok && pending().length) msg = await flush();
    /* 이미 이름을 적기 시작했다면 화면을 다시 그리지 않는다 */
    var typed = ['no', 'name', 'pin'].some(function (id) { var e = document.getElementById(id); return e && e.value; });
    if (draft) return;
    if (!typed || (r.ok && r.usePin && !document.getElementById('pin'))) start(msg);
    else { var m = document.getElementById('msg'); if (m && m.textContent === '연결하는 중…') m.textContent = msg; }
  };
})(window.SV);

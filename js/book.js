/* 모아보기: 마감해 둔 설문을 월별·학생별로 다시 본다. 선생님 화면에만 나온다 */
(function (S) {
  'use strict';
  var h = S.h;
  var view = 'month', recKey = null, who = null, picked = {};
  var NOPE = /^\s*(없어요|없음|없습니다|x|X)?[.!\s]*$/;

  /* ── 저장된 설문 모으기 ── */
  function ymOf(at) { var d = new Date(at); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
  S.ymOf = ymOf;
  function lastAt(res) { return Object.keys(res).reduce(function (m, k) { return Math.max(m, res[k].at); }, 0); }
  /* 예전 기록은 색칠만 남아 있으므로 같은 모양으로 바꿔 준다 */
  function normal(e, mode, D, i) {
    var r = { key: mode + ':' + (e.id || 'old' + e.at), mode: mode, index: i, at: e.at, ym: e.ym || ymOf(e.at), qs: e.qs, roster: e.roster || D.roster, responses: e.responses, entry: e };
    if (!r.responses) {
      r.colorsOnly = true; r.qs = [{ id: 'm0', type: 'color', group: 1, text: '친구마다 색을 하나씩 골라 주세요.' }]; r.responses = {};
      Object.keys(e.colors || {}).forEach(function (no) { r.responses[no] = { at: e.at, answers: { m0: { colors: e.colors[no] } } }; });
    }
    return r;
  }
  function records(D, liveQs) {
    var out = [];
    ['month', 'year'].forEach(function (mode) {
      var set = D.mode === mode ? D : D.other[mode];
      if (!set) return;
      (set.history || []).forEach(function (e, i) { out.push(normal(e, mode, D, i)); });
      if (Object.keys(set.responses).length) {
        var at = lastAt(set.responses);
        out.push({ key: mode + ':live', live: true, mode: mode, at: at, ym: ymOf(at), qs: liveQs(set, mode), roster: D.roster, responses: set.responses });
      }
    });
    out.sort(function (a, b) { return a.ym === b.ym ? a.at - b.at : a.ym < b.ym ? -1 : 1; });
    var years = {}; out.forEach(function (r) { years[r.ym.slice(0, 4)] = 1; });
    var seen = {};
    out.forEach(function (r) {
      var t = (Object.keys(years).length > 1 ? r.ym.slice(2, 4) + '년 ' : '') + Number(r.ym.slice(5)) + '월' + (r.mode === 'year' ? ' 학년말' : '');
      seen[t] = (seen[t] || 0) + 1;
      r.label = t + (seen[t] > 1 ? ' (' + seen[t] + ')' : '') + (r.live ? ' · 저장 전' : '');
    });
    return out;
  }

  /* ── 학생 찾기와 답 읽기 ── */
  function find(rec, s) {
    return rec.roster.find(function (x) { return x.no === s.no && S.norm(x.name) === S.norm(s.name); }) || rec.roster.find(function (x) { return S.norm(x.name) === S.norm(s.name); }) || null;
  }
  function namer(rec) { return function (no) { var s = rec.roster.find(function (x) { return x.no === +no; }); return s ? s.name : no + '번'; }; }
  function body(q, a, name) {
    if (q.type === 'write' || q.type === 'safe') return a.text || '';
    if (q.type === 'color') return S.COLORS.map(function (c) { var l = Object.keys(a.colors || {}).filter(function (no) { return a.colors[no] === c[0]; }); return c[1] + ' ' + l.length + (l.length ? ' (' + l.map(name).join(', ') + ')' : ''); }).join(' / ');
    if (q.type === 'guess') return S.COLORS.map(function (c) { return c[1] + ' ' + ((a.n || {})[c[0]] || 0); }).join(' · ');
    if (!(a.picks || []).length) return '(해당하는 친구 없음)';
    return '→ ' + a.picks.map(name).join(', ') + (a.reason ? ' : ' + a.reason : '');
  }
  /* 두 글이 거의 같은지: 두 글자 묶음이 80% 넘게 겹치면 같다고 본다 */
  function alike(a, b) {
    function norm(t) { return String(t || '').normalize('NFC').replace(/[\s.,!?~ㅎㅋ]+/g, ''); }
    a = norm(a); b = norm(b);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.length < 8 || b.length < 8) return false;
    var m = {}, hit = 0;
    for (var i = 0; i < a.length - 1; i++) { var g = a.substr(i, 2); m[g] = (m[g] || 0) + 1; }
    for (var j = 0; j < b.length - 1; j++) { var k = b.substr(j, 2); if (m[k]) { m[k]--; hit++; } }
    return 2 * hit / (a.length + b.length - 2) >= 0.8;
  }
  function written(q, a) { return q.type === 'write' || q.type === 'safe' ? a.text : q.type === 'pick' || q.type === 'rel' ? a.reason : ''; }

  /* ── 월별 보기 ── */
  function monthView(D, recs, ctx) {
    var rec = recs.find(function (r) { return r.key === recKey; }) || recs[recs.length - 1];
    recKey = rec.key;
    var name = namer(rec), done = Object.keys(rec.responses).length;
    var prev = null;
    for (var i = recs.indexOf(rec) - 1; i >= 0 && !prev; i--) {
      var cq = recs[i].qs.find(function (q) { return q.type === 'color'; }), colors = {};
      if (cq) Object.keys(recs[i].responses).forEach(function (no) { var a = recs[i].responses[no].answers[cq.id]; if (a) colors[no] = a.colors; });
      if (Object.keys(colors).length) prev = { at: recs[i].at, colors: colors };
    }
    var head = h('div', { class: 'card noprint' }, h('div', { class: 'row', id: 'months' }, recs.map(function (r) {
      return h('button', { class: r === rec ? 'on' : '', 'data-rec': r.key, onclick: function () { recKey = r.key; ctx.render(); } }, r.label);
    })));
    var info = h('div', { class: 'card' }, h('h2', null, rec.label + ' 설문'), h('p', { class: 'sub' }, '제출 ' + done + ' / ' + rec.roster.length + '명' + (rec.colorsOnly ? ' · 예전에 저장한 기록이라 색칠만 남아 있어요.' : '')),
      !rec.live && h('div', { class: 'row noprint' }, h('span', { class: 'sub' }, '몇 월 설문인지 고치기'),
        h('input', { type: 'month', id: 'recYm', style: 'width:auto;margin:0', value: rec.ym, onchange: function (e) { if (!e.target.value) return; rec.entry.ym = e.target.value; ctx.persist(); ctx.render(); } }),
        h('button', { class: 'sm', id: 'delRec', onclick: function () {
          if (!confirm(rec.label + ' 기록을 지울까요? 되돌릴 수 없어요.')) return;
          var set = D.mode === rec.mode ? D : D.other[rec.mode]; set.history.splice(rec.index, 1); recKey = null; ctx.persist(); ctx.render();
        } }, '이 기록 지우기')));
    var safe = [];
    rec.qs.forEach(function (q) { if (q.type === 'safe') rec.roster.forEach(function (s) { var r = rec.responses[s.no], a = r && r.answers[q.id]; if (a && !NOPE.test(a.text)) safe.push(h('div', { class: 'ans' }, h('b', null, s.name), ' ', h('span', { class: 'sub' }, q.text), h('br'), a.text)); }); });
    var map = rec.qs.some(function (q) { return q.type === 'color'; }) ? S.mapView({ roster: rec.roster, responses: rec.responses }, rec.qs, name, ctx.render, prev) : null;
    var list = rec.qs.filter(function (q) { return q.type !== 'color'; }).map(function (q, i) {
      var rows = rec.roster.filter(function (s) { var r = rec.responses[s.no]; return r && r.answers[q.id]; }).map(function (s) { return h('div', { class: 'ans' }, h('b', null, s.name), ' ', body(q, rec.responses[s.no].answers[q.id], name)); });
      return rows.length ? h('details', { class: 'card' }, h('summary', null, q.text + ' (' + rows.length + ')'), rows) : null;
    });
    return [head, info, safe.length > 0 && h('div', { class: 'card alert noprint' }, h('h2', { class: 'warn' }, '마음 안전 답 ' + safe.length + '건'), safe), map, list];
  }

  /* ── 학생별 보기 ── */
  function flow(recs, s) {
    var cols = recs.map(function (r) {
      var me = find(r, s), c = { rec: r, me: me };
      if (!me) return c;
      var cq = r.qs.find(function (q) { return q.type === 'color'; });
      function color(a, b) { var x = r.responses[a]; return cq && x && x.answers[cq.id] ? (x.answers[cq.id].colors || {})[b] : undefined; }
      var anyColor = cq && Object.keys(r.responses).some(function (no) { return r.responses[no].answers[cq.id]; });
      if (anyColor) {
        c.got = {}; S.COLORS.forEach(function (k) { c.got[k[0]] = r.roster.filter(function (o) { return o.no !== me.no && color(o.no, me.no) === k[0]; }).length; });
        if (r.responses[me.no]) {
          c.gave = {}; S.COLORS.forEach(function (k) { c.gave[k[0]] = r.roster.filter(function (o) { return o.no !== me.no && color(me.no, o.no) === k[0]; }).length; });
          c.mutual = r.roster.filter(function (o) { return color(me.no, o.no) === 'b' && color(o.no, me.no) === 'b'; }).length;
        }
      }
      var picks = r.qs.filter(function (q) { return q.type === 'pick'; });
      if (picks.length) c.chosen = Object.keys(r.responses).reduce(function (n, no) { return n + picks.filter(function (q) { var a = r.responses[no].answers[q.id]; return a && (a.picks || []).indexOf(me.no) >= 0; }).length; }, 0);
      return c;
    });
    var rows = [['설문을 냄', function (c) { return c.me && c.rec.responses[c.me.no] ? '✔' : '–'; }]]
      .concat(S.COLORS.map(function (k) { return ['나를 ' + k[1] + '으로 칠한 친구', function (c) { return c.got ? c.got[k[0]] : '–'; }]; }))
      .concat(S.COLORS.map(function (k) { return ['내가 ' + k[1] + '으로 칠한 친구', function (c) { return c.gave ? c.gave[k[0]] : '–'; }]; }))
      .concat([['서로 파랑인 친구', function (c) { return c.mutual != null ? c.mutual : '–'; }], ['친구 고르기에서 뽑힌 횟수', function (c) { return c.chosen != null ? c.chosen : '–'; }]]);
    return h('div', { class: 'card', id: 'flow' }, h('h2', null, '달마다의 흐름'), h('div', { class: 'scroll' }, h('table', null,
      h('tr', null, h('th', null, ''), cols.map(function (c) { return h('th', null, c.rec.label); })),
      rows.map(function (row) { return h('tr', null, h('th', null, row[0]), cols.map(function (c) { return h('td', null, row[1](c)); })); }))),
      h('p', { class: 'sub' }, '친구 수와 문항 수가 달라지면 숫자도 달라집니다. 한 달의 변화보다 2~3달의 흐름을 봐 주세요.'));
  }
  /* 문항마다 달별 답을 나란히 */
  function answers(recs, s, ctx) {
    var qmap = {}, order = [];
    recs.forEach(function (r) {
      var me = find(r, s), res = me && r.responses[me.no];
      if (!res) return;
      r.qs.forEach(function (q) {
        var a = res.answers[q.id];
        if (!a || q.type === 'color') return;
        var k = q.id + '|' + q.text;
        if (!qmap[k]) { qmap[k] = { q: q, rows: [] }; order.push(k); }
        qmap[k].rows.push({ rec: r, a: a });
      });
    });
    if (!order.length) return h('div', { class: 'card' }, h('p', { class: 'sub' }, '저장된 글이 아직 없어요.'));
    return order.map(function (k) {
      var q = qmap[k].q, rows = qmap[k].rows;
      return h('div', { class: 'card qcmp' }, h('h3', null, q.text), rows.map(function (x, i) {
        var same = i > 0 && alike(written(q, x.a), written(q, rows[i - 1].a)), id = x.rec.key + '|' + q.id;
        return h('div', { class: 'ans' }, h('b', null, x.rec.label), same && h('span', { class: 'chip same' }, '지난번과 거의 같음'), h('div', null, body(q, x.a, namer(x.rec))),
          !S.PRIVATE[q.type] && written(q, x.a) && h('label', { class: 'sub noprint' }, h('input', { type: 'checkbox', class: 'pick', checked: picked[id], onchange: function (e) { picked[id] = e.target.checked; } }), ' 상담용에 넣기'));
      }));
    });
  }
  function memo(D, s, ctx) {
    var key = s.no + '|' + S.norm(s.name); D.notes = D.notes || {};
    var list = D.notes[key] || [];
    var ta = h('textarea', { id: 'memo', maxlength: 1000, placeholder: '상담한 내용, 다음에 살필 점' });
    return h('div', { class: 'card noprint' }, h('h2', null, '교사 메모'), list.map(function (m, i) {
      return h('div', { class: 'ans memo' }, h('span', { class: 'sub' }, new Date(m.at).toLocaleDateString('ko-KR')), ' ', h('button', { class: 'sm', onclick: function () { if (!confirm('이 메모를 지울까요?')) return; list.splice(i, 1); ctx.persist(); ctx.render(); } }, '지우기'), h('div', null, m.text));
    }), ta, h('button', { id: 'addMemo', onclick: function () { if (!ta.value.trim()) return; D.notes[key] = list.concat([{ at: Date.now(), text: ta.value.trim() }]); ctx.persist(); ctx.render(); } }, '메모 저장'));
  }

  /* ── 상담용 보기: 고른 글만, 다른 친구 이름은 가리고 보여 준다 ── */
  function mask(text, D, recs, s) {
    var names = {};
    [D.roster].concat(recs.map(function (r) { return r.roster; })).forEach(function (ro) {
      ro.forEach(function (o) {
        var n = o.name.normalize('NFC').trim();
        if (S.norm(n) === S.norm(s.name)) return;
        names[n] = 1; names[n.replace(/\s+/g, '')] = 1;
        if (/^[가-힣]{3,4}$/.test(n)) names[n.slice(1)] = 1;   // 성을 뺀 이름
      });
    });
    var mine = s.name.normalize('NFC'), out = String(text).normalize('NFC').split(mine).join('\u0000');
    Object.keys(names).sort(function (a, b) { return b.length - a.length; }).forEach(function (n) { if (n) out = out.split(n).join('○○'); });
    return out.split('\u0000').join(mine);
  }
  function counsel(D, recs, s) {
    var items = [];
    recs.forEach(function (r) {
      var me = find(r, s), res = me && r.responses[me.no];
      if (!res) return;
      var got = r.qs.filter(function (q) { return !S.PRIVATE[q.type] && picked[r.key + '|' + q.id] && res.answers[q.id]; });
      if (got.length) items.push(h('div', { class: 'card' }, h('h2', null, r.label), got.map(function (q) { return h('div', { class: 'ans' }, h('span', { class: 'sub' }, mask(q.text, D, recs, s)), h('div', null, mask(written(q, res.answers[q.id]), D, recs, s))); })));
    });
    if (!items.length) return alert('먼저 아래 답에서 "상담용에 넣기"를 골라 주세요.');
    var box = h('div', { id: 'present', class: 'counsel' }, h('div', { class: 'row noprint' }, h('button', { onclick: function () { window.print(); } }, '인쇄'), h('button', { id: 'closeCounsel', onclick: function () { box.remove(); document.body.classList.remove('pins'); } }, '닫기')),
      h('p', { class: 'warn noprint' }, '별명이나 줄인 이름은 가려지지 않을 수 있어요. 보여 주기 전에 꼭 읽어 주세요.'),
      h('h1', null, s.name + ' 학생이 쓴 글'), items);
    document.body.classList.add('pins'); document.body.appendChild(box);
  }
  function studentView(D, recs, ctx) {
    var roster = D.roster;
    var s = roster.find(function (x) { return x.no === who; }) || null;
    var head = h('div', { class: 'card noprint' }, h('div', { class: 'chips', id: 'students' }, roster.map(function (x) {
      return h('button', { class: 'sm' + (x.no === who ? ' on' : ''), 'data-no': x.no, onclick: function () { who = x.no; picked = {}; ctx.render(); } }, x.no + ' ' + x.name);
    })));
    if (!s) return [head, h('p', { class: 'sub' }, '이름을 누르면 그 학생의 달별 답과 변화가 보입니다.')];
    return [head, h('div', { class: 'card' }, h('h2', null, s.no + ' ' + s.name), h('div', { class: 'row noprint' },
      h('button', { class: 'pri', id: 'counselBtn', onclick: function () { counsel(D, recs, s); } }, '상담용 보기'), h('button', { onclick: function () { window.print(); } }, '인쇄')),
      h('p', { class: 'sub noprint' }, '이 화면에는 다른 학생의 정보가 있습니다. 학부모나 학생에게는 "상담용 보기"만 사용해 주세요.')),
      flow(recs, s), memo(D, s, ctx), answers(recs, s, ctx)];
  }

  /* liveQs(set, mode): 아직 마감하지 않은 설문의 문항 */
  S.bookView = function (D, ctx) {
    var recs = records(D, ctx.liveQs);
    var sw = h('div', { class: 'card noprint' }, h('div', { class: 'row' },
      h('button', { class: view === 'month' ? 'on' : '', id: 'byMonth', onclick: function () { view = 'month'; ctx.render(); } }, '월별 보기'),
      h('button', { class: view === 'student' ? 'on' : '', id: 'byStudent', onclick: function () { view = 'student'; ctx.render(); } }, '학생별 보기')),
      h('p', { class: 'sub' }, '선생님만 보는 화면입니다. 교실 화면에 띄우지 마세요.'));
    if (!recs.length) return [sw, h('p', null, '아직 모인 설문이 없어요. 답을 받은 뒤 "마감하고 저장"을 누르면 달마다 쌓입니다.')];
    return [sw, view === 'month' ? monthView(D, recs, ctx) : studentView(D, recs, ctx)];
  };
})(window.SV);

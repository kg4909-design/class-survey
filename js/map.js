/* 관계도: 색칠한 답을 그림과 목록으로 보여 준다. 선생님 화면에만 나온다 */
(function (S) {
  'use strict';
  var h = S.h, NS = 'http://www.w3.org/2000/svg';
  var show = { b: true, g: false, y: false, r: false }, sel = null, heavy = false;
  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }

  S.mapView = function (D, qs, nameOf, render) {
    var cq = qs.find(function (q) { return q.type === 'color'; });
    if (!cq) return h('div', { class: 'card' }, h('p', null, '문항·규칙에서 "관계 색칠"을 넣으면 관계도가 만들어집니다.'));
    var col = {};
    Object.keys(D.responses).forEach(function (no) { var a = D.responses[no].answers[cq.id]; if (a) col[no] = a.colors || {}; });
    if (!Object.keys(col).length) return h('div', { class: 'card' }, h('p', null, '아직 색칠을 낸 학생이 없어요. 답이 들어오면 관계도가 그려집니다.'));
    var R = D.roster, n = R.length;
    if (sel && !R.some(function (s) { return s.no === sel; })) sel = null;
    function get(a, b) { return (col[a] || {})[b]; }
    function received(no, c, from) { return R.filter(function (s) { return s.no !== no && ((from || col)[s.no] || {})[no] === c; }); }
    function names(list) { return list.length ? list.map(function (s) { return s.name; }).join(', ') : '없음'; }

    /* 원 모양 그림: 선은 고른 사람 쪽에서 가운데까지 긋는다. 양쪽이 같은 색이면 끝까지 이어진다 */
    var W = 680, C = W / 2, RAD = 262, pos = {};
    R.forEach(function (s, i) { var t = -Math.PI / 2 + i * 2 * Math.PI / n; pos[s.no] = [C + RAD * Math.cos(t), C + RAD * Math.sin(t), Math.cos(t), Math.sin(t)]; });
    var pic = svg('svg', { viewBox: '0 0 ' + W + ' ' + W, class: 'map', role: 'img', 'aria-label': '우리 반 관계도' });
    S.COLORS.forEach(function (c) {
      if (!show[c[0]]) return;
      R.forEach(function (a) {
        R.forEach(function (b) {
          if (a.no === b.no || get(a.no, b.no) !== c[0]) return;
          var dim = sel && a.no !== sel && b.no !== sel, p = pos[a.no], q = pos[b.no];
          pic.appendChild(svg('line', { x1: p[0], y1: p[1], x2: (p[0] + q[0]) / 2, y2: (p[1] + q[1]) / 2, stroke: c[3], 'stroke-width': get(b.no, a.no) === c[0] ? 3 : 1.6, opacity: dim ? 0.07 : 0.75 }));
        });
      });
    });
    R.forEach(function (s) {
      var p = pos[s.no], g = svg('g', { class: 'node', 'data-no': s.no, tabindex: 0, role: 'button' });
      g.appendChild(svg('circle', { cx: p[0], cy: p[1], r: 15, fill: sel === s.no ? '#c4533c' : col[s.no] ? '#ffd45e' : '#ddd', stroke: '#fff', 'stroke-width': 2 }));
      var num = svg('text', { x: p[0], y: p[1] + 5, 'text-anchor': 'middle' }, s.no); if (sel === s.no) num.style.fill = '#fff'; g.appendChild(num);
      g.appendChild(svg('text', { x: p[0] + p[2] * 26, y: p[1] + p[3] * 26 + 5, 'text-anchor': p[2] > 0.3 ? 'start' : p[2] < -0.3 ? 'end' : 'middle' }, s.name));
      function pick() { sel = sel === s.no ? null : s.no; render(); }
      g.addEventListener('click', pick); g.addEventListener('keydown', function (e) { if (e.key === 'Enter') pick(); });
      pic.appendChild(g);
    });

    var toggles = h('div', { class: 'row noprint' }, S.COLORS.map(function (c) {
      return h('button', { class: 'sm ck' + (show[c[0]] ? ' on' : ''), style: '--c:' + c[3], 'data-c': c[0], 'aria-pressed': show[c[0]], onclick: function () { show[c[0]] = !show[c[0]]; render(); } }, c[1] + ' 선');
    }), h('button', { class: 'sm', onclick: function () { window.print(); } }, '인쇄'));
    var cards = [h('div', { class: 'card' }, h('h2', null, '반 전체 관계도'), toggles, pic,
      h('p', { class: 'sub' }, '선은 고른 학생 쪽에서 가운데까지 그립니다. 서로 같은 색이면 두 선이 이어져 굵게 보입니다. 회색 점은 아직 내지 않은 학생입니다. 이름을 누르면 한 명을 자세히 봅니다. 선생님만 보는 화면이니 교실 화면에 띄우지 마세요.'))];

    if (sel) {
      var me = R.find(function (s) { return s.no === sel; }), mine = D.responses[sel];
      var mutual = R.filter(function (s) { return get(sel, s.no) === 'b' && get(s.no, sel) === 'b'; });
      var rels = qs.filter(function (q) { return q.type === 'rel'; }), said = [], about = [];
      rels.forEach(function (q) {
        R.forEach(function (w) {
          var r = D.responses[w.no], a = r && r.answers[q.id];
          if (!a || !(a.picks || []).length) return;
          var line = function (who) { return h('div', { class: 'ans' }, h('span', { class: 'sub' }, q.text), h('br'), who + ' : ' + a.reason); };
          if (w.no === sel) said.push(line(a.picks.map(nameOf).join(', ')));
          else if (a.picks.indexOf(sel) >= 0) about.push(line(w.name));
        });
      });
      var gq = qs.find(function (q) { return q.type === 'guess'; }), guess = gq && mine && mine.answers[gq.id];
      var prev = D.history.length ? D.history[D.history.length - 1] : null, changes = [];
      if (prev) R.forEach(function (s) {
        if (s.no === sel) return;
        [[sel, s.no, me.name + ' → ' + s.name], [s.no, sel, s.name + ' → ' + me.name]].forEach(function (x) {
          var was = (prev.colors[x[0]] || {})[x[1]], now = get(x[0], x[1]);
          if (was && now && was !== now) changes.push(h('div', null, x[2] + ' : ' + label(was) + ' → ' + label(now)));
        });
      });
      cards.push(h('div', { class: 'card', id: 'person' }, h('h2', null, me.no + ' ' + me.name),
        S.COLORS.map(function (c) {
          return h('div', { class: 'ans' }, h('b', { style: 'color:' + c[3] }, '● ' + c[1]), h('div', null, '내가 칠한 친구: ' + names(R.filter(function (s) { return get(sel, s.no) === c[0]; }))), h('div', null, '나를 칠한 친구: ' + names(received(sel, c[0]))));
        }),
        h('h3', null, '서로 파랑인 친구'), h('p', null, names(mutual)),
        guess && [h('h3', null, '예상과 실제'), S.COLORS.map(function (c) { return h('div', null, c[1] + ' : 예상 ' + ((guess.n || {})[c[0]] || 0) + '명, 실제 ' + received(sel, c[0]).length + '명'); })],
        prev && [h('h3', null, '지난번(' + new Date(prev.at).toLocaleDateString('ko-KR') + ')과 달라진 것'), changes.length ? changes : h('p', { class: 'sub' }, '없음')],
        said.length > 0 && [h('h3', null, '내가 적은 까닭'), said], about.length > 0 && [h('h3', null, '친구가 나에 대해 적은 까닭'), about]));
    }

    /* 살펴볼 학생 */
    var noBlue = R.filter(function (s) { return !received(s.no, 'b').length; }), pairs = [];
    R.forEach(function (a) { R.forEach(function (b) { if (a.no < b.no && get(a.no, b.no) === 'r' && get(b.no, a.no) === 'r') pairs.push(a.name + ' ↔ ' + b.name); }); });
    var many = R.filter(function (s) { return received(s.no, 'r').length >= 3; });
    var waiting = R.length - Object.keys(col).length;
    cards.push(h('div', { class: 'card noprint', id: 'watch' }, h('h2', null, '살펴볼 학생'),
      waiting > 0 && h('p', { class: 'sub' }, '아직 ' + waiting + '명이 내지 않아 바뀔 수 있어요.'),
      h('h3', null, '파랑을 받지 못한 학생'), h('p', null, names(noBlue)),
      h('h3', null, '서로 빨강인 관계'), h('p', null, pairs.length ? pairs.join(', ') : '없음'),
      h('button', { class: 'sm', id: 'heavyBtn', onclick: function () { heavy = !heavy; render(); } }, heavy ? '빨강이 몰린 학생 숨기기' : '빨강이 몰린 학생 보기'),
      heavy && h('p', null, names(many) + ' (빨강 3개 이상). 낙인이 되지 않게 조심해서 다뤄 주세요.')));
    return cards;
    function label(k) { return S.COLORS.find(function (c) { return c[0] === k; })[1]; }
  };
})(window.SV);

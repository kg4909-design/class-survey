/* 공통 도구: 화면 만들기, 저장, 암호화, 기본 문항, 선택 규칙 */
(function (S) {
  'use strict';
  /* 글자는 항상 텍스트로만 넣는다(학생이 쓴 글이 코드로 실행되지 않게) */
  S.h = function (tag, attrs) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) add(c); else e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      });
    })([].slice.call(arguments, 2));
    return e;
  };
  S.load = function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  S.save = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  S.drop = function (k) { try { localStorage.removeItem(k); } catch (e) {} };
  S.rand = function (n) {
    var a = crypto.getRandomValues(new Uint8Array(n)), c = 'abcdefghjkmnpqrstuvwxyz23456789', s = '';
    for (var i = 0; i < n; i++) s += c[a[i] % c.length];
    return s;
  };
  S.norm = function (t) { return String(t || '').normalize('NFC').replace(/\s+/g, ''); };

  /* ── 암호화: 학생 태블릿에 남는 답은 선생님 PC만 풀 수 있게 한다 ── */
  var EC = { name: 'ECDH', namedCurve: 'P-256' };
  function b64(buf) { var s = ''; new Uint8Array(buf).forEach(function (c) { s += String.fromCharCode(c); }); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  S.makeKeys = async function () {
    var k = await crypto.subtle.generateKey(EC, true, ['deriveKey']);
    return { pub: await crypto.subtle.exportKey('jwk', k.publicKey), priv: await crypto.subtle.exportKey('jwk', k.privateKey) };
  };
  async function aes(priv, pub, use) { return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, [use]); }
  S.seal = async function (pubJwk, obj) {
    var pub = await crypto.subtle.importKey('jwk', pubJwk, EC, false, []);
    var eph = await crypto.subtle.generateKey(EC, true, ['deriveKey']);
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await aes(eph.privateKey, pub, 'encrypt'), new TextEncoder().encode(JSON.stringify(obj)));
    return { e: await crypto.subtle.exportKey('jwk', eph.publicKey), i: b64(iv), c: b64(ct) };
  };
  S.open = async function (privJwk, box) {
    var priv = await crypto.subtle.importKey('jwk', privJwk, EC, false, ['deriveKey']);
    var eph = await crypto.subtle.importKey('jwk', box.e, EC, false, []);
    var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.i) }, await aes(priv, eph, 'decrypt'), unb64(box.c));
    return JSON.parse(new TextDecoder().decode(pt));
  };

  /* ── 학년말용 기본 20문항 ── */
  var BASE = ['무인도에 가더라도 혼자 잘 살 것 같은 친구는?', '나중에 TV에 나오는 유명인이 되어 있을 것 같은 친구는?',
    '방학이 지나면 몰라보게 성장해 있을 것 같은 친구는?', '비밀을 털어놨을 때 그것을 잘 지켜줄 것 같은 친구는?',
    '친해지고 싶었는데 기회가 없어서 너무 아쉬운 친구는?', '우리 반에서 가장 귀여운 친구는?',
    '우리 반 담임 선생님을 가장 좋아하는 것 같은 친구는?', '새로운 일 앞에서 가장 신중할 것 같은 친구는?', '가장 본받고 싶은 친구는?',
    '책을 가장 많이 읽을 것 같은 사람은?', '평생 친구로 지내며 우정을 쌓고 싶은 사람은?', '우리 반 선생님이 가장 많이 하는 말은?',
    '함께 게임하면 가장 즐거울 것 같은 사람은?', '우리 반에서 제일 웃기고 재미있는 사람은?', '우리 반에서 방이 가장 깨끗할 것 같은 사람은?',
    '절대 거짓말하지 않을 것 같은 사람은?', '3월부터 지금까지 가장 많이 발전한 것 같은 사람은?', '보기만 하면 왠지 기분이 좋아지는 사람은?',
    '급식을 가장 맛있게 먹을 것 같은 사람은?', '우리 반에서 가장 고마운 사람은?'];
  S.baseQuestions = function () { return BASE.map(function (t, i) { return { id: 'b' + (i + 1), text: t, type: i === 11 ? 'write' : 'pick', on: true }; }); };

  /* 친구가 적으면 '같은 친구 최대 횟수'를 지킬 수 없으므로 자동으로 늘린다 */
  S.maxSame = function (rules, questions, rosterLen) {
    if (!rules.maxSame) return 0;
    var picks = questions.filter(function (q) { return q.type === 'pick'; }).length;
    var others = rosterLen - (rules.noSelf ? 1 : 0);
    return Math.max(rules.maxSame, others > 0 ? Math.ceil(picks / others) : picks);
  };
  /* 답 검사: 문제가 있으면 안내 문장을, 없으면 '' 를 돌려준다(학생 화면과 선생님 PC에서 똑같이 사용) */
  S.check = function (bundle, meNo, answers) {
    var rules = bundle.rules, qs = bundle.questions, used = {}, max = S.maxSame(rules, qs, bundle.roster.length);
    var valid = {}; bundle.roster.forEach(function (s) { valid[s.no] = 1; });
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i], a = (answers || {})[q.id] || {}, n = (i + 1) + '번: ';
      if (q.type === 'write') {
        if (!String(a.text || '').trim()) return n + '답을 적어 주세요.';
        if (a.text.length > 300) return n + '300자까지 쓸 수 있어요.';
        continue;
      }
      var p = a.picks;
      if (!Array.isArray(p) || !p.length) return n + '친구를 골라 주세요.';
      if (p.length > rules.perQ) return n + rules.perQ + '명까지 고를 수 있어요.';
      for (var j = 0; j < p.length; j++) {
        if (!valid[p[j]] || p.indexOf(p[j]) !== j) return n + '친구를 다시 골라 주세요.';
        if (rules.noSelf && p[j] === meNo) return n + '자기 자신은 고를 수 없어요.';
        used[p[j]] = (used[p[j]] || 0) + 1;
        if (max && used[p[j]] > max) return n + '같은 친구는 ' + max + '번까지만 고를 수 있어요.';
      }
      var r = String(a.reason || '').trim();
      if (r.length < rules.minReason) return n + '이유를 ' + rules.minReason + '자 이상 적어 주세요.';
      if (r.length > 300) return n + '이유는 300자까지 쓸 수 있어요.';
    }
    return '';
  };

  /* ── 연결 설정: 직접 연결이 먼저이고, 학교망이 막을 때만 중계(TURN)를 거친다 ── */
  var PREFIX = 'bwjsv-', ICE_URL = 'https://bwj-ice.kimsky4409.workers.dev/ice';
  S.peerId = function (room) { return PREFIX + room; };
  S.peerOpt = async function (relay) {
    var o = window.SV_PEER_OPT ? JSON.parse(JSON.stringify(window.SV_PEER_OPT)) : { debug: 0 };
    if (!relay || window.SV_PEER_OPT) return o;
    try {
      var r = await fetch(ICE_URL, { cache: 'no-store', signal: AbortSignal.timeout(2500) }), j = r.ok && await r.json();
      if (j && j.iceServers) o.config = { sdpSemantics: 'unified-plan', iceServers: [{ urls: 'stun:stun.l.google.com:19302' }].concat(j.iceServers) };
    } catch (e) {}
    return o;
  };
})(window.SV = {});

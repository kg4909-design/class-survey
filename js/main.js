/* 시작: 배우자교실 로고 인트로 → 주소에 #s=방번호 가 있으면 학생, 없으면 선생님 화면 */
(function (S) {
  'use strict';
  var intro = S.h('div', { id: 'intro' }, S.h('img', { src: 'bwj_logo.jpg', alt: '배우자교실' }));
  function end() { intro.classList.add('out'); setTimeout(function () { intro.remove(); }, 600); }
  intro.addEventListener('pointerdown', end); setTimeout(end, 2000); document.body.appendChild(intro);
  var app = document.getElementById('app'), m = location.hash.match(/^#s=([a-z0-9]{6,20})(\.d)?$/);
  if (!window.crypto || !crypto.subtle) { app.textContent = 'https 주소에서 열어 주세요.'; return; }
  if (m) S.student(app, m[1], !m[2]); else S.teacher(app);
  window.addEventListener('hashchange', function () { location.reload(); });
})(window.SV);

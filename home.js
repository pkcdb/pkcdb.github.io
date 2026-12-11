/* 프레로마 초등부 감싸는 페이지 — 홈 화면에 놓아 두기 돕기 (2026-12-12)
 *
 * 부장 "처음에 로그인하고 홈화면에 놓을수 있게 팝업창으로 … 카카오 로그인하자마자 홈화면에 띄울수 있는 절차".
 * 안내 팝업은 앱(구글 쪽 칸)이 그린다. 이 파일은 앱 칸이 혼자 못 하는 세 가지만 한다.
 *   - 앱 칸에 {pk:'wraph', got:1, sa, ip} 를 알린다
 *       sa = 홈 화면 아이콘으로 열림(그러면 팝업·안내를 띄우지 않음)
 *       ip = 안드로이드 크롬·삼성 인터넷이 '바로 설치'를 허락함(beforeinstallprompt) → 팝업에 [홈 화면에 추가] 단추
 *   - 앱이 {pk:'home', op:'install'} → 휴대폰의 설치 창을 띄운다. 사람이 누른 직후가 아니라 막히면 이 페이지 아래에 단추를 하나 더 띄운다
 *   - 앱이 {pk:'home', op:'ext'} → 카톡 안에서 열렸으면 바깥 인터넷 앱(아이폰 사파리·안드로이드 기본 브라우저)으로 다시 연다
 * index.html 의 <head> 에서 kakao.js 다음에 불러온다(앱 칸의 '안녕'을 먼저 듣고 있어야 해서 async·defer 없이).
 * 서비스워커(sw.js) 껍데기 목록에 들어 있다 — 고치면 sw.js 판 숫자를 올린다.
 */
(function () {
  'use strict';
  var APP = null, bip = null, box = null;
  function appWin() { var a = document.getElementById('app'); return a && a.contentWindow; }
  function fromApp(o) { return o === 'https://script.google.com' || /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com$/.test(o); }
  function inApp(w) {
    try {
      var aw = appWin();
      for (var x = w, i = 0; aw && x && i < 6; i++) {
        if (x === aw) return true;
        if (x === x.parent) break;
        x = x.parent;
      }
    } catch (e) { }
    return false;
  }
  function sa() {
    try { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (e) { return false; }
  }
  function tell() { try { APP && APP.w.postMessage({ pk: 'wraph', got: 1, sa: sa(), ip: !!bip }, APP.o); } catch (e) { } }

  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); bip = e; tell(); });
  window.addEventListener('appinstalled', function () { bip = null; if (box) box.hidden = true; tell(); });

  function install() {
    var p = bip; if (!p) return;
    try {
      var r = p.prompt();
      bip = null; if (box) box.hidden = true;
      Promise.resolve(r).then(function () { return p.userChoice; }).then(tell, function () { bip = p; tell(); });
    } catch (x) { bip = p; ask(); }   // 사람이 막 누른 때가 아니라 막힘 → 이 페이지의 단추를 한 번 더 누르게
  }
  function ask() {
    if (!box) {
      var s = document.createElement('style');
      s.textContent = '.hk{position:fixed;inset:0;z-index:6;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35)}.hk[hidden]{display:none}' +
        '.hk .in{width:100%;max-width:460px;box-sizing:border-box;background:#fff;border-radius:16px 16px 0 0;padding:22px 20px calc(env(safe-area-inset-bottom) + 20px);text-align:center}' +
        '.hk h2{margin:0 0 6px;font-size:20px;font-weight:800;color:#293e9b}.hk p{margin:0 0 16px;font-size:15px;line-height:1.5;color:#3a3a40}' +
        '.hk button{display:block;width:100%;min-height:54px;margin:0 0 10px;border:0;border-radius:12px;font:inherit;font-size:17px;font-weight:700}' +
        '.hk .go{background:#293e9b;color:#fff}.hk .no{background:#fff;color:#293e9b;border:1.5px solid #293e9b}';
      document.head.appendChild(s);
      box = document.createElement('div');
      box.className = 'hk'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '홈 화면에 추가');
      box.innerHTML = '<div class="in"><h2>홈 화면에 추가</h2><p>아래 단추를 한 번 더 눌러 주세요. 휴대폰이 \'설치\'를 물어보면 설치를 누르면 돼요.</p>' +
        '<button type="button" class="go" id="hkGo">홈 화면에 추가</button><button type="button" class="no" id="hkNo">닫기</button></div>';
      document.body.appendChild(box);
      document.getElementById('hkGo').addEventListener('click', install);
      document.getElementById('hkNo').addEventListener('click', function () { box.hidden = true; });
    }
    box.hidden = false;
  }
  function ext() {
    if (!/KAKAOTALK/i.test(navigator.userAgent || '')) return;
    location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.origin + '/');
  }

  window.addEventListener('message', function (e) {
    if (!fromApp(String(e.origin || '')) || !e.source || !inApp(e.source)) return;
    var d = e.data || {};
    if (d.pk === 'hello') { APP = { w: e.source, o: e.origin }; tell(); return; }
    if (!APP || e.source !== APP.w) return;
    if (d.pk === 'home' && d.op === 'install') { if (bip) install(); return; }
    if (d.pk === 'home' && d.op === 'ext') ext();
  });
})();

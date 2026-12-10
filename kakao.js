/* 프레로마 초등부 감싸는 페이지 — 카카오 로그인 (2026-12-10)
 *
 * index.html 의 <head> 에서 불러온다(앱 칸이 '안녕'을 보내기 전에 먼저 듣고 있어야 해서 async·defer 없이).
 * 서비스워커(sw.js) 껍데기 목록에 들어 있다 — 고치면 sw.js 판 숫자를 올린다.
 *
 * 하는 일
 *   - 앱(구글 쪽 칸)이 처음 {pk:'hello'} 를 보내면 {pk:'wrapk'} 로 '카카오 로그인 할 줄 앎'을 알린다(기존 {pk:'wrap'} 답은 index.html 이 그대로 한다).
 *   - 앱이 {pk:'kakao', op:'open'} 을 보내면 이 페이지 위에 '카카오로 들어가기' 창을 띄운다.
 *     카카오톡 앱은 사람이 직접 누른 그 순간에만 열려서, 이 페이지의 단추를 한 번 더 누르게 한다.
 *   - 누르면 카카오 SDK 의 Kakao.Auth.authorize 로 카카오 로그인(휴대폰이면 카카오톡 간편로그인)으로 간다.
 *     요청마다 새 state 를 이 폰에 적어 둔다(남이 만든 로그인 주소를 눌러 남의 카카오가 내 이름에 묶이는 것 막기).
 *   - 카카오가 이 페이지로 ?code=…&state=… 를 붙여 돌려보내면 주소에서 바로 지우고, state 가 맞을 때만
 *     앱 칸에 {pk:'kakao', op:'code', code, ru} 를 넘긴다. 회원번호 확인·선생님 찾기는 앱스크립트 서버(Kakao.gs)가 한다.
 *
 * 돌아올 주소(ru): 계정 이름·도메인을 박지 않고 이 페이지 주소(origin + 폴더)로 만든다 — 주소를 옮겨도 이 파일은 그대로.
 *   옮길 때는 카카오 디벨로퍼스(JS SDK 도메인·리다이렉트 URI)와 서버 허용 목록(Kakao.gs KAKAO.REDIRECTS 또는 스크립트 속성 KAKAO_REDIRECTS)에 새 주소를 더한다.
 * 키: 여기에는 JavaScript 키만 둔다. 카카오가 웹 페이지에 넣으라고 만든 공개용 키이고, 카카오에 등록한 도메인에서만 동작한다.
 *     REST 키·클라이언트 시크릿은 절대 여기 두지 않는다(서버 스크립트 속성에만 있다).
 */
(function () {
  'use strict';
  var JS_KEY = '23f3880aae1b3e7d2934b44f9d679d7b';   // JavaScript 키(공개해도 되는 키, 카카오에 등록한 도메인에서만 동작)
  var SDK = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';
  var SRI = 'sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj';   // 카카오 다운로드 페이지에 적힌 2.8.5 무결성 값
  var RU = location.origin + location.pathname.replace(/[^\/]*$/, '');   // 예: https://…/pleroma27/  (index.html 로 열어도 폴더 주소)
  var SK = 'pk-kakao-state';
  var APP = null, pending = null, sent = false, sdkP = null, box = null;
  function appWin() { var a = document.getElementById('app'); return a && a.contentWindow; }   // head 에서 먼저 돌므로 그때그때 찾는다

  function fromApp(o) { return o === 'https://script.google.com' || /^https:\/\/[a-z0-9.-]+\.googleusercontent\.com$/.test(o); }
  // 메시지를 보낸 창이 정말 이 페이지의 앱 칸(그 안쪽 칸 포함)인지 — parent 는 출처가 달라도 읽을 수 있다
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
  function rnd() {
    var a = new Uint8Array(16); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  }
  function post(m) { try { APP && APP.w.postMessage(m, APP.o); } catch (e) { } }

  // ── 1. 카카오에서 돌아왔을 때: 주소에서 코드를 바로 지우고 state 를 맞춰 본다 ──
  var q = new URLSearchParams(location.search), code = q.get('code'), st = q.get('state'), er = q.get('error');
  if (code || er) {
    history.replaceState(null, '', location.pathname);           // 주소창·방문 기록·홈 화면 앱 주소에 코드가 남지 않게
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(SK) || 'null'); localStorage.removeItem(SK); } catch (e) { }
    if (er) pending = { why: er === 'access_denied' ? 'cancel' : 'fail' };
    else if (!saved || saved.s !== st || Date.now() - saved.t > 10 * 60 * 1000) pending = { why: 'state' };   // 다른 창·다른 브라우저로 돌아왔거나 10분이 지남
    else pending = { code: code, ru: saved.ru || RU };
  }

  // ── 2. 앱 칸과 주고받기 ──
  window.addEventListener('message', function (e) {
    if (!fromApp(String(e.origin || '')) || !e.source || !inApp(e.source)) return;
    var d = e.data || {};
    if (d.pk === 'hello') {
      APP = { w: e.source, o: e.origin };
      post({ pk: 'wrapk', v: 1 });                                // 앱: 이 페이지는 카카오 로그인을 할 줄 안다 → [카카오로 들어가기] 보이기
      if (pending && !sent) { sent = true; post(pending.code ? { pk: 'kakao', op: 'code', code: pending.code, ru: pending.ru } : { pk: 'kakao', op: 'err', why: pending.why }); pending = null; }
      return;
    }
    if (!APP || e.source !== APP.w) return;
    if (d.pk === 'kakao' && d.op === 'open') open();
  });

  // ── 3. 카카오 SDK — 창을 열 때만 불러온다(평소 첫 화면은 그대로 가볍게) ──
  function sdk() {
    if (sdkP) return sdkP;
    sdkP = new Promise(function (ok, no) {
      if (!JS_KEY) { no(new Error('NOKEY')); return; }
      if (window.Kakao) { ok(); return; }
      var s = document.createElement('script');
      s.src = SDK; s.crossOrigin = 'anonymous'; if (SRI) s.integrity = SRI;
      s.onload = function () { ok(); }; s.onerror = function () { sdkP = null; no(new Error('NOSDK')); };
      document.head.appendChild(s);
    }).then(function () { if (!window.Kakao.isInitialized()) window.Kakao.init(JS_KEY); });
    return sdkP;
  }

  // ── 4. '카카오로 들어가기' 창 ──
  function css() {
    var s = document.createElement('style');
    s.textContent =
      '.kk{position:fixed;inset:0;z-index:6;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.35)}' +
      '.kk[hidden]{display:none}' +
      '.kk .in{width:100%;max-width:460px;box-sizing:border-box;background:#fff;border-radius:16px 16px 0 0;padding:22px 20px calc(env(safe-area-inset-bottom) + 20px);text-align:center}' +
      '.kk h2{margin:0 0 6px;font-size:20px;font-weight:800;color:#293e9b}' +
      '.kk p{margin:0 0 16px;font-size:15px;line-height:1.5;color:#3a3a40}' +
      '.kk button{display:block;width:100%;min-height:54px;margin:0 0 10px;border:0;border-radius:12px;font:inherit;font-size:17px;font-weight:700}' +
      '.kk .go{background:#FEE500;color:rgba(0,0,0,.85)}' +       /* 카카오 로그인 버튼 색(카카오 디자인 가이드) */
      '.kk .go[disabled]{opacity:.5}' +
      '.kk .no{background:#fff;color:#293e9b;border:1.5px solid #293e9b}';
    document.head.appendChild(s);
  }
  function open() {
    if (!box) {
      css();
      box = document.createElement('div');
      box.className = 'kk'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', '카카오로 들어가기');
      box.innerHTML = '<div class="in"><h2>카카오로 들어가기</h2>' +
        '<p id="kkM">카카오톡이 열리면 처음 한 번만 [동의하고 계속하기]를 눌러 주세요. 이름·사진·전화번호는 받지 않아요.</p>' +
        '<button type="button" class="go" id="kkGo" disabled>카카오 로그인</button>' +
        '<button type="button" class="no" id="kkNo">취소</button></div>';
      document.body.appendChild(box);
      document.getElementById('kkNo').addEventListener('click', function () { box.hidden = true; });
      document.getElementById('kkGo').addEventListener('click', go);
    }
    box.hidden = false;
    var b = document.getElementById('kkGo'), m = document.getElementById('kkM');
    b.disabled = true;
    sdk().then(function () { b.disabled = false; }, function (e) {
      m.textContent = /NOKEY/.test(e.message) ? '카카오 로그인은 아직 준비 중이에요. 이름을 골라 들어가 주세요' : '카카오 연결이 안 됐어요. 인터넷을 확인하고 다시 눌러 주세요';
    });
  }
  function go() {
    // 사람이 누른 이 순간에 바로 부른다(사이에 기다리는 일이 끼면 카카오톡이 안 열림)
    var s = rnd();
    try { localStorage.setItem(SK, JSON.stringify({ s: s, t: Date.now(), ru: RU })); } catch (e) { }
    window.Kakao.Auth.authorize({ redirectUri: RU, state: s });
  }
})();

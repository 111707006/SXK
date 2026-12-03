/*
 * SXK 2026-12-02 加：成人心理（情绪行为综合筛查量表·成人版，客戶原檔 PSY/情绪行为综合筛查量表_成人版_4.html）的橋接腳本。
 * 客戶原檔除了換色（src/adhd/recolor.ts）一個字都不改；我們加的行為全部在這一檔。由 src/adhd/page.ts 插在 </body> 前。
 *
 * 執行時機：客戶頁面的 script 是內嵌的、在這一檔之前跑完（最後一句 resetState();renderAll();）。
 * 這一檔用到客戶頁面的全域：c、view、dirty（let，同一個全域詞法環境，別的 script 讀寫得到）、
 * finish、resetState、load（function 宣告，掛在 window 上，包得住）。探針在 src/adhd/page.ts 的 ADULT_PAGES.psych。
 *
 * 三種模式（看網址）：
 *   /psych/                    作答：要登入（B 的家長端通行證）；按「完成作答，生成报告」走到報告時存到伺服器
 *   /psych/?view=<id>          受評者看自己的一筆（只讀）
 *   /psych/?admin-view=<id>    後台看一筆（只讀，後台通行證）
 *
 * 這份頁面沒有本機草稿（重新整理就重來），所以不必像 ADHD 那樣換人清草稿。
 * 純 ES5、不打包、不 import —— 跟客戶頁面同一個執行環境。
 */
(function () {
  'use strict';

  var USER_TOKEN_KEY = 'senxinkang_token'; // 與 src/utils/api.ts 同一個鍵
  var ADMIN_TOKEN_KEY = 'sxk_admin_token'; // 與 src/admin/adminApi.ts 同一個鍵
  var SAVE_URL = '/api/adhd/assessments';
  var MODULE = 'psych';

  var params = new URLSearchParams(location.search);
  var viewId = params.get('view');
  var adminViewId = params.get('admin-view');

  function get(k) { try { return window.localStorage.getItem(k); } catch (_) { return null; } }

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
  }

  function hidePage() { document.documentElement.style.visibility = 'hidden'; }
  function showPage() { document.documentElement.style.visibility = ''; }
  function toLogin() {
    hidePage();
    location.replace('/?next=' + encodeURIComponent(location.pathname + location.search));
  }

  /** 角落一行字（唯一新增的畫面元素）。 */
  var toastEl = null;
  function toast(text, retry) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'noprint';
      toastEl.setAttribute('role', 'status');
      toastEl.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;background:#3D4B3B;color:#fff;' +
        'padding:10px 14px;border-radius:8px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.18);max-width:calc(100vw - 32px)';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    if (retry) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = '重试';
      b.style.cssText = 'margin-left:10px;background:#fff;color:#3D4B3B;border:0;border-radius:6px;padding:2px 10px;cursor:pointer;font:inherit';
      b.onclick = retry;
      toastEl.appendChild(b);
    }
    toastEl.style.display = '';
    if (!retry) setTimeout(function () { if (toastEl) toastEl.style.display = 'none'; }, 2500);
  }

  // ───────────────────── 資料與隱私的字（2026-12-02） ─────────────────────
  // 客戶原檔的頁尾與知情同意書寫「不会自动保存或上传」，接上平台以後結果會存到伺服器，這兩句不對。
  // 使用者 2026-12-02 選由 bridge 換成我們的版本（設計文件 §9.1）。只換這兩句；原句找不到（客戶換版）
  // 就不動，探針（src/adhd/page.ts）會先讓建置失敗。三種模式都換：只讀檢視也看得到頁尾。
  var OLD_FOOTER = '资料不会自动保存或上传；档案含个人与健康相关资料，请妥善保管。';
  var NEW_FOOTER = '完成作答后，结果会保存到您登录的账号；另存的档案含个人与健康相关资料，请妥善保管。';
  var OLD_PRIVACY = '本页面不会自动保存或上传资料。只有按下「保存档案」时才会在本机生成文件，';
  var NEW_PRIVACY = '完成作答、生成报告时，您的作答与结果会保存到您登录的账号，之后登录可以再次查看；' +
    '提供本量表的机构与平台的管理人员可以在管理后台查看。按下「保存档案」时，另会在本机生成一份文件，';

  var footers = document.querySelectorAll('footer');
  for (var i = 0; i < footers.length; i++) {
    if (footers[i].textContent.indexOf(OLD_FOOTER) !== -1) {
      footers[i].textContent = footers[i].textContent.split(OLD_FOOTER).join(NEW_FOOTER);
    }
  }
  var pageConsentHtml = window.consentHtml;
  if (typeof pageConsentHtml === 'function') {
    window.consentHtml = function () {
      return String(pageConsentHtml.apply(this, arguments)).split(OLD_PRIVACY).join(NEW_PRIVACY);
    };
  }

  // ───────────────────────── 只讀檢視 ─────────────────────────
  if (viewId || adminViewId) {
    var admin = !!adminViewId;
    var token = get(admin ? ADMIN_TOKEN_KEY : USER_TOKEN_KEY);
    var id = admin ? adminViewId : viewId;
    if (!token) {
      if (admin) { document.body.textContent = '请先登录后台。'; return; }
      toLogin();
      return;
    }
    // 只讀：開新填寫、讀檔、保存檔案、上方的步驟都藏起來（報告本身與「列印」照留）。
    var style = document.createElement('style');
    style.textContent = '#top .steps,[data-action="new"],[data-action="load"],[data-action="save"]{display:none!important}';
    document.head.appendChild(style);
    hidePage();
    fetch((admin ? '/api/admin/adhd/assessments/' : SAVE_URL + '/') + encodeURIComponent(id), {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    }).then(function (r) {
      if (r.status === 401 && !admin) { toLogin(); throw new Error('401'); }
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then(function (body) {
      window.load(JSON.stringify(body.payload));
      dirty = false; // eslint-disable-line no-undef -- 客戶頁面的 let
      showPage();
    }).catch(function (e) {
      if (e && e.message === '401') return;
      showPage();
      document.body.textContent = '这份结果读取失败（' + (e && e.message || '') + '）。';
    });
    return;
  }

  // ───────────────────────── 作答 ─────────────────────────
  if (!get(USER_TOKEN_KEY)) { toLogin(); return; }

  var caseId = uid();
  var savedFor = '';
  var inFlight = false;

  // 交卷時登入已經失效（過期、在別的分頁登出）：這份頁面沒有本機草稿，直接轉去登入會把 35 題全丟掉。
  // 先把這一份放進 sessionStorage（同一個分頁、關掉就沒了），登入回來再載入、再存（code review 2026-12-03）。
  // 只還給同一個帳號：登入回來的不是同一位就丟掉，不把別人的結果存進這個帳號。
  var PENDING_KEY = 'sxk_psych_pending';
  function uidOf(token) {
    try {
      var p = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
      return String(JSON.parse(atob(p)).uid || '');
    } catch (_) { return ''; }
  }
  function stash(sending, payload) {
    var owner = uidOf(get(USER_TOKEN_KEY) || '');
    if (!owner) return false;
    try {
      window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ owner: owner, caseId: sending, payload: payload }));
      return true;
    } catch (_) { return false; }
  }
  var pending = null;
  try {
    pending = JSON.parse(window.sessionStorage.getItem(PENDING_KEY) || 'null');
    window.sessionStorage.removeItem(PENDING_KEY);
  } catch (_) { pending = null; }

  function save() {
    if (view !== 'report') return; // eslint-disable-line no-undef -- 客戶頁面的 let
    var payload = JSON.parse(JSON.stringify(c)); // eslint-disable-line no-undef -- 客戶頁面的 let
    payload.opened = true; // 與頁面「保存档案」那一份相同
    if (savedFor === caseId || inFlight) return;
    inFlight = true;
    var sending = caseId;
    fetch(SAVE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + get(USER_TOKEN_KEY) },
      body: JSON.stringify({ module: MODULE, clientCaseId: sending, payload: payload }),
    }).then(function (r) {
      if (r.status === 401) {
        if (stash(sending, payload)) {
          dirty = false; // eslint-disable-line no-undef -- 已經暫存，轉去登入不必再問「尚未保存」
          toLogin();
          return;
        }
        throw new Error('401');
      }
      if (!r.ok) throw new Error(String(r.status));
      savedFor = sending;
      // 已經存到伺服器：離開頁面不必再跳「尚未保存」的確認。
      if (sending === caseId) dirty = false; // eslint-disable-line no-undef
      toast('结果已保存');
    }).catch(function (e) {
      var why = e && e.message === '401' ? '登录已失效，结果尚未保存。请在新分页重新登录后按重试' : '结果尚未保存';
      toast(why, function () { save(); });
    }).then(function () {
      inFlight = false;
    });
  }

  // 交卷：客戶頁面的 finish 在缺題時丟錯（由它自己的點擊處理顯示），成功才會切到報告。
  var pageFinish = window.finish;
  window.finish = function () {
    var r = pageFinish.apply(this, arguments);
    save();
    return r;
  };

  // 「开始新的填写」、讀取檔案：之後存的是另一筆。
  var pageReset = window.resetState;
  window.resetState = function () {
    var r = pageReset.apply(this, arguments);
    caseId = uid();
    return r;
  };
  var pageLoad = window.load;
  window.load = function () {
    var r = pageLoad.apply(this, arguments);
    caseId = uid();
    save(); // 讀進來的是完整的一份就直接是報告，存一筆
    return r;
  };

  // 登入回來：把交卷時暫存的那一份載回報告、照原本的 clientCaseId 再存一次（同一帳號才還）。
  if (pending && pending.payload && pending.caseId && pending.owner && pending.owner === uidOf(get(USER_TOKEN_KEY) || '')) {
    try {
      pageLoad(JSON.stringify(pending.payload));
      caseId = pending.caseId;
      save();
    } catch (_) { /* 載不回來就照一般開新的一份 */ }
  }
})();

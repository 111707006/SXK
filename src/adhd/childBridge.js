/*
 * SXK 2026-12-13 加：兒少 ADHD 頁面（CHILD/森心康家长评估系统_20261213.html）的橋接腳本。
 * 客戶原檔不改；我們加的行為全部在這一檔。由 src/adhd/childPage.ts 插在 <head> 的最前面。
 *
 * 執行時機：在客戶頁面所有 script 之前。客戶頁面的主程式一載入就 `let state=Vault.load()`（讀本機紀錄），
 * 所以「沒登入就轉走」「換人就清本機紀錄」「只讀時把本機儲存換成記憶體裡的」都要趕在那之前做；
 * 要等客戶頁面跑完才能做的（包 Vault.save、切到報告）放在 DOMContentLoaded。
 *
 * 用到的客戶頁面東西（探針在 src/adhd/childPage.ts）：window.Vault.save、全域的 state 與 go、
 * 本機紀錄的鍵 `sxk.family.records.v1.*`、備份的格式標記 `sxk-family-assessment`。
 *
 * 三種模式（看網址）：
 *   /child/                  作答：要登入；任何一次評估（session）只要完成了至少一份量表，就把那一次存到伺服器
 *   /child/?view=<id>        家長看自己的一筆（只讀）
 *   /child/?admin-view=<id>  後台看一筆（只讀，後台通行證）
 *
 * 不打包、不 import —— 跟客戶頁面同一個執行環境。
 */
(function () {
  'use strict';

  var USER_TOKEN_KEY = 'senxinkang_token'; // 與 src/utils/api.ts 同一個鍵
  var ADMIN_TOKEN_KEY = 'sxk_admin_token'; // 與 src/admin/adminApi.ts 同一個鍵
  var VAULT_PREFIX = 'sxk.family.records.v1.'; // 客戶頁面的本機紀錄
  var LOCAL_PREFIXES = ['sxk.family.', 'sxk.channel.', 'sxk.clinic.']; // 換人時清掉的（客戶頁面寫的全部）
  var OWNER_KEY = 'sxk_child_owner'; // 本機紀錄是誰的
  var SAVE_URL = '/api/adhd/assessments';
  var FORMAT = 'sxk-family-assessment';
  var CASE_ID = /^[A-Za-z0-9-]{8,100}$/; // 與 src/adhd/payload.ts 的 CLIENT_CASE_ID 相同

  var params = new URLSearchParams(location.search);
  var viewId = params.get('view');
  var adminViewId = params.get('admin-view');
  var ls = window.localStorage;

  function get(k) { try { return ls.getItem(k); } catch (_) { return null; } }
  function set(k, v) { try { ls.setItem(k, v); } catch (_) {} }

  /** 通行證裡的帳號 id（只拿來分本機紀錄，不當身分驗證 —— 那是伺服器的事）。 */
  function uidOf(token) {
    try {
      var p = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
      return String(JSON.parse(atob(p)).uid || '');
    } catch (_) { return ''; }
  }

  function hidePage() { document.documentElement.style.visibility = 'hidden'; }
  function showPage() { document.documentElement.style.visibility = ''; }
  function toLogin() {
    hidePage();
    location.replace('/?next=' + encodeURIComponent(location.pathname + location.search));
  }
  function whenReady(fn) { document.addEventListener('DOMContentLoaded', fn); }
  function addStyle(css) {
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ───────────────────────── 頁首的排法（客戶 2026-12-21）─────────────────────────
  // 字標換成模組的全名（`childPage.ts` 的 CHILD_TEXT_PATCHES）之後比原本長得多，原檔的頁首是「字標｜導覽」一列、
  // 窄螢幕（微信裡約 390px）兩邊互擠，字被擠成一兩個字一行。這裡改成：字標不換行（放不下就省略號）、導覽的每一項不換行；
  // 900px 以下字標自己一列，導覽在下一列、放不下就左右捲。
  // 這一段比客戶頁面自己的 <style> 早進 <head>，所以選擇器都多寫一層（header.mast …）壓過原檔同名的規則。
  addStyle(
    'header.mast .headerIn{gap:16px}' +
    'header.mast .headerIn .brand{min-width:0;flex:0 1 auto;font-size:1.2rem;letter-spacing:.02em;line-height:1.35;text-align:left;white-space:nowrap}' +
    'header.mast .headerIn .brand>span{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    'header.mast .headerIn nav{flex:none;gap:6px}' +
    'header.mast .headerIn nav button,header.mast .headerIn nav a{flex:none;white-space:nowrap}' +
    'header.mast .headerIn nav a.sxk-home{margin-left:4px;padding:8px 12px;font-size:.94rem;line-height:inherit}' +
    '@media(max-width:900px){' +
    'header.mast .headerIn{height:auto;min-height:0;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:4px;padding:10px 0 6px}' +
    'header.mast .headerIn .brand{font-size:1.06rem;letter-spacing:.01em;justify-content:flex-start;width:100%}' +
    'header.mast .headerIn nav{gap:2px;margin:0 -8px;padding:0 0 2px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}' +
    'header.mast .headerIn nav::-webkit-scrollbar{display:none}' +
    'header.mast .headerIn nav button,header.mast .headerIn nav a.sxk-home{margin-left:0;padding:6px 9px;font-size:.86rem}' +
    '}'
  );

  /** 角落一行字。 */
  var toastEl = null;
  function toast(text, retry) {
    if (!document.body) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'noPrint';
      toastEl.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;max-width:80vw;padding:10px 14px;' +
        'border-radius:12px;background:#24332c;color:#fff;font-size:13px;line-height:1.5;box-shadow:0 6px 20px rgba(0,0,0,.2)';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.display = '';
    toastEl.style.cursor = retry ? 'pointer' : '';
    toastEl.onclick = retry || null;
    if (!retry) setTimeout(function () { if (toastEl) toastEl.style.display = 'none'; }, 2500);
  }

  // ───────────────────────── 報告裡的「添加医助」二維碼（同成人 ADHD 的 bridge.js）─────────────────────────
  var QR_ID = 'sxk-assistant-qr';
  // 綠底白字、二維碼留在白色圓角底上（客戶 2026-12-21）；這一塊 2026-12-23 起只在報告結尾，外殼首頁不放。
  var QR_TITLE = '添加医助，了解后续安排';
  var qrSrc = '';
  function paintQr() {
    var rep = document.querySelector('#main .report');
    if (!qrSrc || !rep || document.getElementById(QR_ID)) return;
    var box = document.createElement('section');
    box.id = QR_ID;
    box.style.cssText = 'margin-top:24px;padding:24px 20px;border-radius:16px;background:#3D4B3B;color:#fff;' +
      '-webkit-print-color-adjust:exact;print-color-adjust:exact;' +
      'display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;break-inside:avoid';
    var title = document.createElement('h3');
    title.textContent = QR_TITLE;
    title.style.cssText = 'margin:0;font-size:17px;color:#fff';
    var img = document.createElement('img');
    img.alt = '医助二维码';
    img.src = qrSrc;
    img.style.cssText = 'width:176px;height:176px;padding:10px;box-sizing:border-box;border-radius:16px;background:#fff;object-fit:contain';
    var hint = document.createElement('p');
    hint.className = 'noPrint';
    hint.textContent = '微信内长按二维码即可识别添加。';
    hint.style.cssText = 'margin:0;font-size:13px;color:rgba(255,255,255,.85)';
    box.appendChild(title);
    box.appendChild(img);
    box.appendChild(hint);
    rep.appendChild(box);
  }
  /** `token`：受評者的通行證（看他歸屬單位自己的那一張）；後台檢視不帶。 */
  function watchReport(token) {
    fetch('/api/wecom-qr', token ? { headers: { Authorization: 'Bearer ' + token } } : {})
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (d) { qrSrc = (d && typeof d.url === 'string' && d.url) || '/kefu-qr.jpg'; paintQr(); });
    var main = document.getElementById('main');
    if (main) new MutationObserver(paintQr).observe(main, { childList: true });
  }

  // ───────────────────────── 只讀檢視 ─────────────────────────
  if (viewId || adminViewId) {
    var admin = !!adminViewId;
    var token = get(admin ? ADMIN_TOKEN_KEY : USER_TOKEN_KEY);
    var id = admin ? adminViewId : viewId;
    hidePage();
    if (!token) {
      if (admin) { whenReady(function () { document.body.textContent = '请先登录后台。'; showPage(); }); return; }
      toLogin();
      return;
    }
    // 只讀時本機儲存換成記憶體裡的：這一筆不會被存成這台裝置上的本機紀錄（後台人員的電腦上不留別人的資料），
    // 這台裝置原本的本機紀錄也不會混進來。
    var mem = {};
    var fake = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = {}; },
      key: function (i) { return Object.keys(mem)[i] || null; },
      get length() { return Object.keys(mem).length; },
    };
    try { Object.defineProperty(window, 'localStorage', { value: fake, configurable: true }); } catch (_) {}

    var fetched = fetch((admin ? '/api/admin/adhd/assessments/' : SAVE_URL + '/') + encodeURIComponent(id), {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    }).then(function (r) {
      if (r.status === 401 && !admin) { toLogin(); throw new Error('401'); }
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
    // 讓 rejection 有人接（DOMContentLoaded 之前就失敗時不要變成 unhandled）。
    fetched.catch(function () {});

    whenReady(function () {
      function failed(e) {
        document.body.textContent = '这份结果读取失败（' + (e && e.message || '') + '）。';
        showPage();
      }
      fetched.then(function (body) {
        var payload = body && body.payload;
        if (!payload || payload.format !== FORMAT || !payload.session) throw new Error('format');
        // 存下的那一份是受評者端送上來的，不能直接拿去畫：先過客戶頁面自己對「匯入的備份」做的那一套檢查
        //（Vault.normalize：欄位型別、值域、題號都要對得上題庫），不過就不畫（code review 2026-12-14）。
        var forms = Object.assign({}, window.LEGACY_FORMS, window.FORMS);
        var session = window.Vault.normalize(payload.session, forms, false);
        // 頁面此時讀到的是空的本機紀錄（上面換成記憶體裡的了）；`state` 是客戶頁面頂層的 let。
        state.sessions = [session]; // eslint-disable-line no-undef
        state.active = session.id; // eslint-disable-line no-undef
        // 只讀：頁首導覽、報告裡「返回本次量表」、頁尾的說明鈕、匯出／匯入都收起來，頁首的字標不能點回首頁。
        addStyle('.headerIn nav,.report>.crumb,footer.footer button,[data-act="export"],[data-act="import"]{display:none!important}' +
          '.headerIn .brand{pointer-events:none}');
        watchReport(admin ? '' : token);
        window.go('report');
        showPage();
      }).catch(failed);
    });
    return;
  }

  // ───────────────────────── 作答 ─────────────────────────
  var userToken = get(USER_TOKEN_KEY);
  if (!userToken) { toLogin(); return; }

  // 換了一個人登入：這台裝置上前一位的本機紀錄清掉（合作單位的共用平板）。
  var me = uidOf(userToken);
  if (get(OWNER_KEY) !== me) {
    try {
      var drop = [];
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (!k) continue;
        for (var j = 0; j < LOCAL_PREFIXES.length; j++) if (k.indexOf(LOCAL_PREFIXES[j]) === 0) { drop.push(k); break; }
      }
      drop.forEach(function (key) { ls.removeItem(key); });
    } catch (_) {}
    set(OWNER_KEY, me);
  }

  /**
   * 每一次評估上一次送出去時「會進報告的那一部分」（`reportKey`）。一樣就不再送：
   * 客戶頁面每點一個選項都存一次本機，草稿階段的作答不必每一題都上傳（code review 2026-12-14：
   * 一個孩子兩百多題，同一條網路幾個家庭一起填會撞到 /api 的限流）。草稿留在本機，那一份量表按完成時才一起送。
   */
  var sent = {};
  var timer = null;
  var pending = null;

  function hasDone(session) {
    var records = session && session.records;
    if (!records) return false;
    for (var key in records) if (records[key] && records[key].status === 'done') return true;
    return false;
  }

  /** 節點的關注程度（客戶頁面 Overview 的 levelOf，字要跟 src/adhd/childPayload.ts 的 CHILD_TIERS 一樣）。 */
  function levelText(n) {
    var l = n && n.level;
    if (l === 'priority' || l === '显著') return '重点关注';
    if (l === 'review' || l === '中等') return '进一步关注';
    if (l === '轻微') return '适度关注';
    return l === 'observe' ? '常规关注' : '仅看分数';
  }

  /** 已完成的量表各維度的分數與關注程度（用客戶頁面自己的計分，同報告「本次结果一览」）；算不出來回 undefined。 */
  function summaryOf(session) {
    try {
      var forms = [];
      for (var id in session.records) {
        var r = session.records[id];
        var f = (window.FORMS && window.FORMS[id]) || (window.LEGACY_FORMS && window.LEGACY_FORMS[id]);
        if (!r || r.status !== 'done' || !f) continue;
        var nodes = window.Nodes.get(f, r, session) || [];
        if (id === 'chexi') nodes = nodes.filter(function (n) { return n.groupKind === 'factor'; });
        nodes = nodes.slice(0, 40).map(function (n) {
          return { label: String(n.label).slice(0, 100), value: String(n.value).slice(0, 200), level: levelText(n) };
        });
        if (nodes.length) forms.push({ id: id, title: String(f.title || id).slice(0, 100), nodes: nodes });
      }
      return forms.length ? { forms: forms } : undefined;
    } catch (_) { return undefined; }
  }

  /** 孩子的基本資料＋已完成的量表：這些變了才需要再存一次。 */
  function reportKey(session) {
    var done = {};
    Object.keys(session.records).sort().forEach(function (id) {
      var r = session.records[id];
      if (r && r.status === 'done') done[id] = r;
    });
    return JSON.stringify([session.name, session.role, session.dob, session.date, session.grade, session.sex,
      session.focus, session.concern, done]);
  }

  function post(session, withSummary) {
    return fetch(SAVE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + userToken },
      body: JSON.stringify({
        module: 'child',
        clientCaseId: session.id,
        payload: { format: FORMAT, version: 1, session: session, summary: withSummary ? summaryOf(session) : undefined },
      }),
    });
  }

  function sendOne(session) {
    var key = reportKey(session);
    if (sent[session.id] === key) return;
    post(session, true).then(function (r) {
      // 400＝伺服器不收這一份的形狀。先當成是分數摘要的問題，不帶摘要再送一次（報告照樣看得到，只是列表沒有結論）。
      return r.status === 400 ? post(session, false) : r;
    }).then(function (r) {
      if (r.status === 401) { toLogin(); return; }
      if (r.ok) { sent[session.id] = key; toast('结果已保存到您的账号'); return; }
      if (r.status === 400) {
        // 還是不收（例如內容超過上限）：不再自動重送，但要講，不能讓家長以為存了。
        sent[session.id] = key;
        toast('「' + String(session.name).slice(0, 20) + '」的结果未能保存到账号，请先在“我的记录”导出备份，并联系工作人员。', function () {
          if (toastEl) toastEl.style.display = 'none';
        });
        return;
      }
      throw new Error(String(r.status));
    }).catch(function () {
      toast('结果尚未保存到账号，点这里重试', function () { sync(pending); });
    });
  }

  function sync(state) {
    if (!state || !Array.isArray(state.sessions)) return;
    state.sessions.forEach(function (s) {
      if (s && typeof s.id === 'string' && CASE_ID.test(s.id) && hasDone(s)) sendOne(s);
    });
  }

  function later(state) {
    pending = state;
    clearTimeout(timer);
    timer = setTimeout(function () { sync(pending); }, 800);
  }

  whenReady(function () {
    // 客戶頁面每一次改動都走 Vault.save(state)：包一層，存完本機再存伺服器。
    var vault = window.Vault;
    if (vault && typeof vault.save === 'function') {
      var save = vault.save;
      vault.save = function (state) {
        var r = save.apply(this, arguments);
        later(state);
        return r;
      };
    }
    watchReport(userToken);
    // 匯入的備份（「导入记录」）也會存進帳號、本機刪掉的不會從帳號刪：帳號裡的是完成過的評估的紀錄（同成人那兩項）。
    // 這台裝置上原本就有、還沒送過的也補送一次（`state` 是客戶頁面頂層的 let，別的 script 讀得到）。
    try { later(state); } catch (_) {} // eslint-disable-line no-undef

    // 頁首加一個連結回外殼（/：歷次結果、其他篩查）。
    var nav = document.querySelector('.headerIn nav');
    if (nav) {
      var a = document.createElement('a');
      a.href = '/';
      a.textContent = '返回首页';
      // 間距與字級在上面「頁首的排法」那一段（窄螢幕要縮，行內樣式縮不了）。
      a.className = 'sxk-home';
      a.style.cssText = 'border-radius:999px;color:inherit;text-decoration:none;white-space:nowrap';
      nav.appendChild(a);
    }
  });
})();

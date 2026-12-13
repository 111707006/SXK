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
  var QR_TITLE = '添加医助，了解后续安排';
  var qrSrc = '';
  function paintQr() {
    var rep = document.querySelector('#main .report');
    if (!qrSrc || !rep || document.getElementById(QR_ID)) return;
    var box = document.createElement('section');
    box.id = QR_ID;
    box.style.cssText = 'margin-top:24px;padding:20px;border:1px solid rgba(22,45,34,.14);border-radius:16px;background:#fff;' +
      'display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;break-inside:avoid';
    var title = document.createElement('h3');
    title.textContent = QR_TITLE;
    title.style.cssText = 'margin:0;font-size:17px';
    var img = document.createElement('img');
    img.alt = '医助二维码';
    img.src = qrSrc;
    img.style.cssText = 'width:168px;height:168px;object-fit:contain';
    var hint = document.createElement('p');
    hint.className = 'noPrint';
    hint.textContent = '微信内长按二维码即可识别添加。';
    hint.style.cssText = 'margin:0;font-size:13px;opacity:.7';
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

    // 客戶頁面一載入就讀本機紀錄，所以這一筆要在它之前同步拿到、放進（記憶體裡的）本機紀錄。
    var problem = '';
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', (admin ? '/api/admin/adhd/assessments/' : SAVE_URL + '/') + encodeURIComponent(id), false);
      xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      xhr.send(null);
      if (xhr.status === 401 && !admin) { toLogin(); return; }
      if (xhr.status !== 200) throw new Error(String(xhr.status));
      var payload = JSON.parse(xhr.responseText).payload;
      var session = payload && payload.session;
      if (!payload || payload.format !== FORMAT || !session || typeof session.id !== 'string') throw new Error('format');
      mem[VAULT_PREFIX + 'view'] = JSON.stringify({
        at: new Date().toISOString(),
        parents: [],
        state: { version: 1, active: session.id, sessions: [session] },
      });
    } catch (e) {
      problem = '这份结果读取失败（' + (e && e.message || '') + '）。';
    }

    whenReady(function () {
      if (problem) { document.body.textContent = problem; showPage(); return; }
      try {
        // 頁首的導覽、報告裡「返回本次量表」都收起來（只讀）；頁首的字標不能點回首頁。
        addStyle('.headerIn nav,.report>.crumb{display:none!important}.headerIn .brand{pointer-events:none}');
        watchReport(admin ? '' : token);
        window.go('report');
      } catch (e2) {
        document.body.textContent = '这份结果读取失败（' + (e2 && e2.message || '') + '）。';
      }
      showPage();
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

  /** 每一次評估上一次送出去的內容（一樣就不再送）。 */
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

  function sendOne(session) {
    var body = JSON.stringify({
      module: 'child',
      clientCaseId: session.id,
      payload: { format: FORMAT, version: 1, session: session, summary: summaryOf(session) },
    });
    if (sent[session.id] === body) return;
    fetch(SAVE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + userToken },
      body: body,
    }).then(function (r) {
      if (r.status === 401) { toLogin(); return; }
      // 400＝這一份形狀伺服器不收（例如稱呼太長）：記下來不再重送，本機那一份還在。
      if (r.ok || r.status === 400) sent[session.id] = body;
      if (r.ok) toast('结果已保存到您的账号');
      else if (r.status !== 400) throw new Error(String(r.status));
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
    // 這台裝置上原本就有、還沒送過的也補送一次（`state` 是客戶頁面頂層的 let，別的 script 讀得到）。
    try { later(state); } catch (_) {} // eslint-disable-line no-undef

    // 頁首加一個連結回外殼（/：歷次結果、其他篩查）。
    var nav = document.querySelector('.headerIn nav');
    if (nav) {
      var a = document.createElement('a');
      a.href = '/';
      a.textContent = '返回首页';
      a.style.cssText = 'margin-left:8px;padding:6px 12px;border-radius:999px;font-size:14px;color:inherit;text-decoration:none;white-space:nowrap';
      nav.appendChild(a);
    }
  });
})();

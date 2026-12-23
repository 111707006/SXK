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
  // 兒童青少年版（2026-12-17）用同一支 bridge，看路徑分：存檔的模組、交卷暫存的鍵都分開。
  var CHILD = location.pathname.indexOf('/psych-child/') === 0;
  var MODULE = CHILD ? 'psych_child' : 'psych';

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

  // ───────────────────── 返回首頁（使用者 2026-12-06） ─────────────────────
  // 頁首右上角一個連結回外殼（/：歷次結果、開始新的評估）。後台只讀（iframe）不放。
  function addHomeLink(selector, style) {
    var container = adminViewId || typeof document.querySelector !== 'function' ? null : document.querySelector(selector);
    if (!container) return;
    var a = document.createElement('a');
    a.href = '/';
    a.className = 'noprint sxk-home';
    a.textContent = '返回首页';
    a.style.cssText = 'flex:none;color:#fff;text-decoration:none;border:1px solid rgba(255,255,255,.55);border-radius:8px;' +
      'padding:5px 14px;font-size:14px;line-height:1.5;white-space:nowrap;' + (style || '');
    container.appendChild(a);
    var print = document.createElement('style');
    print.textContent = '@media print{.sxk-home{display:none!important}}';
    document.head.appendChild(print);
  }
  addHomeLink('#top .bar');

  // ───────────────────── 個案編號（客戶 2026-12-21 第二輪） ─────────────────────
  // 受評者看不到個案編號（頁首那一格、報告右上角）：藏的那一條 CSS 在 src/adhd/page.ts 換進頁面自己的 <style>，
  // 認 <html> 上沒有 sxk-staff。後台只讀照舊看得到（工作人員對檔案用），所以只在這裡加上。
  if (adminViewId) document.documentElement.className += ' sxk-staff';

  // ───────────────────── 頁尾的字（2026-12-02） ─────────────────────
  // 客戶原檔的頁尾寫「不会自动保存或上传」，接上平台以後結果會存到伺服器，這句不對。使用者 2026-12-02 選由
  // bridge 換成我們的版本（設計文件 §9.1）。原句找不到（客戶換版）就不動，探針（src/adhd/page.ts）會先讓建置失敗。
  // 三種模式都換：只讀檢視也看得到頁尾。2026-12-05 拿掉「保存档案」之後，不再提「另存的档案」。
  var OLD_FOOTER = '资料不会自动保存或上传；档案含个人与健康相关资料，请妥善保管。';
  var NEW_FOOTER = '完成作答后，结果会保存到您登录的账号，登录后可以再次查看。';

  var footers = document.querySelectorAll('footer');
  for (var i = 0; i < footers.length; i++) {
    if (footers[i].textContent.indexOf(OLD_FOOTER) !== -1) {
      footers[i].textContent = footers[i].textContent.split(OLD_FOOTER).join(NEW_FOOTER);
    }
  }

  // ───────────────────── 知情同意書（2026-12-05） ─────────────────────
  // 客戶 2026-12-05 給的《心理自评知情同意书（成人版）》（docx）整份取代客戶原檔的 consentHtml，字一個都不改。
  // 外框照原檔：標題、條列、「我已阅读并同意」與「关闭」兩顆鈕（data-action 由客戶頁面的點擊處理接）。
  // 原檔最後那一行危機提示（CRISIS）不另外畫：新同意書第七段就是。
  // 兒少版（客戶 2026-12-21 第二輪：「同步成人版知情同意书」）：內文與成人版同一份，標題寫「儿少版」；
  // 使用者同一天補兩處（成人版的寫法套在未成年人身上不對）：誰來填（小學題本是家長角度寫的，取自原檔 roleHint 的說法）、
  // 監護人知情同意那一句（原檔兒少版同意書本來就有，原句放回「自愿参与」開頭）。
  // 基本資料那一格的勾選句是頁面自己的，兒少版照舊寫「监护人与本人已阅读并同意」。
  var CONSENT_TITLE = CHILD ? '心理自评知情同意书（儿少版）' : '心理自评知情同意书（成人版）';
  var CONSENT_INTRO = '本量表仅为个人自我状态筛查工具，本平台不提供诊断、治疗、心理咨询、心理危机干预服务，' +
    '测评结果不能作为任何情事判定依据。请仔细阅读全部内容，确认理解后再继续。';
  var CONSENT_SECTIONS = [
    ['一、测评目的', [
      '本量表用于帮助您了解近 14 天自身情绪与行为状况，仅供个人自我参考，协助您自行判断是否有必要另行寻求外部专业协助，不具备诊断效力。',
    ]],
    ['二、测评内容与耗时', [
      CHILD
        ? '由本人或家属填写：小学阶段的题目是从家长角度写的，建议由家属填写；初中、高中阶段的题目是以孩子口吻写的，家属协助时请按孩子本人的回答填写。共 35 题，预计耗时 5–10 分钟，请依照真实情况作答。'
        : '原则上由本人独立阅读、自主填写；仅在本人客观上无法自主作答时，才可由家属协助填写。共 35 题，预计耗时 5–10 分钟，请依照您真实情况作答。',
    ]],
    ['三、自愿参与', [
      '参与完全自愿。' + (CHILD ? '未满 18 岁者须经监护人知情同意，同时尊重孩子本人的意愿。' : '') +
        '您可以在填写过程中随时停止、退出，不会因此受到任何不利影响。提交测评后，您有权撤回本次同意，' +
        '并通过平台公示渠道申请删除本次测评记录；撤回同意前已经依法完成的数据处理仍然有效。',
    ]],
    ['四、可能带来的不适', [
      '部分题目可能唤起负面感受，造成不安、难受等情绪。如过程中难以承受，您可以随时暂停或退出。' +
        '本平台无工作人员实时跟进您的状态，有需要请自行联系信任的亲友或外部专业人员。',
    ]],
    ['五、个人信息与隐私保护', [
      '本次测评会收集您的账号信息、作答内容、测评结果；如您主动填写姓名、出生日期，则一并收集。' +
        '以上属于健康相关敏感个人信息，仅用于生成自评报告、供您登录后回看本次测评结果。',
      '数据留存：测评数据保存于您的账号下；您可以按平台找寻客服进行申请查询、更正、删除。',
      '后台访问：仅限本平台内已授权、最小必要权限的工作人员，在留有访问日志的前提下访问数据；' +
        '不会未经您许可向第三方出售、转让您的测评信息。合作机构（如有）查看权限需要另行单独告知并取得您同意。',
      '统计与研究使用：平台可能将您的作答数据经去标识化、汇总处理后（去除姓名、账号、联系方式等可直接或间接识别到您个人的信息），' +
        '用于量表质量评估、统计分析与学术 / 产品研究，以及对外发布不含任何可识别个人身份信息的汇总结果。' +
        '该等使用不会用于对您个人作出任何决定，也不会以可识别到您个人的形式对外提供。',
      '下载评估结果：点击时，会在您自己的设备本地生成文件，文件可能包含姓名、出生日期、自评结果等信息。' +
        '本地文件不受平台管控，设备遗失、外泄带来的风险由您自行承担，请妥善保管。',
      '保密例外：依据国家《个人信息保护法》第十三条第（三）项、第十三条第（四）项、第十八条等要求，' +
        '或发生可能危及您本人或他人生命安全的紧急情形时，平台可依法向公安、医疗机构、相关人员披露必要信息，目的是保护人身安全。',
    ]],
    ['六、结果使用与责任边界', [
      '本自评结果仅为个人参考，不是医学诊断，也不属于专业心理评估意见，不能替代精神科医师、心理治疗师或其他专业人员的评估与干预。' +
        '是否就医、寻求专业帮助，由您本人独立决定。在平台已经完整履行本知情告知、平台不存在过错的前提下，' +
        '您依据自评结果自行做出的各类决定及其后果，由您自行承担。本平台不承担因自行解读结果、拒绝寻求专业协助而产生的损害责任。',
    ]],
    ['七、紧急危机提示', [
      '如果您当下存在伤害自己、伤害他人的想法，或是正处在危险状态，请立刻拨打 110、120，或直接前往就近医院急诊；' +
        '也可以拨打全国统一心理援助热线 12356。本平台不提供实时危机干预，无法主动感知和介入您的危险状态。',
    ]],
    ['八、其他说明', [
      '本知情同意书如有版本更新，平台将在页面公示新版本；您继续使用自评服务，视为知悉并接受更新后的内容。',
    ]],
  ];

  window.consentHtml = function () {
    var body = '';
    for (var s = 0; s < CONSENT_SECTIONS.length; s++) {
      var paras = CONSENT_SECTIONS[s][1];
      var ps = '';
      for (var j = 0; j < paras.length; j++) ps += '<p style="margin:0 0 4px">' + paras[j] + '</p>';
      body += '<li><b>' + CONSENT_SECTIONS[s][0] + '</b>' + ps + '</li>';
    }
    return '<h3>' + CONSENT_TITLE + '</h3><p style="font-size:14px;margin:0 0 10px">' + CONSENT_INTRO + '</p>' +
      '<ol style="list-style:none;padding-left:0">' + body + '</ol>' +
      '<div class="actions">' +
      '<button type="button" data-action="consentYes" data-value="" class="primary">我已阅读并同意</button>' +
      '<button type="button" data-action="consentClose" data-value="" class="">关闭</button></div>';
  };

  // ───────────────────── 拿掉讀檔與保存檔案（2026-12-05） ─────────────────────
  // 使用者 2026-12-05：基本資料下的「读取已保存的档案」、報告最後的「保存档案」都拿掉（結果已經存到帳號）。
  // 三種模式都藏；客戶頁面會整塊重畫，所以用 CSS 藏，不刪節點。「开始新的填写」的確認原本叫人先「保存档案」，換掉那一句。
  var hideStyle = document.createElement('style');
  hideStyle.textContent = '[data-action="load"],[data-action="save"],#s-info .minor{display:none!important}';
  document.head.appendChild(hideStyle);

  var OLD_NEW_CONFIRM = '开始新的填写会清空本页内容。需要保留请先「保存档案」。继续？';
  var NEW_NEW_CONFIRM = '开始新的填写会清空本页内容，继续？';
  var pageConfirm = window.confirm;
  if (typeof pageConfirm === 'function') {
    window.confirm = function (msg) {
      return pageConfirm.call(window, msg === OLD_NEW_CONFIRM ? NEW_NEW_CONFIRM : msg);
    };
  }

  // ───────────────────── 報告結尾的「添加医助」二維碼（客戶 2026-12-23：放到報告結尾，不在首頁） ─────────────────────
  // 與 bridge.js、childBridge.js 同一塊（標題同一句，結構測試比對）：綠底白字、二維碼在白色圓角底上。
  // 放在報告內容最後、「开始新的填写」那排鈕的上面。圖是後台上傳的那一張（登入的人看他的合作單位，沒有退預設），都沒有用內建的。
  // 客戶頁面每次重畫報告都會清掉這一塊，由 MutationObserver 補回去。
  var QR_ID = 'sxk-assistant-qr';
  var QR_TITLE = '添加医助，了解后续安排';
  var QR_FALLBACK = '/kefu-qr.jpg';
  var qrSrc = '';
  function paintQr() {
    var rep = document.getElementById('s-report');
    if (!qrSrc || !rep || !rep.firstChild || document.getElementById(QR_ID)) return;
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
    hint.className = 'noprint';
    hint.textContent = '微信内长按二维码即可识别添加。';
    hint.style.cssText = 'margin:0;font-size:13px;color:rgba(255,255,255,.85)';
    box.appendChild(title);
    box.appendChild(img);
    box.appendChild(hint);
    rep.insertBefore(box, rep.querySelector('.actions'));
  }
  var reportEl = typeof MutationObserver === 'function' && typeof fetch === 'function' && document.getElementById('s-report');
  if (reportEl) {
    new MutationObserver(paintQr).observe(reportEl, { childList: true });
    var qrToken = adminViewId ? null : get(USER_TOKEN_KEY);
    fetch('/api/wecom-qr', { headers: qrToken ? { Authorization: 'Bearer ' + qrToken } : {}, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (body) {
        qrSrc = body && typeof body.url === 'string' && body.url.indexOf('/media/wecom/') === 0 ? body.url : QR_FALLBACK;
        paintQr();
      });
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
    // 只讀：開新填寫、上方的步驟都藏起來（讀檔、保存檔案上面已經藏了；報告本身與「列印」照留）。
    var style = document.createElement('style');
    style.textContent = '#top .steps,[data-action="new"]{display:none!important}';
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
  var PENDING_KEY = CHILD ? 'sxk_psych_child_pending' : 'sxk_psych_pending';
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

(function (global) {
  "use strict";

  var STORAGE_USER_KEY = "ootd_user_id";
  var STORAGE_NICKNAME_KEY = "ootd_plaza_nickname";
  var NICKNAME_POOL = [
    "穿搭小天才",
    "省钱雷达",
    "衣橱猎人",
    "潮流观察员",
    "折扣猎手",
    "搭配日记",
    "闪光弹选手",
    "夜猫造型师"
  ];
  var REQUEST_TIMEOUT_MS = 8000;
  var LIKE_ANIMATION_MS = 460;
  var MAX_NICKNAME_LENGTH = 24;
  var MAX_STYLE_TITLE_LENGTH = 40;
  var MAX_COMMENT_LENGTH = 120;
  var PREVIEW_HINT = "支持 assets/、/runtime-assets/ 或本站图片地址";

  var ITEM_CATALOG = {
    female: {
      tops: [
        { id: "C004", name: "墨绿缎面衬衫" },
        { id: "C008", name: "焦糖亮片派对上衣" },
        { id: "C003", name: "燕麦色针织开衫" },
        { id: "C071", name: "雾灰蕾丝系带开衫" },
        { id: "C072", name: "摩卡粗棒针开衫" },
        { id: "C073", name: "奶白绞花毛衣" },
        { id: "C074", name: "藏青刺绣卫衣" },
        { id: "C075", name: "奶白泡泡袖衬衫" },
        { id: "C091", name: "雾蓝珍珠蕾丝胸衣" },
        { id: "C111", name: "月白交领冰蓝披帛上衣" },
        { id: "C112", name: "冰蓝金边樱粉结马甲衬衫" }
      ],
      bottoms: [
        { id: "C002", name: "酒红高腰阔腿西装裤" },
        { id: "C006", name: "墨绿百褶半身长裙" },
        { id: "C062", name: "黑色高腰A字半身裙" },
        { id: "C081", name: "灰蓝垂感阔腿裤" },
        { id: "C082", name: "格纹斜裁拼接裙" },
        { id: "C083", name: "蓝灰细格蛋糕裙" },
        { id: "C084", name: "藏青格纹织带牛仔裤" },
        { id: "C085", name: "千鸟格百褶短裙" },
        { id: "C101", name: "雾蓝蕾丝六层蓬蓬裙" },
        { id: "C121", name: "藏青樱粉流苏百褶长裙" },
        { id: "C122", name: "冰蓝云纹金边荷叶半裙" }
      ]
    },
    male: {
      tops: [
        { id: "C013", name: "雾霾蓝牛津纺衬衫" },
        { id: "C014", name: "藏青连帽卫衣" },
        { id: "C018", name: "象牙白针织Polo衫" }
      ],
      bottoms: [
        { id: "M002", name: "酒红高腰西装裤（男款）" },
        { id: "C012", name: "藏青工装束脚裤" },
        { id: "C016", name: "焦糖直筒牛仔裤" }
      ]
    }
  };

  var GRADE_LABELS = {
    S: "猜价 S 级",
    A: "猜价 A 级",
    B: "猜价 B 级",
    C: "猜价 C 级"
  };

  // 猜价称号（与试衣间 adapter.js 的 GUESS_TITLE_CATALOG 保持一致的精简镜像）
  var MAX_GUESS_TITLE_LENGTH = 24;
  var TITLE_META_BY_NAME = {
    "天选定价之神": { shortLabel: "🎯 定价之神", rarity: "SSR" },
    "秘境高定鉴赏家": { shortLabel: "🌟 秘境鉴赏", rarity: "SSR" },
    "连击估价大师": { shortLabel: "⚡ 连击大师", rarity: "SSR" },
    "刀法如神砍价宗师": { shortLabel: "✂️ 砍价宗师", rarity: "SR" },
    "豪横高奢鉴定官": { shortLabel: "💎 高奢鉴定", rarity: "SR" },
    "省钱人形计算器": { shortLabel: "👑 人形计算", rarity: "SR" },
    "大促金牌买手": { shortLabel: "✨ 金牌买手", rarity: "R" },
    "天选砍价锦鲤": { shortLabel: "🔥 砍价锦鲤", rarity: "R" },
    "惊喜捡漏发现官": { shortLabel: "🎁 捡漏达人", rarity: "R" },
    "气氛组时尚先驱": { shortLabel: "💫 气氛先驱", rarity: "R" }
  };
  var RARITY_LABELS = {
    SSR: "SSR · 传说",
    SR: "SR · 史诗",
    R: "R · 稀有"
  };

  var state = {
    initialized: false,
    userId: "",
    nickname: "",
    sort: "hot",
    gender: "all",
    posts: [],
    loading: false,
    loadSeq: 0,
    leaderboardSeq: 0,
    chancesSeq: 0,
    chances: null,
    myCard: null,
    likingIds: {},
    recentlyPromotedPostId: "",
    promotedTimer: null,
    submitting: false,
    formGrade: null,
    formGuessTitle: "",
    formGuessTitleRarity: "",
    formHiddenSetId: null,
    prefill: null,
    previewTimer: null,
    lastFocused: null
  };

  var dom = {};
  var memoryStorage = {};

  /* ------------------------------------------------------------------------
     Small utilities
     ------------------------------------------------------------------------ */

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function safeString(value) {
    if (value === null || value === undefined) return "";
    try {
      return String(value);
    } catch (_err) {
      return "";
    }
  }

  function toFiniteNumber(value) {
    if (typeof value === "number") {
      return isFinite(value) ? value : null;
    }
    if (typeof value === "string") {
      var trimmed = value.trim();
      if (!trimmed) return null;
      var num = Number(trimmed);
      return isFinite(num) ? num : null;
    }
    return null;
  }

  function normalizeGender(value) {
    var lower = safeString(value).trim().toLowerCase();
    if (lower === "female" || lower === "male") return lower;
    return "";
  }

  function normalizeGrade(value) {
    var upper = safeString(value).trim().toUpperCase();
    if (upper === "S" || upper === "A" || upper === "B" || upper === "C") return upper;
    return null;
  }

  function normalizeTitleRarity(value) {
    var upper = safeString(value).trim().toUpperCase();
    if (upper === "SSR" || upper === "SR" || upper === "R") return upper;
    return "";
  }

  // 称号胶囊元数据：优先用服务端/URL 传入的稀有度，缺失时按名称查表兜底
  function resolveGuessTitleMeta(title, rarity) {
    var name = safeString(title).trim();
    if (!name) return null;
    var known = hasOwn(TITLE_META_BY_NAME, name) ? TITLE_META_BY_NAME[name] : null;
    var rarityKey = normalizeTitleRarity(rarity) || (known ? known.rarity : "R");
    return {
      title: name,
      shortLabel: known ? known.shortLabel : (name.length > 6 ? name.slice(0, 6) : name),
      rarity: rarityKey,
      rarityLabel: RARITY_LABELS[rarityKey] || rarityKey,
      rarityClass: "rarity-" + rarityKey.toLowerCase()
    };
  }

  function esc(value) {
    return safeString(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatUsd(value) {
    var num = toFiniteNumber(value);
    if (num === null) return "$--";
    return "$" + num.toFixed(2);
  }

  function formatPercentValue(value) {
    var num = toFiniteNumber(value);
    if (num === null) return null;
    return String(Math.round(num * 10) / 10);
  }

  function formatInputNumber(value) {
    return String(Math.round(value * 100) / 100);
  }

  function getRankTitleFor(rank) {
    if (rank <= 3) return "全站高定穿搭官";
    if (rank <= 10) return "潮流风向标";
    return "新锐造型师";
  }

  function getRankTier(rank) {
    if (rank <= 3) return "gold";
    if (rank <= 10) return "elite";
    return "normal";
  }

  function likingKey(postId) {
    return "p_" + safeString(postId);
  }

  function getUrlParams() {
    try {
      var search = "";
      if (global.location && typeof global.location.search === "string") {
        search = global.location.search;
      }
      if (typeof URLSearchParams !== "undefined") {
        return new URLSearchParams(search);
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function paramVal(params, name) {
    if (!params || typeof params.get !== "function") return "";
    try {
      var value = params.get(name);
      if (value === null || value === undefined) return "";
      return String(value).trim();
    } catch (_err) {
      return "";
    }
  }

  /* ------------------------------------------------------------------------
     Storage & identity
     ------------------------------------------------------------------------ */

  function getStorage() {
    try {
      if (global && global.localStorage) return global.localStorage;
    } catch (_err) {
      // Ignore storage access errors (private mode / restricted context)
    }
    try {
      if (typeof localStorage !== "undefined" && localStorage) return localStorage;
    } catch (_err2) {
      // Ignore storage access errors
    }
    return null;
  }

  function storageGet(key) {
    var storage = getStorage();
    if (storage) {
      try {
        var value = storage.getItem(key);
        if (value !== null && value !== undefined) {
          memoryStorage[key] = String(value);
          return String(value);
        }
      } catch (_err) {
        // Fall through to memory mirror
      }
    }
    return hasOwn(memoryStorage, key) ? memoryStorage[key] : null;
  }

  function storageSet(key, value) {
    var str = String(value);
    memoryStorage[key] = str;
    var storage = getStorage();
    if (storage) {
      try {
        storage.setItem(key, str);
      } catch (_err) {
        // Ignore storage write errors
      }
    }
  }

  function randomHex(length) {
    var hex = "";
    try {
      var cryptoObj = (global && global.crypto) || (typeof crypto !== "undefined" ? crypto : null);
      if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
        var bytes = new Uint8Array(Math.ceil(length / 2));
        cryptoObj.getRandomValues(bytes);
        for (var i = 0; i < bytes.length; i += 1) {
          var part = bytes[i].toString(16);
          hex += part.length === 1 ? "0" + part : part;
        }
        return hex.slice(0, length);
      }
    } catch (_err) {
      // Fallback to Math.random below
    }
    while (hex.length < length) {
      hex += Math.floor(Math.random() * 16).toString(16);
    }
    return hex.slice(0, length);
  }

  function initIdentity(params) {
    var storedId = safeString(storageGet(STORAGE_USER_KEY)).trim();
    var urlUid = paramVal(params, "userId");
    var uid = storedId;
    if (!uid && urlUid) uid = urlUid;
    if (!uid) uid = "plaza_" + randomHex(16);
    uid = uid.slice(0, 128);
    if (uid !== storedId) storageSet(STORAGE_USER_KEY, uid);
    state.userId = uid;

    var storedNickname = safeString(storageGet(STORAGE_NICKNAME_KEY)).trim();
    if (!storedNickname || storedNickname.length > MAX_NICKNAME_LENGTH) {
      storedNickname = NICKNAME_POOL[Math.floor(Math.random() * NICKNAME_POOL.length)];
      storageSet(STORAGE_NICKNAME_KEY, storedNickname);
    }
    state.nickname = storedNickname;
  }

  /* ------------------------------------------------------------------------
     URL validation
     ------------------------------------------------------------------------ */

  function sanitizeImageUrl(raw) {
    var url = safeString(raw).trim();
    if (!url) return { ok: true, value: "" };
    if (/[\u0000-\u001F\u007F\s]/.test(url)) {
      return { ok: false, value: "", reason: "图片地址不能包含空格或控制字符" };
    }
    var lower = url.toLowerCase();
    if (
      lower.indexOf("javascript:") === 0 ||
      lower.indexOf("data:") === 0 ||
      lower.indexOf("vbscript:") === 0 ||
      lower.indexOf("blob:") === 0
    ) {
      return { ok: false, value: "", reason: "仅支持 assets/、/runtime-assets/ 或本站同源图片" };
    }
    if (
      url.indexOf("assets/") === 0 ||
      url.indexOf("/assets/") === 0 ||
      url.indexOf("runtime-assets/") === 0 ||
      url.indexOf("/runtime-assets/") === 0
    ) {
      if (url.indexOf("\\") !== -1) {
        return { ok: false, value: "", reason: "图片地址格式不正确" };
      }
      return { ok: true, value: url };
    }
    if (/^https?:\/\//i.test(url)) {
      try {
        var loc = (global && global.location) || {};
        var origin = safeString(loc.origin);
        var protocol = safeString(loc.protocol);
        if (!origin || origin === "null" || (protocol !== "http:" && protocol !== "https:")) {
          return { ok: false, value: "", reason: "仅支持本站同源图片地址" };
        }
        var parsed = new URL(url, origin);
        if (parsed.origin !== origin) {
          return { ok: false, value: "", reason: "不支持外部域名图片" };
        }
        var pathAndQuery = (parsed.pathname || "") + (parsed.search || "");
        if (pathAndQuery.indexOf("/assets/") === 0 || pathAndQuery.indexOf("/runtime-assets/") === 0) {
          return { ok: true, value: pathAndQuery };
        }
        return { ok: false, value: "", reason: "仅支持 assets/、/runtime-assets/ 或本站同源图片" };
      } catch (_err) {
        return { ok: false, value: "", reason: "图片地址格式不正确" };
      }
    }
    return { ok: false, value: "", reason: "仅支持 assets/、/runtime-assets/ 或本站同源图片" };
  }

  /* ------------------------------------------------------------------------
     Friendly error messages
     ------------------------------------------------------------------------ */

  function friendlyErrorMessage(err) {
    if (!err) return "网络开小差了，请稍后重试。";
    if (err.code === "TIMEOUT") return "请求超时了，请检查网络后重试。";
    if (err.code === "NETWORK_ERROR" || err.code === "NO_FETCH") return "网络连接失败，请确认网络正常后重试。";
    if (typeof err.status === "number" && err.status >= 500) return "服务器开小差了，请稍后重试。";
    var msg = safeString(err.message).trim();
    if (msg && msg.length <= 80 && /[\u4e00-\u9fa5]/.test(msg)) return msg;
    return "加载失败，请稍后重试。";
  }

  function friendlyActionMessage(err, fallback) {
    if (!err) return fallback;
    if (err.code === "SELF_LIKE") return "不能给自己点赞哦";
    if (err.code === "TIMEOUT") return "请求超时，请稍后重试";
    if (err.code === "NETWORK_ERROR" || err.code === "NO_FETCH") return "网络连接失败，请稍后重试";
    var msg = safeString(err.message).trim();
    if (msg && msg.length <= 100 && /[\u4e00-\u9fa5]/.test(msg)) return msg;
    return fallback;
  }

  /* ------------------------------------------------------------------------
     DOM helpers
     ------------------------------------------------------------------------ */

  function $(id) {
    return document.getElementById(id);
  }

  function clearChildren(node) {
    if (!node) return;
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function createEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setText(node, text) {
    if (!node) return;
    node.textContent = text === undefined || text === null ? "" : String(text);
  }

  function on(target, type, handler) {
    if (target && typeof target.addEventListener === "function") {
      target.addEventListener(type, handler);
    }
  }

  /* ------------------------------------------------------------------------
     Fetch with AbortController timeout (8s) & safe JSON parsing
     ------------------------------------------------------------------------ */

  function makeRequestError(message, code, status) {
    var err = new Error(message || "请求失败");
    err.code = code || "REQUEST_FAILED";
    err.status = typeof status === "number" ? status : 0;
    err.__isRequestError = true;
    return err;
  }

  function fetchJson(url, options) {
    return new Promise(function (resolve, reject) {
      var fetchFn = (global && typeof global.fetch === "function")
        ? global.fetch
        : (typeof fetch !== "undefined" ? fetch : null);
      if (typeof fetchFn !== "function") {
        reject(makeRequestError("当前浏览器不支持网络请求", "NO_FETCH"));
        return;
      }

      var AbortCtrl = (global && global.AbortController)
        || (typeof AbortController !== "undefined" ? AbortController : null);
      var controller = null;
      if (AbortCtrl) {
        try {
          controller = new AbortCtrl();
        } catch (_e) {
          controller = null;
        }
      }

      var finished = false;
      var timer = null;

      if (controller) {
        timer = setTimeout(function () {
          if (finished) return;
          finished = true;
          try {
            controller.abort();
          } catch (_abortErr) {
            // Ignore abort errors
          }
          reject(makeRequestError("请求超时，请检查网络后重试", "TIMEOUT"));
        }, REQUEST_TIMEOUT_MS);
      } else {
        timer = setTimeout(function () {
          if (finished) return;
          finished = true;
          reject(makeRequestError("请求超时，请检查网络后重试", "TIMEOUT"));
        }, REQUEST_TIMEOUT_MS);
      }

      var opts = {};
      if (options && typeof options === "object") {
        for (var key in options) {
          if (hasOwn(options, key)) opts[key] = options[key];
        }
      }
      var headers = {};
      if (options && options.headers && typeof options.headers === "object") {
        for (var hk in options.headers) {
          if (hasOwn(options.headers, hk)) headers[hk] = options.headers[hk];
        }
      }
      if (!headers.Accept && !headers.accept) headers.Accept = "application/json";
      if (opts.body !== undefined && opts.body !== null && !headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
      }
      opts.headers = headers;
      if (controller) opts.signal = controller.signal;

      var fetchPromise;
      try {
        fetchPromise = fetchFn(url, opts);
      } catch (_syncErr) {
        if (!finished) {
          finished = true;
          if (timer) clearTimeout(timer);
          reject(makeRequestError("网络请求失败，请稍后重试", "NETWORK_ERROR"));
        }
        return;
      }

      Promise.resolve(fetchPromise).then(function (response) {
        if (!response || typeof response.text !== "function") {
          throw makeRequestError("服务器响应异常", "BAD_RESPONSE");
        }
        return response.text().then(function (rawText) {
          var text = rawText ? String(rawText).replace(/^\uFEFF/, "") : "";
          var data = null;
          if (text) {
            try {
              data = JSON.parse(text);
            } catch (_parseErr) {
              data = null;
            }
          }
          if (!response.ok) {
            var serverMsg = "";
            var serverCode = "HTTP_" + response.status;
            if (data && typeof data === "object") {
              if (typeof data.message === "string") serverMsg = data.message.trim();
              if (data.code !== undefined && data.code !== null) serverCode = String(data.code);
            }
            throw makeRequestError(serverMsg || ("请求失败（" + response.status + "）"), serverCode, response.status);
          }
          if (data === null || typeof data !== "object") {
            throw makeRequestError("服务器返回数据格式异常", "BAD_RESPONSE", response.status);
          }
          return data;
        });
      }).then(function (data) {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        resolve(data);
      }, function (err) {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        if (err && err.__isRequestError) {
          reject(err);
          return;
        }
        if (err && (err.name === "AbortError" || err.code === "ABORT_ERR")) {
          reject(makeRequestError("请求超时，请检查网络后重试", "TIMEOUT"));
          return;
        }
        reject(makeRequestError("网络开小差了，请检查连接后重试", "NETWORK_ERROR"));
      });
    });
  }

  function apiPost(path, body) {
    return fetchJson(path, {
      method: "POST",
      body: JSON.stringify(body)
    });
  }

  /* ------------------------------------------------------------------------
     URL prefill & form defaults
     ------------------------------------------------------------------------ */

  function computeBackHref(params) {
    var mode = paramVal(params, "mode").toLowerCase();
    if (mode === "api") return "play.html?mode=api";
    return "play.html";
  }

  function setBackHrefs(href) {
    var links = [dom.backLink, dom.errorBackLink, dom.footerBackLink];
    for (var i = 0; i < links.length; i += 1) {
      if (links[i] && typeof links[i].setAttribute === "function") {
        links[i].setAttribute("href", href);
      }
    }
  }

  function isCatalogItem(genderKey, slotKey, id) {
    if (!id) return false;
    var group = ITEM_CATALOG[genderKey];
    if (!group) return false;
    var list = group[slotKey];
    if (!list) return false;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) return true;
    }
    return false;
  }

  function looksLikeMaleItems(topId, bottomId) {
    return (
      isCatalogItem("male", "tops", topId) ||
      isCatalogItem("male", "bottoms", bottomId) ||
      isCatalogItem("male", "bottoms", topId) ||
      isCatalogItem("male", "tops", bottomId)
    );
  }

  function readPrefill(params) {
    var prefill = {
      topId: paramVal(params, "topId"),
      bottomId: paramVal(params, "bottomId"),
      gender: normalizeGender(paramVal(params, "gender")),
      styleTitle: paramVal(params, "styleTitle").slice(0, MAX_STYLE_TITLE_LENGTH),
      comment: paramVal(params, "comment").slice(0, MAX_COMMENT_LENGTH),
      preview: paramVal(params, "preview"),
      orig: paramVal(params, "orig"),
      promo: paramVal(params, "promo"),
      grade: normalizeGrade(paramVal(params, "grade")),
      guessTitle: paramVal(params, "guessTitle").slice(0, MAX_GUESS_TITLE_LENGTH),
      guessTitleRarity: normalizeTitleRarity(paramVal(params, "guessTitleRarity")),
      hiddenSetId: paramVal(params, "hiddenSetId") || null
    };
    if (!prefill.gender) {
      prefill.gender = looksLikeMaleItems(prefill.topId, prefill.bottomId) ? "male" : "female";
    }
    prefill.autoOpen = !!(prefill.topId && prefill.bottomId);
    prefill.hasContent = !!(
      prefill.autoOpen ||
      prefill.topId ||
      prefill.bottomId ||
      prefill.gender === "male" ||
      prefill.styleTitle ||
      prefill.comment ||
      prefill.preview ||
      prefill.orig ||
      prefill.promo ||
      prefill.grade ||
      prefill.guessTitle ||
      prefill.hiddenSetId
    );
    return prefill;
  }

  function fillItemSelect(select, items, selectedId, placeholderText) {
    if (!select) return;
    clearChildren(select);
    var placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = placeholderText;
    select.appendChild(placeholder);

    var found = false;
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      var opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.id + " · " + item.name;
      if (selectedId && item.id === selectedId) {
        opt.selected = true;
        found = true;
      }
      select.appendChild(opt);
    }
    if (selectedId && !found) {
      var custom = document.createElement("option");
      custom.value = selectedId;
      custom.textContent = selectedId + "（当前搭配）";
      custom.selected = true;
      select.appendChild(custom);
    }
    select.value = selectedId || "";
  }

  function populateItemSelects(gender, topId, bottomId, allowCustom) {
    var genderKey = normalizeGender(gender) || "female";
    var group = ITEM_CATALOG[genderKey] || ITEM_CATALOG.female;
    var topValue = "";
    var bottomValue = "";
    if (topId && (allowCustom || isCatalogItem(genderKey, "tops", topId))) topValue = topId;
    if (bottomId && (allowCustom || isCatalogItem(genderKey, "bottoms", bottomId))) bottomValue = bottomId;
    fillItemSelect(dom.pfTop, group.tops, topValue, "请选择上装");
    fillItemSelect(dom.pfBottom, group.bottoms, bottomValue, "请选择下装");
  }

  function applyPrefillToForm(prefill) {
    if (dom.pfNickname) dom.pfNickname.value = state.nickname;
    var genderKey = prefill.gender || "female";
    if (dom.pfGender) dom.pfGender.value = genderKey;
    populateItemSelects(genderKey, prefill.topId, prefill.bottomId, true);
    if (dom.pfStyleTitle) dom.pfStyleTitle.value = prefill.styleTitle || "";
    if (dom.pfComment) dom.pfComment.value = prefill.comment || "";
    if (dom.pfPreview) dom.pfPreview.value = prefill.preview || "";
    var orig = toFiniteNumber(prefill.orig);
    var promo = toFiniteNumber(prefill.promo);
    if (dom.pfOrig) dom.pfOrig.value = (orig !== null && orig > 0) ? formatInputNumber(orig) : "";
    if (dom.pfPromo) dom.pfPromo.value = (promo !== null && promo > 0) ? formatInputNumber(promo) : "";
    state.formGrade = prefill.grade || null;
    state.formGuessTitle = prefill.guessTitle || "";
    state.formGuessTitleRarity = prefill.guessTitleRarity || "";
    state.formHiddenSetId = prefill.hiddenSetId || null;
    renderFormBadges();
    updateFormPreview();
    updateSavingPreview();
  }

  function initFormDefaults() {
    if (dom.pfNickname) dom.pfNickname.value = state.nickname;
    if (dom.pfGender) dom.pfGender.value = "female";
    populateItemSelects("female", "", "", false);
    if (dom.pfStyleTitle) dom.pfStyleTitle.value = "";
    if (dom.pfComment) dom.pfComment.value = "";
    if (dom.pfPreview) dom.pfPreview.value = "";
    if (dom.pfOrig) dom.pfOrig.value = "";
    if (dom.pfPromo) dom.pfPromo.value = "";
    state.formGrade = null;
    state.formGuessTitle = "";
    state.formGuessTitleRarity = "";
    state.formHiddenSetId = null;
    renderFormBadges();
    updateFormPreview();
    updateSavingPreview();
  }

  function renderFormBadges() {
    if (!dom.pfPrefillBadges) return;
    var hasGrade = !!state.formGrade;
    var hasHidden = !!state.formHiddenSetId;
    var titleMeta = resolveGuessTitleMeta(state.formGuessTitle, state.formGuessTitleRarity);
    if (dom.pfGradeBadge) {
      if (hasGrade) {
        dom.pfGradeBadge.hidden = false;
        dom.pfGradeBadge.className = "grade-badge grade-" + state.formGrade.toLowerCase();
        dom.pfGradeBadge.textContent = GRADE_LABELS[state.formGrade] || ("猜价 " + state.formGrade + " 级");
      } else {
        dom.pfGradeBadge.hidden = true;
        dom.pfGradeBadge.textContent = "";
      }
    }
    if (dom.pfTitleBadge) {
      if (titleMeta) {
        dom.pfTitleBadge.hidden = false;
        dom.pfTitleBadge.className = "grade-badge " + titleMeta.rarityClass;
        dom.pfTitleBadge.textContent = titleMeta.shortLabel;
        dom.pfTitleBadge.title = titleMeta.rarityLabel + " · " + titleMeta.title;
      } else {
        dom.pfTitleBadge.hidden = true;
        dom.pfTitleBadge.textContent = "";
        dom.pfTitleBadge.removeAttribute("title");
      }
    }
    if (dom.pfHiddenBadge) dom.pfHiddenBadge.hidden = !hasHidden;
    dom.pfPrefillBadges.hidden = !(hasGrade || hasHidden || titleMeta);
  }

  function updateFormPreview() {
    if (!dom.pfPreview) return;
    var raw = String(dom.pfPreview.value || "").trim();
    var result = sanitizeImageUrl(raw);
    var img = dom.pfPreviewImg;
    var frame = dom.pfPreviewFrame;
    var statusEl = dom.pfPreviewStatus;

    if (!raw) {
      if (img) {
        img.hidden = true;
        img.removeAttribute("src");
        if (img.classList) img.classList.remove("is-loaded");
      }
      if (frame && frame.classList) frame.classList.remove("is-invalid");
      if (statusEl) {
        statusEl.textContent = PREVIEW_HINT;
        if (statusEl.classList) statusEl.classList.remove("is-error");
      }
      return;
    }

    if (!result.ok) {
      if (img) {
        img.hidden = true;
        img.removeAttribute("src");
        if (img.classList) img.classList.remove("is-loaded");
      }
      if (frame && frame.classList) frame.classList.add("is-invalid");
      if (statusEl) {
        statusEl.textContent = result.reason || "预览图地址无效";
        if (statusEl.classList) statusEl.classList.add("is-error");
      }
      return;
    }

    if (frame && frame.classList) frame.classList.remove("is-invalid");
    if (statusEl) {
      statusEl.textContent = "预览图地址可用，将展示在卡片上";
      if (statusEl.classList) statusEl.classList.remove("is-error");
    }
    if (img) {
      var currentSrc = img.getAttribute("src") || "";
      if (currentSrc !== result.value) {
        img.hidden = true;
        if (img.classList) img.classList.remove("is-loaded");
        img.src = result.value;
      } else if (img.classList && img.classList.contains("is-loaded")) {
        img.hidden = false;
      }
    }
  }

  function schedulePreviewUpdate() {
    if (state.previewTimer) clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(function () {
      state.previewTimer = null;
      updateFormPreview();
    }, 350);
  }

  function updateSavingPreview() {
    if (!dom.pfSavingPreview) return;
    var orig = dom.pfOrig ? toFiniteNumber(dom.pfOrig.value) : null;
    var promo = dom.pfPromo ? toFiniteNumber(dom.pfPromo.value) : null;
    if (orig === null || promo === null || orig <= 0 || promo <= 0) {
      dom.pfSavingPreview.hidden = true;
      dom.pfSavingPreview.textContent = "";
      if (dom.pfSavingPreview.classList) dom.pfSavingPreview.classList.remove("is-error");
      return;
    }
    if (orig < promo) {
      dom.pfSavingPreview.hidden = false;
      dom.pfSavingPreview.textContent = "原价合计需大于或等于折后合计";
      if (dom.pfSavingPreview.classList) dom.pfSavingPreview.classList.add("is-error");
      return;
    }
    var saved = Math.max(0, orig - promo);
    var percent = orig > 0 ? Math.round((saved / orig) * 100) : 0;
    dom.pfSavingPreview.hidden = false;
    dom.pfSavingPreview.textContent = "直省 " + formatUsd(saved) + "（约 " + percent + "%）";
    if (dom.pfSavingPreview.classList) dom.pfSavingPreview.classList.remove("is-error");
  }

  /* ------------------------------------------------------------------------
     Modal
     ------------------------------------------------------------------------ */

  function openPublishModal(autoOpened) {
    if (!dom.publishModal) return;
    if (!dom.publishModal.hidden) {
      if (!autoOpened && dom.pfNickname && typeof dom.pfNickname.focus === "function") {
        try {
          dom.pfNickname.focus();
        } catch (_err) {
          // Ignore focus errors
        }
      }
      return;
    }
    state.lastFocused = document.activeElement || null;
    dom.publishModal.hidden = false;
    if (document.body && document.body.classList) document.body.classList.add("modal-open");
    clearFormError();
    var target = autoOpened ? (dom.publishDialog || dom.publishModal) : dom.pfNickname;
    if (target && typeof target.focus === "function") {
      try {
        target.focus();
      } catch (_focusErr) {
        // Ignore focus errors
      }
    }
  }

  function closePublishModal(force) {
    if (!dom.publishModal || dom.publishModal.hidden) return;
    if (state.submitting && !force) return;
    dom.publishModal.hidden = true;
    if (document.body && document.body.classList) document.body.classList.remove("modal-open");
    var last = state.lastFocused;
    state.lastFocused = null;
    if (last && typeof last.focus === "function") {
      try {
        last.focus();
      } catch (_err) {
        // Ignore focus errors
      }
    }
  }

  function handleGlobalKeydown(event) {
    if (!dom.publishModal || dom.publishModal.hidden) return;
    var key = event && event.key;
    if (key === "Escape" || key === "Esc") {
      if (typeof event.preventDefault === "function") event.preventDefault();
      closePublishModal(false);
      return;
    }
    if (key === "Tab") trapFocus(event);
  }

  function trapFocus(event) {
    var dialog = dom.publishDialog || dom.publishModal;
    if (!dialog) return;
    var nodes = dialog.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])');
    if (!nodes || !nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    var active = document.activeElement;
    var containsActive = false;
    try {
      containsActive = dialog.contains(active);
    } catch (_err) {
      containsActive = false;
    }
    if (event.shiftKey) {
      if (active === first || active === dialog || !containsActive) {
        if (typeof event.preventDefault === "function") event.preventDefault();
        try {
          last.focus();
        } catch (_err2) {
          // Ignore focus errors
        }
      }
    } else if (active === last) {
      if (typeof event.preventDefault === "function") event.preventDefault();
      try {
        first.focus();
      } catch (_err3) {
        // Ignore focus errors
      }
    }
  }

  /* ------------------------------------------------------------------------
     Loading / empty / error states
     ------------------------------------------------------------------------ */

  function renderSkeletons() {
    if (!dom.skeletonGrid) return;
    clearChildren(dom.skeletonGrid);
    for (var i = 0; i < 4; i += 1) {
      var card = createEl("div", "skeleton-card");
      card.appendChild(createEl("div", "skeleton-block skeleton-preview"));
      var body = createEl("div", "skeleton-body");
      body.appendChild(createEl("div", "skeleton-line skeleton-line--short"));
      body.appendChild(createEl("div", "skeleton-line skeleton-line--title"));
      body.appendChild(createEl("div", "skeleton-line"));
      body.appendChild(createEl("div", "skeleton-line skeleton-line--medium"));
      card.appendChild(body);
      dom.skeletonGrid.appendChild(card);
    }
  }

  function showLoading() {
    if (dom.postList) {
      dom.postList.hidden = true;
      dom.postList.setAttribute("aria-busy", "true");
    }
    if (dom.emptyState) dom.emptyState.hidden = true;
    if (dom.errorState) dom.errorState.hidden = true;
    if (dom.loadingState) dom.loadingState.hidden = false;
    if (dom.skeletonGrid && !dom.skeletonGrid.firstChild) renderSkeletons();
  }

  function showErrorState(err) {
    if (dom.loadingState) dom.loadingState.hidden = true;
    if (dom.emptyState) dom.emptyState.hidden = true;
    if (dom.postList) {
      dom.postList.hidden = true;
      dom.postList.setAttribute("aria-busy", "false");
    }
    if (dom.errorState) dom.errorState.hidden = false;
    setText(dom.errorMsg, friendlyErrorMessage(err));
  }

  function showEmptyState() {
    if (dom.loadingState) dom.loadingState.hidden = true;
    if (dom.errorState) dom.errorState.hidden = true;
    if (dom.postList) {
      dom.postList.hidden = true;
      dom.postList.setAttribute("aria-busy", "false");
    }
    if (dom.emptyState) dom.emptyState.hidden = false;
  }

  /* ------------------------------------------------------------------------
     Rendering: posts
     ------------------------------------------------------------------------ */

  function findPostById(postId) {
    for (var i = 0; i < state.posts.length; i += 1) {
      var post = state.posts[i];
      if (!post) continue;
      var id = (post.postId === null || post.postId === undefined) ? "" : String(post.postId);
      if (id === String(postId)) return post;
    }
    return null;
  }

  function buildPostCard(post, index) {
    var rawRank = toFiniteNumber(post.rank);
    var rank = (rawRank !== null && rawRank >= 1) ? Math.floor(rawRank) : (index + 1);
    var tier = getRankTier(rank);
    var rawPostId = post.postId;
    var postId = (rawPostId === null || rawPostId === undefined) ? "" : String(rawPostId);
    var authorId = (post.userId === null || post.userId === undefined) ? "" : String(post.userId);
    var isMine = !!state.userId && authorId === state.userId;
    var hiddenId = (post.hiddenSetId === null || post.hiddenSetId === undefined)
      ? ""
      : String(post.hiddenSetId).trim();
    var isHidden = !!post.isHiddenSet || !!hiddenId;
    var nickname = safeString(post.nickname).trim() || "匿名穿搭玩家";
    var styleTitle = safeString(post.styleTitle).trim() || "未命名穿搭";
    var comment = safeString(post.comment).trim();
    var rankTitle = safeString(post.rankTitle).trim() || getRankTitleFor(rank);
    var likesRaw = toFiniteNumber(post.likes);
    var likes = likesRaw !== null ? Math.max(0, Math.floor(likesRaw)) : 0;
    var likedByMe = !!post.likedByMe;
    var genderKey = normalizeGender(post.gender);
    var grade = normalizeGrade(post.guessGrade);
    var orig = toFiniteNumber(post.origTotalUsd);
    var promo = toFiniteNumber(post.promoTotalUsd);
    var saved = toFiniteNumber(post.savedUsd);
    if (saved === null && orig !== null && promo !== null) saved = Math.max(0, orig - promo);
    if (saved !== null) saved = Math.max(0, saved);
    var isLiking = !!state.likingIds[likingKey(postId)];

    var card = createEl("article", "post-card tier-" + tier + (state.recentlyPromotedPostId && state.recentlyPromotedPostId === postId ? " is-rank-up" : ""));
    if (postId) card.setAttribute("data-post-id", postId);
    card.setAttribute("aria-label", "第 " + rank + " 名穿搭：" + styleTitle);

    // Preview image with placeholder fallback
    var preview = createEl("div", "post-preview");
    var placeholder = createEl("div", "preview-placeholder");
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.appendChild(createEl("span", "preview-hanger", "👗"));
    placeholder.appendChild(createEl("span", "preview-placeholder-text", "暂无预览图"));
    preview.appendChild(placeholder);

    var imageResult = sanitizeImageUrl(post.previewImageUrl);
    if (imageResult.ok && imageResult.value) {
      var img = document.createElement("img");
      img.className = "post-preview-img";
      img.alt = styleTitle + " 穿搭预览图";
      img.decoding = "async";
      img.addEventListener("load", function () {
        if (img.classList) img.classList.add("is-loaded");
      });
      img.addEventListener("error", function () {
        img.hidden = true;
        if (preview.classList) preview.classList.add("is-fallback");
      });
      img.src = imageResult.value;
      preview.appendChild(img);
    }

    // Top overlay chips
    var overlay = createEl("div", "preview-overlay");
    var chipGroup = createEl("div", "preview-chip-group");
    var rankChip;
    if (tier === "gold") rankChip = createEl("span", "rank-chip rank-chip--gold", "👑 NO." + rank);
    else if (tier === "elite") rankChip = createEl("span", "rank-chip rank-chip--elite", "TOP " + rank);
    else rankChip = createEl("span", "rank-chip rank-chip--normal", "第 " + rank + " 名");
    chipGroup.appendChild(rankChip);
    if (isMine) chipGroup.appendChild(createEl("span", "mine-chip", "我的"));
    overlay.appendChild(chipGroup);
    if (isHidden) overlay.appendChild(createEl("span", "hidden-chip", "✨ 隐藏限定"));
    preview.appendChild(overlay);
    card.appendChild(preview);

    // Body
    var body = createEl("div", "post-body");

    var authorRow = createEl("div", "post-author-row");
    var avatar = createEl("span", "author-avatar", nickname.charAt(0) || "穿");
    avatar.setAttribute("aria-hidden", "true");
    authorRow.appendChild(avatar);
    var authorMeta = createEl("div", "author-meta");
    authorMeta.appendChild(createEl("span", "author-nickname", nickname));
    var subText = "";
    if (genderKey === "female") subText = "女模";
    else if (genderKey === "male") subText = "男模";
    if (subText) authorMeta.appendChild(createEl("span", "author-sub", subText));
    authorRow.appendChild(authorMeta);
    // 作者栏右侧：优先渲染稀有度精简称号胶囊，无称号时回退「猜价 X 级」；不增加卡片高度
    var titleMeta = resolveGuessTitleMeta(post.guessTitle, post.guessTitleRarity);
    if (titleMeta) {
      var titleBadge = createEl("span", "grade-badge " + titleMeta.rarityClass, titleMeta.shortLabel);
      titleBadge.title = titleMeta.rarityLabel + " · " + titleMeta.title;
      authorRow.appendChild(titleBadge);
    } else if (grade) {
      authorRow.appendChild(createEl("span", "grade-badge grade-" + grade.toLowerCase(), GRADE_LABELS[grade]));
    }
    body.appendChild(authorRow);

    var titleRow = createEl("div", "post-title-row");
    var styleTitleEl = createEl("h3", "post-style-title", styleTitle);
    styleTitleEl.title = styleTitle;
    titleRow.appendChild(styleTitleEl);
    body.appendChild(titleRow);

    var commentBox = createEl("div", "post-comment-box");
    commentBox.setAttribute("tabindex", "0");
    commentBox.setAttribute("aria-label", styleTitle + " 穿搭介绍");
    var commentEl = createEl("p", comment ? "post-comment" : "post-comment is-empty", comment || "暂无穿搭心得");
    commentBox.appendChild(commentEl);
    body.appendChild(commentBox);

    var priceRow = createEl("div", "post-price-row");
    var pricePair = createEl("div", "price-pair");
    pricePair.appendChild(createEl("span", "price-orig", "原价 " + formatUsd(orig)));
    var arrow = createEl("span", "price-arrow", "→");
    arrow.setAttribute("aria-hidden", "true");
    pricePair.appendChild(arrow);
    pricePair.appendChild(createEl("span", "price-promo", "折后 " + formatUsd(promo)));
    priceRow.appendChild(pricePair);
    priceRow.appendChild(createEl("span", "price-saved", "直省 " + formatUsd(saved)));
    body.appendChild(priceRow);

    // Fixed-height rank honor slot (keeps all cards strictly equal height)
    var honorSlot = createEl("div", "post-honor-slot");
    if (tier === "gold") {
      var goldHonor = createEl("div", "card-honor card-honor--gold");
      goldHonor.appendChild(createEl("span", "honor-title", "👑 " + rankTitle));
      goldHonor.appendChild(createEl("span", "vip-coupon-chip", "高定玩家专属满减 VIP 券（模拟权益）"));
      honorSlot.appendChild(goldHonor);
    } else if (tier === "elite") {
      var eliteHonor = createEl("div", "card-honor card-honor--elite");
      eliteHonor.appendChild(createEl("span", "honor-title", "✦ " + rankTitle));
      var gapText;
      if (likes < 3) gapText = "再获 " + (3 - likes) + " 赞冲击前三金框";
      else gapText = "距前三还差 " + Math.max(1, rank - 3) + " 个名次";
      eliteHonor.appendChild(createEl("span", "honor-hint", gapText));
      honorSlot.appendChild(eliteHonor);
    } else {
      var normalHonor = createEl("div", "card-honor card-honor--normal");
      normalHonor.appendChild(createEl("span", "honor-title honor-title--muted", "✦ " + rankTitle));
      honorSlot.appendChild(normalHonor);
    }

    if (likes >= 3) {
      honorSlot.appendChild(createEl("span", "bonus-chip", "🎁 人气破圈礼盒已解锁 +1 次"));
    }
    body.appendChild(honorSlot);

    // Footer / like
    var footer = createEl("div", "post-footer");
    var likeBtn = document.createElement("button");
    likeBtn.type = "button";
    var likeClasses = "like-btn";
    if (likedByMe && !isMine) likeClasses += " is-liked";
    if (isMine) likeClasses += " is-own";
    if (isLiking) likeClasses += " is-liking";
    likeBtn.className = likeClasses;
    likeBtn.setAttribute("data-like-post-id", postId);
    if (isMine) {
      likeBtn.setAttribute("aria-label", "不能给自己点赞哦");
      likeBtn.setAttribute("aria-disabled", "true");
      likeBtn.setAttribute("aria-pressed", "false");
      likeBtn.title = "不能给自己点赞哦";
    } else {
      likeBtn.setAttribute("aria-pressed", likedByMe ? "true" : "false");
      likeBtn.setAttribute("aria-label", (likedByMe ? "取消点赞" : "点赞") + "，当前 " + likes + " 个赞");
      if (isLiking) likeBtn.disabled = true;
    }
    var heart = createEl("span", "like-heart", "♥");
    heart.setAttribute("aria-hidden", "true");
    var countEl = createEl("span", "like-count", String(likes));
    countEl.setAttribute("aria-live", "polite");
    likeBtn.appendChild(heart);
    likeBtn.appendChild(countEl);
    var particles = createEl("span", "like-particles");
    particles.setAttribute("aria-hidden", "true");
    for (var pi = 1; pi <= 6; pi += 1) {
      particles.appendChild(createEl("span", "like-particle like-particle--" + pi));
    }
    likeBtn.appendChild(particles);
    likeBtn.addEventListener("click", function (event) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      handleLikeClick(postId, likeBtn, isMine);
    });
    footer.appendChild(likeBtn);
    if (isMine) footer.appendChild(createEl("span", "self-like-hint", "不能给自己点赞哦"));
    body.appendChild(footer);

    card.appendChild(body);
    return card;
  }

  function renderPosts() {
    if (!dom.postList) return;
    clearChildren(dom.postList);
    if (!state.posts.length) {
      showEmptyState();
      return;
    }
    var frag = document.createDocumentFragment();
    for (var i = 0; i < state.posts.length; i += 1) {
      var post = state.posts[i];
      if (!post || typeof post !== "object") continue;
      frag.appendChild(buildPostCard(post, i));
    }
    if (!frag.firstChild) {
      showEmptyState();
      return;
    }
    if (dom.loadingState) dom.loadingState.hidden = true;
    if (dom.errorState) dom.errorState.hidden = true;
    if (dom.emptyState) dom.emptyState.hidden = true;
    dom.postList.hidden = false;
    dom.postList.setAttribute("aria-busy", "false");
    dom.postList.appendChild(frag);
  }

  /* ------------------------------------------------------------------------
     Rendering: my rank card, chances, banner, toast
     ------------------------------------------------------------------------ */

  function renderMyRankCard() {
    if (!dom.myRankCard) return;
    var cardData = state.myCard;
    if (!cardData || typeof cardData !== "object") {
      dom.myRankCard.hidden = true;
      clearChildren(dom.myRankCard);
      return;
    }
    clearChildren(dom.myRankCard);

    var rankRaw = toFiniteNumber(cardData.rank);
    var rank = (rankRaw !== null && rankRaw >= 1) ? Math.floor(rankRaw) : null;
    var title = safeString(cardData.title).trim() || (rank !== null ? getRankTitleFor(rank) : "广场玩家");
    var beatText = formatPercentValue(cardData.beatPercent);
    var nextGap = toFiniteNumber(cardData.nextGapLikes);
    var totalPosts = toFiniteNumber(cardData.totalPosts);

    dom.myRankCard.hidden = false;
    dom.myRankCard.className = "my-rank-card" + (rank !== null && rank <= 3 ? " is-gold" : "");

    var head = createEl("div", "my-rank-head");
    head.appendChild(createEl("span", "my-rank-kicker", "我的广场名片"));
    head.appendChild(createEl("span", "my-rank-title", title));
    dom.myRankCard.appendChild(head);

    var main = createEl("div", "my-rank-main");
    var rankBox = createEl("div", "my-rank-rank");
    rankBox.appendChild(createEl("span", "my-rank-rank-label", "当前排名"));
    rankBox.appendChild(createEl("strong", "my-rank-rank-value", rank !== null ? ("第 " + rank + " 名") : "暂未上榜"));
    main.appendChild(rankBox);
    var beatEl = createEl("p", "my-rank-beat");
    if (beatText !== null) beatEl.textContent = "已超越全站 " + beatText + "% 的穿搭玩家";
    else beatEl.textContent = "继续投稿，刷新你的广场排名";
    main.appendChild(beatEl);
    dom.myRankCard.appendChild(main);

    var meta = createEl("div", "my-rank-meta");
    if (rank !== null && rank <= 3) {
      meta.appendChild(createEl("span", "my-rank-hint my-rank-hint--gold", "👑 已锁定流光金框与 VIP 券（模拟权益）"));
    } else if (nextGap !== null && nextGap > 0) {
      meta.appendChild(createEl("span", "my-rank-hint", "再获 " + Math.max(0, Math.floor(nextGap)) + " 个赞即可继续冲榜"));
    }
    if (totalPosts !== null) {
      meta.appendChild(createEl("span", "my-rank-total", "全站共 " + Math.max(0, Math.floor(totalPosts)) + " 套投稿"));
    }
    if (meta.childNodes.length) dom.myRankCard.appendChild(meta);

    var cta = document.createElement("button");
    cta.type = "button";
    cta.className = "btn-secondary my-rank-cta";
    cta.textContent = "继续投稿冲榜";
    cta.setAttribute("aria-haspopup", "dialog");
    cta.setAttribute("aria-controls", "publish-modal");
    cta.addEventListener("click", function () {
      openPublishModal(false);
    });
    dom.myRankCard.appendChild(cta);
  }

  function renderChances() {
    if (!dom.chancesPill) return;
    var remaining = null;
    if (state.chances && typeof state.chances === "object") {
      remaining = toFiniteNumber(state.chances.remainingChances);
    }
    if (remaining === null) {
      dom.chancesPill.textContent = "剩余拆盒机会 --";
      dom.chancesPill.removeAttribute("title");
      return;
    }
    var count = Math.max(0, Math.floor(remaining));
    dom.chancesPill.textContent = "剩余拆盒机会 " + count + " 次";
    var titleText = "当前剩余拆盒机会 " + count + " 次";
    var bonus = toFiniteNumber(state.chances.bonusDraws);
    var limit = toFiniteNumber(state.chances.effectiveLimit);
    if (bonus !== null) titleText += "，含加赠 " + Math.max(0, Math.floor(bonus)) + " 次";
    if (limit !== null) titleText += "，上限 " + Math.max(0, Math.floor(limit)) + " 次";
    dom.chancesPill.setAttribute("title", titleText);
  }

  function renderBadgeChips(container, badges) {
    if (!container) return;
    clearChildren(container);
    if (!badges || !badges.length) return;
    for (var i = 0; i < badges.length; i += 1) {
      var text = safeString(badges[i]).trim();
      if (!text) continue;
      var chip = createEl("span", "badge-chip");
      // esc() escapes server-provided badge strings before HTML insertion
      chip.innerHTML = '<span aria-hidden="true">🎖</span><span>' + esc(text) + '</span>';
      container.appendChild(chip);
    }
  }

  function showToast(message, duration) {
    if (!dom.toastRegion) return;
    var text = safeString(message).trim();
    if (!text) return;
    var toast = createEl("div", "toast", text);
    dom.toastRegion.appendChild(toast);
    while (dom.toastRegion.children && dom.toastRegion.children.length > 3) {
      dom.toastRegion.removeChild(dom.toastRegion.firstChild);
    }
    var ms = typeof duration === "number" ? duration : 3200;
    setTimeout(function () {
      if (toast.classList) toast.classList.add("is-leaving");
      setTimeout(function () {
        if (toast.parentNode === dom.toastRegion) dom.toastRegion.removeChild(toast);
      }, 220);
    }, ms);
  }

  function hidePublishBanner() {
    if (dom.publishBanner) dom.publishBanner.hidden = true;
  }

  function showPublishSuccessBanner(data, post) {
    if (!dom.publishBanner || !dom.publishBannerContent) return;
    var payload = (data && typeof data === "object") ? data : {};
    clearChildren(dom.publishBannerContent);

    var rankRaw = toFiniteNumber(payload.rank);
    if (rankRaw === null && post) rankRaw = toFiniteNumber(post.rank);
    var rank = (rankRaw !== null && rankRaw >= 1) ? Math.floor(rankRaw) : null;
    var beatText = formatPercentValue(payload.beatPercent);

    var mainText;
    if (rank !== null && beatText !== null) {
      mainText = "🎉 你的搭配当前排名第 " + rank + " 名，已超越全站 " + beatText + "% 的穿搭玩家！";
    } else if (rank !== null) {
      mainText = "🎉 你的搭配已发布成功，当前排名第 " + rank + " 名！";
    } else {
      mainText = "🎉 发布成功！你的搭配已登上穿搭广场！";
    }
    dom.publishBannerContent.appendChild(createEl("p", "publish-banner-main", mainText));

    var likesRaw = post ? toFiniteNumber(post.likes) : null;
    var likes = likesRaw !== null ? Math.max(0, Math.floor(likesRaw)) : 0;
    var motivation = "";
    if (rank !== null) {
      if (rank <= 3) {
        motivation = "👑 已解锁「全站高定穿搭官」流光金框特权与高定玩家专属满减 VIP 券（模拟权益）！";
      } else {
        var rankGap = Math.max(1, rank - 3);
        if (likes < 3) {
          motivation = "距离前三高定金框还差 " + rankGap + " 个名次，再获 " + (3 - likes) + " 个赞即可解锁人气破圈礼盒并冲击金框！";
        } else {
          motivation = "距离前三高定金框仅差 " + rankGap + " 个名次，快喊好友来点赞冲榜吧！";
        }
      }
    }
    if (motivation) {
      dom.publishBannerContent.appendChild(createEl("p", "publish-banner-sub", motivation));
    }

    var badges = payload.badges;
    if (Array.isArray(badges) && badges.length) {
      var badgeWrap = createEl("div", "publish-banner-badges");
      renderBadgeChips(badgeWrap, badges);
      if (badgeWrap.childNodes.length) dom.publishBannerContent.appendChild(badgeWrap);
    }

    dom.publishBanner.hidden = false;
    try {
      if (typeof dom.publishBanner.scrollIntoView === "function") {
        dom.publishBanner.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    } catch (_err) {
      // Ignore scrollIntoView option support errors
    }
  }

  /* ------------------------------------------------------------------------
     Data loading
     ------------------------------------------------------------------------ */

  function postSavedAmount(post) {
    var saved = toFiniteNumber(post && post.savedUsd);
    if (saved !== null) return Math.max(0, saved);
    var orig = toFiniteNumber(post && post.origTotalUsd);
    var promo = toFiniteNumber(post && post.promoTotalUsd);
    if (orig !== null && promo !== null) return Math.max(0, orig - promo);
    return 0;
  }

  function postSavingsScore(post) {
    var grade = normalizeGrade(post && post.guessGrade);
    var bonus = grade === "S" ? 5 : (grade === "A" ? 2 : 0);
    return postSavedAmount(post) + bonus;
  }

  function postCreatedMs(post) {
    var raw = post && post.createdAt ? String(post.createdAt) : "";
    var ms = raw ? Date.parse(raw) : NaN;
    return isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
  }

  function sortPostsInPlace() {
    if (!Array.isArray(state.posts) || state.posts.length === 0) return;
    var isHot = state.sort === "hot";
    state.posts.sort(function (a, b) {
      var likesA = Math.max(0, Math.floor(toFiniteNumber(a && a.likes) || 0));
      var likesB = Math.max(0, Math.floor(toFiniteNumber(b && b.likes) || 0));
      if (isHot) {
        if (likesB !== likesA) return likesB - likesA;
        var savDiff = postSavedAmount(b) - postSavedAmount(a);
        if (Math.abs(savDiff) > 0.0001) return savDiff > 0 ? 1 : -1;
      } else {
        var scoreDiff = postSavingsScore(b) - postSavingsScore(a);
        if (Math.abs(scoreDiff) > 0.0001) return scoreDiff > 0 ? 1 : -1;
        if (likesB !== likesA) return likesB - likesA;
      }
      var timeA = postCreatedMs(a);
      var timeB = postCreatedMs(b);
      if (timeA !== timeB) return timeA - timeB;
      return String((a && a.postId) || "").localeCompare(String((b && b.postId) || ""));
    });
    for (var i = 0; i < state.posts.length; i += 1) {
      var p = state.posts[i];
      if (!p || typeof p !== "object") continue;
      p.rank = i + 1;
      p.rankTitle = getRankTitleFor(p.rank);
    }
  }

  function loadPosts(opts) {
    var silent = Boolean(opts && opts.silent);
    var seq = ++state.loadSeq;
    if (!silent) {
      state.loading = true;
      showLoading();
    }
    var url = "/api/plaza/posts?sort=" + encodeURIComponent(state.sort)
      + "&gender=" + encodeURIComponent(state.gender)
      + "&userId=" + encodeURIComponent(state.userId);
    fetchJson(url, { method: "GET" }).then(function (data) {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      var rawPosts = (data && Array.isArray(data.posts)) ? data.posts : [];
      var posts = [];
      for (var i = 0; i < rawPosts.length; i += 1) {
        if (rawPosts[i] && typeof rawPosts[i] === "object") posts.push(rawPosts[i]);
      }
      state.posts = posts;
      renderPosts();
    }).catch(function (err) {
      if (seq !== state.loadSeq) return;
      state.loading = false;
      if (silent) return;
      state.posts = [];
      showErrorState(err);
    });
  }

  function loadLeaderboard() {
    var seq = ++state.leaderboardSeq;
    var url = "/api/plaza/leaderboard?userId=" + encodeURIComponent(state.userId);
    fetchJson(url, { method: "GET" }).then(function (data) {
      if (seq !== state.leaderboardSeq) return;
      state.myCard = (data && data.myCard && typeof data.myCard === "object") ? data.myCard : null;
      renderMyRankCard();
    }).catch(function () {
      if (seq !== state.leaderboardSeq) return;
      // Quiet failure: leaderboard is supplementary, keep the plaza usable
    });
  }

  function loadChances() {
    var seq = ++state.chancesSeq;
    var url = "/api/rewards/chances?userId=" + encodeURIComponent(state.userId);
    fetchJson(url, { method: "GET" }).then(function (data) {
      if (seq !== state.chancesSeq) return;
      state.chances = (data && typeof data === "object") ? data : null;
      renderChances();
    }).catch(function () {
      if (seq !== state.chancesSeq) return;
      renderChances();
    });
  }

  function loadAll() {
    loadPosts();
    loadLeaderboard();
    loadChances();
  }

  /* ------------------------------------------------------------------------
     Like interaction
     ------------------------------------------------------------------------ */

  function updateLikeButtonDom(button, postId, likes, liked, isOwn, animate) {
    if (!button) return;
    var isLiked = !!liked && !isOwn;
    if (button.classList) {
      if (isLiked) button.classList.add("is-liked");
      else button.classList.remove("is-liked");
    }
    if (!isOwn) button.disabled = true;
    button.setAttribute("aria-pressed", isLiked ? "true" : "false");
    if (!isOwn) {
      button.setAttribute("aria-label", (isLiked ? "取消点赞" : "点赞") + "，当前 " + likes + " 个赞");
    }
    var countEl = button.querySelector(".like-count");
    if (countEl) countEl.textContent = String(likes);

    if (animate && isLiked) {
      var heart = button.querySelector(".like-heart");
      if (heart && heart.classList) {
        heart.classList.remove("is-popping");
        // Trigger reflow so the animation can replay
        void heart.offsetWidth;
        heart.classList.add("is-popping");
      }
      if (button.classList) {
        button.classList.remove("is-rippling");
        void button.offsetWidth;
        button.classList.add("is-rippling");
      }
    }
  }

  function handleLikeClick(postId, button, isOwnPost) {
    if (isOwnPost) {
      showToast("不能给自己点赞哦");
      return;
    }
    if (!postId) return;
    var key = likingKey(postId);
    if (state.likingIds[key]) return;
    var post = findPostById(postId);
    if (!post) return;

    var prevLiked = !!post.likedByMe;
    var prevLikesRaw = toFiniteNumber(post.likes);
    var prevLikes = prevLikesRaw !== null ? Math.max(0, Math.floor(prevLikesRaw)) : 0;
    var prevRank = Math.max(1, Math.floor(toFiniteNumber(post.rank) || 1));
    var nextLiked = !prevLiked;
    var nextLikes = Math.max(0, prevLikes + (nextLiked ? 1 : -1));

    state.likingIds[key] = true;
    post.likedByMe = nextLiked;
    post.likes = nextLikes;
    updateLikeButtonDom(button, postId, nextLikes, nextLiked, false, nextLiked);
    var startedAt = Date.now();

    apiPost("/api/plaza/posts/" + encodeURIComponent(postId) + "/like", { userId: state.userId })
      .then(function (data) {
        var serverLikes = toFiniteNumber(data && data.likes);
        if (serverLikes !== null) post.likes = Math.max(0, Math.floor(serverLikes));
        if (data && typeof data.liked === "boolean") post.likedByMe = data.liked;
        else post.likedByMe = nextLiked;

        sortPostsInPlace();
        var nextRank = Math.max(1, Math.floor(toFiniteNumber(post.rank) || prevRank));
        var promoted = post.likedByMe && nextRank < prevRank;
        if (promoted) {
          state.recentlyPromotedPostId = postId;
          if (state.promotedTimer) clearTimeout(state.promotedTimer);
          state.promotedTimer = setTimeout(function () {
            state.recentlyPromotedPostId = "";
            state.promotedTimer = null;
          }, 1500);
          var titleHint = safeString(post.styleTitle).trim() || "该搭配";
          showToast("🔥 冲榜成功！「" + titleHint + "」已升至第 " + nextRank + " 名！");
        }

        if (data && data.authorBonusTriggered && safeString(post.userId) === state.userId) {
          showToast("🎁 人气破圈礼盒已解锁，拆盒机会 +1！");
          loadChances();
        }

        var elapsed = Date.now() - startedAt;
        var wait = Math.max(0, LIKE_ANIMATION_MS - elapsed);
        setTimeout(function () {
          delete state.likingIds[key];
          if (!state.loading) renderPosts();
          loadPosts({ silent: true });
          loadLeaderboard();
        }, wait);
      })
      .catch(function (err) {
        post.likedByMe = prevLiked;
        post.likes = prevLikes;
        sortPostsInPlace();
        delete state.likingIds[key];
        if (err && err.code === "SELF_LIKE") {
          showToast("不能给自己点赞哦");
        } else {
          showToast(friendlyActionMessage(err, "点赞失败，请稍后重试"));
        }
        if (!state.loading) renderPosts();
      });
  }

  /* ------------------------------------------------------------------------
     Publish form validation & submit
     ------------------------------------------------------------------------ */

  function clearInvalidFields() {
    var fields = [
      dom.pfNickname,
      dom.pfGender,
      dom.pfTop,
      dom.pfBottom,
      dom.pfStyleTitle,
      dom.pfComment,
      dom.pfPreview,
      dom.pfOrig,
      dom.pfPromo
    ];
    for (var i = 0; i < fields.length; i += 1) {
      var field = fields[i];
      if (!field) continue;
      if (field.classList) field.classList.remove("is-invalid");
      if (typeof field.removeAttribute === "function") field.removeAttribute("aria-invalid");
    }
  }

  function clearFormError() {
    if (dom.pfFormError) {
      dom.pfFormError.hidden = true;
      dom.pfFormError.textContent = "";
    }
    clearInvalidFields();
  }

  function showFormError(message, field) {
    var msg = safeString(message).trim() || "请检查填写内容后再提交";
    if (dom.pfFormError) {
      dom.pfFormError.textContent = msg;
      dom.pfFormError.hidden = false;
    }
    if (field) {
      if (field.classList) field.classList.add("is-invalid");
      if (typeof field.setAttribute === "function") field.setAttribute("aria-invalid", "true");
      try {
        if (typeof field.focus === "function") field.focus();
      } catch (_err) {
        // Ignore focus errors
      }
    } else if (dom.pfFormError) {
      try {
        if (typeof dom.pfFormError.scrollIntoView === "function") {
          dom.pfFormError.scrollIntoView({ block: "nearest" });
        }
      } catch (_err2) {
        // Ignore scroll errors
      }
    }
  }

  function validatePublishForm() {
    clearInvalidFields();
    var nickname = dom.pfNickname ? String(dom.pfNickname.value || "").trim() : "";
    var genderKey = dom.pfGender ? normalizeGender(dom.pfGender.value) : "";
    var topId = dom.pfTop ? String(dom.pfTop.value || "").trim() : "";
    var bottomId = dom.pfBottom ? String(dom.pfBottom.value || "").trim() : "";
    var styleTitle = dom.pfStyleTitle ? String(dom.pfStyleTitle.value || "").trim() : "";
    var comment = dom.pfComment ? String(dom.pfComment.value || "").trim() : "";
    var previewRaw = dom.pfPreview ? String(dom.pfPreview.value || "").trim() : "";
    var orig = dom.pfOrig ? toFiniteNumber(dom.pfOrig.value) : null;
    var promo = dom.pfPromo ? toFiniteNumber(dom.pfPromo.value) : null;
    if (orig !== null) orig = Math.round(orig * 100) / 100;
    if (promo !== null) promo = Math.round(promo * 100) / 100;

    if (!nickname || nickname.length > MAX_NICKNAME_LENGTH) {
      return { ok: false, field: dom.pfNickname, message: "昵称需为 1–24 个字符" };
    }
    if (!genderKey) {
      return { ok: false, field: dom.pfGender, message: "请选择模特性别" };
    }
    if (!topId) {
      return { ok: false, field: dom.pfTop, message: "请选择上装单品" };
    }
    if (!bottomId) {
      return { ok: false, field: dom.pfBottom, message: "请选择下装单品" };
    }
    if (!styleTitle) {
      return { ok: false, field: dom.pfStyleTitle, message: "请填写风格称号" };
    }
    if (styleTitle.length > MAX_STYLE_TITLE_LENGTH) {
      return { ok: false, field: dom.pfStyleTitle, message: "风格称号不能超过 40 个字符" };
    }
    if (comment.length > MAX_COMMENT_LENGTH) {
      return { ok: false, field: dom.pfComment, message: "搭配评语不能超过 120 个字符" };
    }
    var imageResult = sanitizeImageUrl(previewRaw);
    if (!imageResult.ok) {
      return {
        ok: false,
        field: dom.pfPreview,
        message: imageResult.reason || "预览图地址仅支持 assets/、/runtime-assets/ 或本站同源图片"
      };
    }
    if (orig === null || orig <= 0) {
      return { ok: false, field: dom.pfOrig, message: "请输入大于 0 的原价合计" };
    }
    if (promo === null || promo <= 0) {
      return { ok: false, field: dom.pfPromo, message: "请输入大于 0 的折后合计" };
    }
    if (orig < promo) {
      return { ok: false, field: dom.pfPromo, message: "原价合计需大于或等于折后合计" };
    }

    return {
      ok: true,
      payload: {
        userId: state.userId,
        nickname: nickname,
        gender: genderKey,
        topId: topId,
        bottomId: bottomId,
        styleTitle: styleTitle,
        comment: comment,
        previewImageUrl: imageResult.value || "",
        origTotalUsd: orig,
        promoTotalUsd: promo,
        guessGrade: state.formGrade || null,
        guessTitle: state.formGuessTitle || null,
        guessTitleRarity: state.formGuessTitle ? (state.formGuessTitleRarity || null) : null,
        hiddenSetId: state.formHiddenSetId || null
      }
    };
  }

  function setSubmittingUi(submitting) {
    var busy = !!submitting;
    if (dom.pfSubmit) {
      dom.pfSubmit.disabled = busy;
      dom.pfSubmit.textContent = busy ? "发布中…" : "发布到广场";
      dom.pfSubmit.setAttribute("aria-busy", busy ? "true" : "false");
    }
    if (dom.publishCloseBtn) dom.publishCloseBtn.disabled = busy;
    if (dom.publishCancelBtn) dom.publishCancelBtn.disabled = busy;
  }

  function resetFormAfterPublish() {
    if (state.previewTimer) {
      clearTimeout(state.previewTimer);
      state.previewTimer = null;
    }
    state.formGrade = null;
    state.formGuessTitle = "";
    state.formGuessTitleRarity = "";
    state.formHiddenSetId = null;
    var genderKey = dom.pfGender ? (normalizeGender(dom.pfGender.value) || "female") : "female";
    if (dom.pfNickname) dom.pfNickname.value = state.nickname;
    if (dom.pfGender) dom.pfGender.value = genderKey;
    populateItemSelects(genderKey, "", "", false);
    if (dom.pfStyleTitle) dom.pfStyleTitle.value = "";
    if (dom.pfComment) dom.pfComment.value = "";
    if (dom.pfPreview) dom.pfPreview.value = "";
    if (dom.pfOrig) dom.pfOrig.value = "";
    if (dom.pfPromo) dom.pfPromo.value = "";
    if (dom.pfPreviewImg) {
      dom.pfPreviewImg.hidden = true;
      dom.pfPreviewImg.removeAttribute("src");
      if (dom.pfPreviewImg.classList) dom.pfPreviewImg.classList.remove("is-loaded");
    }
    if (dom.pfPreviewFrame && dom.pfPreviewFrame.classList) dom.pfPreviewFrame.classList.remove("is-invalid");
    if (dom.pfPreviewStatus) {
      dom.pfPreviewStatus.textContent = PREVIEW_HINT;
      if (dom.pfPreviewStatus.classList) dom.pfPreviewStatus.classList.remove("is-error");
    }
    renderFormBadges();
    updateSavingPreview();
    clearFormError();
    state.prefill = null;
  }

  function handlePublishSubmit(event) {
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    if (state.submitting) return;
    clearFormError();
    var result = validatePublishForm();
    if (!result.ok) {
      showFormError(result.message, result.field);
      return;
    }
    state.submitting = true;
    setSubmittingUi(true);
    apiPost("/api/plaza/posts", result.payload).then(function (data) {
      state.submitting = false;
      setSubmittingUi(false);
      var payload = result.payload;
      state.nickname = payload.nickname;
      storageSet(STORAGE_NICKNAME_KEY, state.nickname);

      var post = (data && data.post && typeof data.post === "object") ? data.post : null;
      showPublishSuccessBanner(data, post);

      if (data && data.firstPostBonusGranted) {
        showToast("🌟 新锐造型师称号点亮，拆盒机会 +1！", 3600);
      }
      if (data && data.authorRemainingChances !== null && data.authorRemainingChances !== undefined) {
        var remaining = toFiniteNumber(data.authorRemainingChances);
        if (remaining !== null) {
          if (!state.chances || typeof state.chances !== "object") state.chances = {};
          state.chances.remainingChances = remaining;
          renderChances();
        }
      }

      closePublishModal(true);
      resetFormAfterPublish();
      loadPosts();
      loadLeaderboard();
      loadChances();
    }).catch(function (err) {
      state.submitting = false;
      setSubmittingUi(false);
      showFormError(friendlyActionMessage(err, "发布失败，请稍后重试"), null);
    });
  }

  function handleFormInput(event) {
    var target = event && event.target ? event.target : null;
    if (!target) return;
    if (target.classList && target.classList.contains("is-invalid")) {
      target.classList.remove("is-invalid");
      if (typeof target.removeAttribute === "function") target.removeAttribute("aria-invalid");
    }
    if (dom.pfFormError && !dom.pfFormError.hidden) {
      dom.pfFormError.hidden = true;
      dom.pfFormError.textContent = "";
    }
    if (target === dom.pfPreview) schedulePreviewUpdate();
    if (target === dom.pfOrig || target === dom.pfPromo) updateSavingPreview();
  }

  function handleFormChange(event) {
    var target = event && event.target ? event.target : null;
    if (target !== dom.pfGender) return;
    if (target.classList && target.classList.contains("is-invalid")) {
      target.classList.remove("is-invalid");
      if (typeof target.removeAttribute === "function") target.removeAttribute("aria-invalid");
    }
    if (dom.pfFormError && !dom.pfFormError.hidden) {
      dom.pfFormError.hidden = true;
      dom.pfFormError.textContent = "";
    }
    onGenderChange();
  }

  function onGenderChange() {
    if (!dom.pfGender) return;
    var genderKey = normalizeGender(dom.pfGender.value) || "female";
    var topId = dom.pfTop ? String(dom.pfTop.value || "") : "";
    var bottomId = dom.pfBottom ? String(dom.pfBottom.value || "") : "";
    populateItemSelects(genderKey, topId, bottomId, false);
  }

  /* ------------------------------------------------------------------------
     Tabs, gender filter & events
     ------------------------------------------------------------------------ */

  function updateTabs() {
    var isHot = state.sort === "hot";
    if (dom.tabHot) {
      if (dom.tabHot.classList) dom.tabHot.classList.toggle("is-active", isHot);
      dom.tabHot.setAttribute("aria-selected", isHot ? "true" : "false");
      dom.tabHot.tabIndex = isHot ? 0 : -1;
    }
    if (dom.tabSavings) {
      if (dom.tabSavings.classList) dom.tabSavings.classList.toggle("is-active", !isHot);
      dom.tabSavings.setAttribute("aria-selected", isHot ? "false" : "true");
      dom.tabSavings.tabIndex = isHot ? -1 : 0;
    }
    if (dom.postList) dom.postList.setAttribute("aria-labelledby", isHot ? "tab-hot" : "tab-savings");
  }

  function updateGenderChips() {
    if (!dom.genderChips) return;
    for (var i = 0; i < dom.genderChips.length; i += 1) {
      var btn = dom.genderChips[i];
      if (!btn) continue;
      var value = btn.getAttribute("data-gender") || "all";
      var active = value === state.gender;
      if (btn.classList) btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  function selectSort(sort, shouldLoad) {
    var next = sort === "savings" ? "savings" : "hot";
    if (state.sort === next) return;
    state.sort = next;
    updateTabs();
    if (shouldLoad !== false) loadPosts();
  }

  function selectGender(gender, shouldLoad) {
    var next = (gender === "female" || gender === "male") ? gender : "all";
    if (state.gender === next) return;
    state.gender = next;
    updateGenderChips();
    if (shouldLoad !== false) loadPosts();
  }

  function handleTabKeydown(event) {
    var key = event && event.key;
    if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End") return;
    if (typeof event.preventDefault === "function") event.preventDefault();
    var next = state.sort === "hot" ? "savings" : "hot";
    if (key === "Home") next = "hot";
    else if (key === "End") next = "savings";
    selectSort(next, true);
    var target = next === "hot" ? dom.tabHot : dom.tabSavings;
    if (target && typeof target.focus === "function") {
      try {
        target.focus();
      } catch (_err) {
        // Ignore focus errors
      }
    }
  }

  function bindEvents() {
    on(dom.openPublishBtn, "click", function () {
      openPublishModal(false);
    });
    on(dom.emptyPublishBtn, "click", function () {
      openPublishModal(false);
    });
    on(dom.publishCloseBtn, "click", function () {
      closePublishModal(false);
    });
    on(dom.publishCancelBtn, "click", function () {
      closePublishModal(false);
    });
    on(dom.publishModal, "click", function (event) {
      if (event && event.target === dom.publishModal) closePublishModal(false);
    });
    on(dom.publishForm, "submit", handlePublishSubmit);
    on(dom.publishForm, "input", handleFormInput);
    on(dom.publishForm, "change", handleFormChange);

    on(dom.tabHot, "click", function () {
      selectSort("hot", true);
    });
    on(dom.tabSavings, "click", function () {
      selectSort("savings", true);
    });
    on(dom.tabHot, "keydown", handleTabKeydown);
    on(dom.tabSavings, "keydown", handleTabKeydown);

    if (dom.genderChips) {
      for (var i = 0; i < dom.genderChips.length; i += 1) {
        (function (btn) {
          on(btn, "click", function () {
            selectGender(btn.getAttribute("data-gender") || "all", true);
          });
        })(dom.genderChips[i]);
      }
    }

    on(dom.errorRetryBtn, "click", function () {
      loadAll();
    });
    on(dom.publishBannerClose, "click", hidePublishBanner);

    on(dom.pfPreviewImg, "load", function () {
      if (!dom.pfPreviewImg) return;
      dom.pfPreviewImg.hidden = false;
      if (dom.pfPreviewImg.classList) dom.pfPreviewImg.classList.add("is-loaded");
    });
    on(dom.pfPreviewImg, "error", function () {
      if (!dom.pfPreviewImg) return;
      dom.pfPreviewImg.hidden = true;
      if (dom.pfPreviewImg.classList) dom.pfPreviewImg.classList.remove("is-loaded");
      if (dom.pfPreviewStatus) {
        dom.pfPreviewStatus.textContent = "图片加载失败，卡片将使用占位图展示";
        if (dom.pfPreviewStatus.classList) dom.pfPreviewStatus.classList.add("is-error");
      }
    });

    on(document, "keydown", handleGlobalKeydown);
  }

  /* ------------------------------------------------------------------------
     DOM cache & init
     ------------------------------------------------------------------------ */

  function cacheDom() {
    dom.backLink = $("back-to-play-link");
    dom.chancesPill = $("chances-pill");
    dom.openPublishBtn = $("open-publish-btn");
    dom.publishBanner = $("publish-banner");
    dom.publishBannerClose = $("publish-banner-close");
    dom.publishBannerContent = $("publish-banner-content");
    dom.myRankCard = $("my-rank-card");
    dom.tabHot = $("tab-hot");
    dom.tabSavings = $("tab-savings");
    dom.genderChips = document.querySelectorAll(".gender-chip");
    dom.postList = $("post-list");
    dom.loadingState = $("loading-state");
    dom.skeletonGrid = $("skeleton-grid");
    dom.errorState = $("error-state");
    dom.errorMsg = $("error-state-msg");
    dom.errorRetryBtn = $("error-retry-btn");
    dom.errorBackLink = $("error-back-link");
    dom.emptyState = $("empty-state");
    dom.emptyPublishBtn = $("empty-publish-btn");
    dom.footerBackLink = $("footer-back-link");
    dom.publishModal = $("publish-modal");
    dom.publishDialog = dom.publishModal ? dom.publishModal.querySelector(".publish-dialog") : null;
    dom.publishCloseBtn = $("publish-close-btn");
    dom.publishCancelBtn = $("publish-cancel-btn");
    dom.publishForm = $("publish-form");
    dom.pfNickname = $("pf-nickname");
    dom.pfGender = $("pf-gender");
    dom.pfTop = $("pf-top");
    dom.pfBottom = $("pf-bottom");
    dom.pfStyleTitle = $("pf-style-title");
    dom.pfComment = $("pf-comment");
    dom.pfPreview = $("pf-preview");
    dom.pfPreviewFrame = $("pf-preview-frame");
    dom.pfPreviewImg = $("pf-preview-img");
    dom.pfPreviewStatus = $("pf-preview-status");
    dom.pfOrig = $("pf-orig");
    dom.pfPromo = $("pf-promo");
    dom.pfSavingPreview = $("pf-saving-preview");
    dom.pfPrefillBadges = $("pf-prefill-badges");
    dom.pfGradeBadge = $("pf-grade-badge");
    dom.pfTitleBadge = $("pf-title-badge");
    dom.pfHiddenBadge = $("pf-hidden-badge");
    dom.pfFormError = $("pf-form-error");
    dom.pfSubmit = $("pf-submit");
    dom.toastRegion = $("toast-region");
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;
    try {
      cacheDom();
      if (!dom.postList) return;

      var params = getUrlParams();
      setBackHrefs(computeBackHref(params));
      initIdentity(params);
      var prefill = readPrefill(params);
      state.prefill = prefill;

      renderSkeletons();
      bindEvents();
      updateTabs();
      updateGenderChips();

      if (prefill && prefill.hasContent) {
        applyPrefillToForm(prefill);
      } else {
        initFormDefaults();
      }
      renderChances();

      loadAll();
      if (prefill && prefill.autoOpen) {
        openPublishModal(true);
      }
    } catch (_err) {
      try {
        if (dom.loadingState) dom.loadingState.hidden = true;
        if (dom.errorState) dom.errorState.hidden = false;
        if (dom.errorMsg) dom.errorMsg.textContent = "页面初始化遇到异常，请刷新页面或返回试衣重试。";
      } catch (_err2) {
        // Never throw uncaught errors from initialization
      }
    }
  }

  global.PlazaApp = { init: init };

  if (typeof document !== "undefined") {
    if (document.readyState === "complete") {
      init();
    } else {
      document.addEventListener("DOMContentLoaded", init);
    }
  }
})(typeof window !== "undefined" ? window : this);

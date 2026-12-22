(function (global) {
  "use strict";

  var REQUEST_TIMEOUT_MS = 8000;
  var TOAST_DURATION_MS = 3200;
  var SVG_NS = "http" + "://www.w3.org/2000/svg";
  var CART_BADGE_SELECTOR = "#top-cart-badge, #detail-cart-badge";
  var CART_LINK_SELECTOR = "#top-cart-link, #detail-cart-link, #mall-cart-tab";

  var state = {
    filter: "all",
    searchQuery: "",
    items: [],
    loadSeq: 0,
    userId: "",
    cartCount: 0,
    cartIds: {},
    badgePromise: null,
    item: null,
    itemId: "",
    itemLoadSeq: 0,
    adding: false,
    isEmbed: false
  };

  var dom = {};

  /* ------------------------------------------------------------------------
     基础工具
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

  function safeSessionSet(key, value) {
    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem(key, String(value));
      }
    } catch (_err) {
      // Ignore storage failures under restricted browsing modes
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

  function roundUsd(value) {
    var num = toFiniteNumber(value);
    if (num === null) return 0;
    var rounded = Math.round(num * 100) / 100;
    return rounded === 0 ? 0 : rounded;
  }

  function formatUsd(value) {
    return "$" + roundUsd(value).toFixed(2);
  }

  function esc(value) {
    return safeString(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function $(id) {
    return document.getElementById(id);
  }

  function on(target, type, handler) {
    if (target && typeof target.addEventListener === "function") {
      target.addEventListener(type, handler);
    }
  }

  function setText(node, text) {
    if (!node) return;
    node.textContent = text === undefined || text === null ? "" : String(text);
  }

  function clearChildren(node) {
    if (!node) return;
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function createEl(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setLinkHref(id, href) {
    var node = $(id);
    if (node && typeof node.setAttribute === "function") {
      node.setAttribute("href", href);
    }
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

  function getOOTD() {
    return global.OOTDApp || null;
  }

  function isApiMode() {
    var root = getOOTD();
    return Boolean(root && root.DataService && root.DataService.mode === "api");
  }

  function carryMode() {
    if (isApiMode()) return "api";
    var raw = paramVal(getUrlParams(), "mode").toLowerCase();
    if (raw === "mock") return "mock";
    return "";
  }

  function appendMode(url) {
    var mode = carryMode();
    if (!mode) return url;
    if (/[?&]mode=/.test(url)) return url;
    return url + (url.indexOf("?") === -1 ? "?" : "&") + "mode=" + encodeURIComponent(mode);
  }

  function appendStayParam(url) {
    var safeUrl = typeof url === "string" ? url : "";
    if (/(?:^|[?&])stay=1(?:&|$)/.test(safeUrl)) return safeUrl;
    return safeUrl + (safeUrl.indexOf("?") === -1 ? "?" : "&") + "stay=1";
  }

  function appendCurrentQuery(url) {
    var search = "";
    try {
      if (global.location && typeof global.location.search === "string") {
        search = global.location.search;
      }
    } catch (_err) {
      search = "";
    }
    if (!search || search.charAt(0) !== "?") {
      return appendStayParam(appendMode(url));
    }
    var sep = url.indexOf("?") === -1 ? "" : "&";
    var joined = url + (url.indexOf("?") === -1 ? search : sep + search.slice(1));
    return appendStayParam(appendMode(joined));
  }

  /* embed=1：作为 play.html 背景层 iframe 加载（mall-app init 早期置位 state.isEmbed + body.is-embed） */
  function isEmbedMode() {
    return paramVal(getUrlParams(), "embed") === "1";
  }

  function markEntryMallSeen() {
    // embed 背景层不置首访标记，避免 iframe 提前吞掉 play.html → 商城的首次重定向
    if (state.isEmbed) return;
    safeSessionSet("ootd_entry_mall_seen", "1");
  }

  function getUserId(params) {
    var override = paramVal(params, "userId");
    if (override) return override.slice(0, 128);
    var root = getOOTD();
    if (root && root.DataService && typeof root.DataService.getOrCreateUserId === "function") {
      return root.DataService.getOrCreateUserId();
    }
    return "";
  }

  function resolveAssetUrl(rawUrl) {
    var url = safeString(rawUrl).trim();
    if (!url) return "";
    var root = getOOTD();
    if (root && root.DataService && typeof root.DataService.resolveAssetUrl === "function") {
      return root.DataService.resolveAssetUrl(url);
    }
    return url;
  }

  /* ------------------------------------------------------------------------
     同源请求（8 秒超时、错误消息提取，仿 plaza fetchJson）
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

      function cleanup() {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
      }

      function fail(err) {
        if (finished) return;
        finished = true;
        cleanup();
        reject(err);
      }

      if (controller) {
        timer = setTimeout(function () {
          if (finished) return;
          try {
            controller.abort();
          } catch (_abortErr) {
            // Ignore abort errors
          }
          fail(makeRequestError("请求超时，请检查网络后重试", "TIMEOUT"));
        }, REQUEST_TIMEOUT_MS);
      } else {
        timer = setTimeout(function () {
          fail(makeRequestError("请求超时，请检查网络后重试", "TIMEOUT"));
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
        fail(makeRequestError("网络请求失败，请稍后重试", "NETWORK_ERROR"));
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
        cleanup();
        resolve(data);
      }, function (err) {
        if (finished) return;
        finished = true;
        cleanup();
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

  function friendlyErrorMessage(err, fallback) {
    var fb = fallback || "加载失败，请稍后重试。";
    if (!err) return fb;
    if (err.code === "TIMEOUT") return "请求超时了，请检查网络后重试。";
    if (err.code === "NETWORK_ERROR" || err.code === "NO_FETCH") return "网络连接失败，请确认网络正常后重试。";
    if (typeof err.status === "number" && err.status >= 500) return "服务器开小差了，请稍后重试。";
    var msg = safeString(err.message).trim();
    if (msg && msg.length <= 80 && /[\u4e00-\u9fa5]/.test(msg)) return msg;
    return fb;
  }

  /* ------------------------------------------------------------------------
     Toast（最多 3 条，3200ms 自动消失，可带跳转动作）
     ------------------------------------------------------------------------ */

  function showToast(message, action) {
    var region = $("toast-region");
    if (!region) return;
    var text = safeString(message).trim();
    if (!text) return;

    var toast = createEl("div", "toast");
    toast.appendChild(createEl("span", "toast-text", text));
    if (action && action.label && action.href) {
      var link = createEl("a", "toast-action", action.label);
      link.setAttribute("href", action.href);
      toast.appendChild(link);
    }
    region.appendChild(toast);
    while (region.children && region.children.length > 3) {
      region.removeChild(region.firstChild);
    }
    setTimeout(function () {
      if (toast.classList) toast.classList.add("is-leaving");
      setTimeout(function () {
        if (toast.parentNode === region) region.removeChild(toast);
      }, 220);
    }, TOAST_DURATION_MS);
  }

  /* ------------------------------------------------------------------------
     图片白底容器 + 轻量 SVG 兜底（自带占位，不依赖额外渲染脚本）
     ------------------------------------------------------------------------ */

  function xmlEsc(value) {
    return safeString(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function buildFallbackSvgDataUri(item) {
    var name = safeString(item && (item.nameZh || item.itemId)).trim() || "商品";
    if (name.length > 12) name = name.slice(0, 12);
    var color = safeString(item && item.colorHex).trim();
    if (!/^#[0-9A-Fa-f]{6}$/.test(color) && !/^#[0-9A-Fa-f]{3}$/.test(color)) {
      color = "#C8CDD6";
    }
    var svg = '<svg xmlns="' + SVG_NS + '" width="300" height="300" viewBox="0 0 300 300">'
      + '<rect width="300" height="300" fill="#FFFFFF"/>'
      + '<rect x="42" y="46" width="216" height="168" rx="20" fill="' + color + '"/>'
      + '<text x="150" y="252" font-family="sans-serif" font-size="18" fill="#666666" text-anchor="middle">'
      + xmlEsc(name)
      + '</text>'
      + '</svg>';
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  function setImgWithFallback(img, rawUrl, item) {
    if (!img) return;
    var fallback = buildFallbackSvgDataUri(item);
    var url = resolveAssetUrl(rawUrl);
    img.onerror = function () {
      img.onerror = null;
      img.src = fallback;
    };
    img.src = url || fallback;
  }

  /* ------------------------------------------------------------------------
     目录：loadActivity -> adaptH5Config -> 过滤 wearable && thumbUrl
     ------------------------------------------------------------------------ */

  function cloneCatalogItem(raw, gender) {
    var tags = [];
    if (raw && Array.isArray(raw.tags)) {
      for (var i = 0; i < raw.tags.length; i += 1) {
        if (typeof raw.tags[i] === "string" && raw.tags[i].trim()) tags.push(raw.tags[i].trim());
      }
    }
    var price = toFiniteNumber(raw && raw.priceUsd);
    var orig = toFiniteNumber(raw && raw.origPriceUsd);
    if (price === null) price = 0;
    if (orig === null || orig < price) orig = price;
    return {
      itemId: safeString(raw && raw.itemId).trim(),
      nameZh: safeString(raw && raw.nameZh).trim() || safeString(raw && raw.itemId).trim() || "时尚单品",
      nameEn: safeString(raw && raw.nameEn).trim(),
      gender: gender || safeString(raw && raw.gender).trim().toLowerCase(),
      slot: safeString(raw && raw.slot).trim(),
      priceUsd: price,
      origPriceUsd: orig,
      color: safeString(raw && raw.color).trim(),
      colorHex: safeString(raw && raw.colorHex).trim(),
      thumbUrl: safeString(raw && raw.thumbUrl).trim(),
      tags: tags,
      rating: toFiniteNumber(raw && raw.rating) || 4.5
    };
  }

  function extractTryonItems(cfg) {
    var list = [];
    var seen = {};
    function collect(genderKey) {
      var map = cfg && cfg[genderKey + "ItemsById"];
      if (!map || typeof map !== "object") return;
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i += 1) {
        var raw = map[keys[i]];
        if (!raw || raw.wearable !== true) continue;
        var itemId = safeString(raw.itemId).trim();
        var thumbUrl = safeString(raw.thumbUrl).trim();
        if (!itemId || !thumbUrl || seen[itemId]) continue;
        seen[itemId] = true;
        list.push(cloneCatalogItem(raw, genderKey));
      }
    }
    collect("female");
    collect("male");
    return list;
  }

  /* H13 路径A：独立补充目录（男装16新款 T001-T008 / K001-K008）。
     api 模式同源 fetch /api/catalog/extra（沿用 fetchJson 8 秒超时风格）；mock 模式端点不可达，跳过。 */
  function fetchExtraCatalogItems() {
    if (!isApiMode()) {
      return Promise.resolve([]);
    }
    return fetchJson("/api/catalog/extra", { method: "GET" }).then(function (body) {
      var list = (body && body.code === 0 && Array.isArray(body.data)) ? body.data : [];
      var out = [];
      var seen = {};
      for (var i = 0; i < list.length; i += 1) {
        var raw = list[i];
        if (!raw || typeof raw !== "object") continue;
        var itemId = safeString(raw.itemId).trim();
        if (!itemId || seen[itemId]) continue;
        var slot = safeString(raw.slot).trim().toLowerCase() === "bottom" ? "bottom" : "top";
        var item = cloneCatalogItem({
          itemId: itemId,
          nameZh: raw.nameZh,
          nameEn: raw.nameEn,
          slot: slot,
          priceUsd: raw.priceUsd,
          origPriceUsd: raw.origPriceUsd,
          color: raw.color,
          colorHex: raw.colorHex,
          thumbUrl: "assets/tryon-male/thumbs/" + itemId + ".webp",
          tags: raw.tags,
          rating: raw.rating
        }, "male");
        if (!item.itemId || !item.thumbUrl) continue;
        seen[itemId] = true;
        out.push(item);
      }
      return out;
    }).catch(function () {
      return [];
    });
  }

  function loadCatalog() {
    var root = getOOTD();
    if (!root || !root.DataService || !root.H5ConfigAdapter || typeof root.DataService.loadActivity !== "function") {
      return Promise.reject(makeRequestError("页面脚本未加载完整，请刷新重试", "SCRIPT_MISSING"));
    }
    return root.DataService.loadActivity().then(function (res) {
      if (!res || !res.ok || !res.activity) {
        throw makeRequestError((res && res.message) || "商城目录加载失败", "CATALOG_LOAD_FAILED", res && res.status);
      }
      var fallbackCatalog = (root.MockData && Array.isArray(root.MockData.CATALOG_ITEMS))
        ? root.MockData.CATALOG_ITEMS
        : [];
      var cfg = root.H5ConfigAdapter.adaptH5Config(res.activity.h5_config, fallbackCatalog);
      var items = extractTryonItems(cfg);
      // H13 路径A：api 模式把补充目录追加进 extractTryonItems 结果（去重 by itemId），tabs 计数随列表长度
      if (!isApiMode()) {
        return items;
      }
      return fetchExtraCatalogItems().then(function (extraItems) {
        if (!extraItems.length) return items;
        var seen = {};
        var i;
        for (i = 0; i < items.length; i += 1) {
          if (items[i] && items[i].itemId) seen[items[i].itemId] = true;
        }
        var merged = items.slice();
        for (i = 0; i < extraItems.length; i += 1) {
          var extra = extraItems[i];
          if (!extra || !extra.itemId || seen[extra.itemId]) continue;
          seen[extra.itemId] = true;
          merged.push(extra);
        }
        return merged;
      });
    });
  }

  /* ------------------------------------------------------------------------
     确定性演示销量（id 哈希 -> 热销 x 千+件）
     ------------------------------------------------------------------------ */

  function hashId(text) {
    var s = safeString(text);
    var h = 0;
    for (var i = 0; i < s.length; i += 1) {
      h = ((h * 31) + s.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  function demoSalesText(itemId) {
    var n = 1 + (hashId(itemId) % 9);
    return "热销" + n + "千+件";
  }

  /* ------------------------------------------------------------------------
     顶栏返回 & 购物车角标
     ------------------------------------------------------------------------ */

  function bindBackButton(button) {
    on(button, "click", function () {
      var fallback = appendCurrentQuery("play.html");
      try {
        if (global.history && typeof global.history.back === "function" && global.history.length > 1) {
          global.history.back();
          return;
        }
      } catch (_err) {
        // Fall through to fallback navigation
      }
      try {
        global.location.href = fallback;
      } catch (_err2) {
        // Ignore navigation errors
      }
    });
  }

  function updateCartBadges(count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    var badges = document.querySelectorAll(CART_BADGE_SELECTOR);
    for (var i = 0; i < badges.length; i += 1) {
      badges[i].textContent = String(n);
    }
    var links = document.querySelectorAll(CART_LINK_SELECTOR);
    for (var j = 0; j < links.length; j += 1) {
      links[j].setAttribute("aria-label", "购物车，共 " + n + " 件");
    }
  }

  function buildCartIdMap(items) {
    var ids = {};
    if (!Array.isArray(items)) return ids;
    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      if (!item || !item.itemId) continue;
      var cartKey = safeString(item.itemId);
      ids[cartKey] = cartKey;
      var slot = safeString(item.slot).toLowerCase();
      if (slot === "top" && item.equipTopId) {
        ids[safeString(item.equipTopId)] = cartKey;
      } else if (slot === "bottom" && item.equipBottomId) {
        ids[safeString(item.equipBottomId)] = cartKey;
      }
    }
    return ids;
  }

  function refreshCartBadge() {
    if (!isApiMode()) {
      state.cartIds = {};
      state.cartCount = 0;
      updateCartBadges(0);
      return Promise.resolve({ ok: false, mock: true });
    }
    return fetchJson("/api/cart/items?gender=all", { method: "GET" }).then(function (data) {
      var items = data && Array.isArray(data.items) ? data.items : [];
      state.cartIds = buildCartIdMap(items);
      state.cartCount = items.length;
      updateCartBadges(items.length);
      syncAllProductAddCartButtons();
      return { ok: true, items: items };
    }).catch(function (err) {
      return { ok: false, error: err };
    });
  }

  /* ------------------------------------------------------------------------
     浏览页 mall.html
     ------------------------------------------------------------------------ */

  function renderMallSkeletons() {
    if (!dom.skeletonGrid) return;
    clearChildren(dom.skeletonGrid);
    for (var i = 0; i < 4; i += 1) {
      var card = createEl("div", "skeleton-card");
      card.appendChild(createEl("div", "skeleton-block"));
      var body = createEl("div", "skeleton-body");
      body.appendChild(createEl("div", "skeleton-line skeleton-line--title"));
      body.appendChild(createEl("div", "skeleton-line skeleton-line--short"));
      body.appendChild(createEl("div", "skeleton-line skeleton-line--medium"));
      card.appendChild(body);
      dom.skeletonGrid.appendChild(card);
    }
  }

  function showMallLoading() {
    if (dom.mallGrid) {
      dom.mallGrid.hidden = true;
      dom.mallGrid.setAttribute("aria-busy", "true");
    }
    if (dom.mallError) dom.mallError.hidden = true;
    if (dom.mallEmpty) dom.mallEmpty.hidden = true;
    if (dom.mallLoading) dom.mallLoading.hidden = false;
    if (dom.skeletonGrid && !dom.skeletonGrid.firstChild) renderMallSkeletons();
  }

  function showMallError(err) {
    if (dom.mallLoading) dom.mallLoading.hidden = true;
    if (dom.mallGrid) {
      dom.mallGrid.hidden = true;
      dom.mallGrid.setAttribute("aria-busy", "false");
    }
    if (dom.mallEmpty) dom.mallEmpty.hidden = true;
    if (dom.mallError) dom.mallError.hidden = false;
    setText(dom.mallErrorMsg, friendlyErrorMessage(err, "商城暂时连不上，请稍后重试。"));
  }

  function showMallEmpty() {
    if (dom.mallLoading) dom.mallLoading.hidden = true;
    if (dom.mallError) dom.mallError.hidden = true;
    if (dom.mallGrid) {
      dom.mallGrid.hidden = true;
      dom.mallGrid.setAttribute("aria-busy", "false");
    }
    var trimmedQuery = safeString(state.searchQuery).trim();
    if (trimmedQuery) {
      setText(dom.mallEmptyTitle, "未找到匹配「" + trimmedQuery + "」的商品");
      setText(dom.mallEmptyDesc, "换个关键词或查看全部商品吧。");
    } else {
      setText(dom.mallEmptyTitle, "该分类暂无上架商品");
      setText(dom.mallEmptyDesc, "换一个分类逛逛吧。");
    }
    if (dom.mallEmpty) dom.mallEmpty.hidden = false;
  }

  function updateMallCounts() {
    var all = state.items.length;
    var female = 0;
    var male = 0;
    for (var i = 0; i < state.items.length; i += 1) {
      if (state.items[i].gender === "female") female += 1;
      else if (state.items[i].gender === "male") male += 1;
    }
    setText($("count-all"), "(" + all + ")");
    setText($("count-female"), "(" + female + ")");
    setText($("count-male"), "(" + male + ")");
  }

  function updateMallTabs() {
    var tabs = document.querySelectorAll(".category-tab");
    for (var i = 0; i < tabs.length; i += 1) {
      var tab = tabs[i];
      var value = tab.getAttribute("data-gender") || "all";
      var active = value === state.filter;
      if (tab.classList) tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    }
  }

  function matchesSearchQuery(item, rawQuery) {
    var query = safeString(rawQuery).trim().toLowerCase();
    if (!query) return true;
    var terms = query.split(/\s+/);
    var slotText = item.slot === "top"
      ? "上衣 上装 top"
      : (item.slot === "bottom" ? "下装 裤 裙 bottom" : safeString(item.slot));
    var tagsText = Array.isArray(item.tags) ? item.tags.join(" ") : "";
    var haystack = [
      item.nameZh,
      item.nameEn,
      item.color,
      item.itemId,
      tagsText,
      slotText
    ].join(" ").toLowerCase();
    for (var i = 0; i < terms.length; i += 1) {
      var term = terms[i];
      if (term && haystack.indexOf(term) === -1) {
        return false;
      }
    }
    return true;
  }

  function getFilteredMallItems() {
    var out = [];
    for (var i = 0; i < state.items.length; i += 1) {
      var item = state.items[i];
      if (state.filter !== "all" && item.gender !== state.filter) continue;
      if (!matchesSearchQuery(item, state.searchQuery)) continue;
      out.push(item);
    }
    return out;
  }

  function syncProductAddCartButton(btn, itemId, itemName) {
    if (!btn) return;
    var inCart = Boolean(itemId && state.cartIds[itemId]);
    if (btn.classList) btn.classList.toggle("is-in-cart", inCart);
    btn.textContent = inCart ? "已在购物车" : "加入购物车";
    var safeName = safeString(itemName).trim() || safeString(itemId);
    btn.setAttribute("aria-label", (inCart ? "移出购物车：" : "加入购物车：") + safeName);
    btn.setAttribute("aria-pressed", inCart ? "true" : "false");
  }

  function syncAllProductAddCartButtons() {
    var buttons = document.querySelectorAll(".product-add-cart[data-item-id]");
    for (var i = 0; i < buttons.length; i += 1) {
      var btn = buttons[i];
      syncProductAddCartButton(
        btn,
        btn.getAttribute("data-item-id") || "",
        btn.getAttribute("data-item-name") || ""
      );
    }
  }

  function buildProductCard(item) {
    var card = document.createElement("a");
    card.className = "product-card";
    card.setAttribute("href", appendMode("item.html?id=" + encodeURIComponent(item.itemId)));
    card.setAttribute("aria-label", item.nameZh + "，" + formatUsd(item.priceUsd));

    var imgWrap = createEl("div", "goods-img");
    var img = document.createElement("img");
    img.alt = item.nameZh;
    img.decoding = "async";
    img.loading = "lazy";
    setImgWithFallback(img, item.thumbUrl, item);
    imgWrap.appendChild(img);
    card.appendChild(imgWrap);

    var body = createEl("div", "product-card-body");
    body.appendChild(createEl("p", "product-name", item.nameZh));

    var priceRow = createEl("div", "product-price-row");
    priceRow.appendChild(createEl("span", "price-now", formatUsd(item.priceUsd)));
    priceRow.appendChild(createEl("span", "sales-text", demoSalesText(item.itemId)));
    body.appendChild(priceRow);

    var tags = createEl("div", "tag-row");
    tags.appendChild(createEl("span", "tag-chip", "包邮"));
    tags.appendChild(createEl("span", "tag-chip", "7天无理由"));
    body.appendChild(tags);

    card.appendChild(body);

    /* 卡面右下角双态加购按钮：卡片是 <a>，点击须阻止默认跳转与冒泡；已在购物车时再点即移出 */
    var addBtn = createEl("button", "product-add-cart", "加入购物车");
    addBtn.type = "button";
    addBtn.setAttribute("data-item-id", item.itemId);
    addBtn.setAttribute("data-item-name", item.nameZh);
    syncProductAddCartButton(addBtn, item.itemId, item.nameZh);
    on(addBtn, "click", function (event) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      if (event && typeof event.stopPropagation === "function") event.stopPropagation();
      handleCardAddCart(item, addBtn);
    });
    card.appendChild(addBtn);
    return card;
  }

  /* 列表卡加购/移出双态：api 模式未加购 POST /api/cart/items，已加购 DELETE /api/cart/items/{id}；
     mock 模式引导态不写车；失败 toast 后端 message。 */
  function handleCardAddCart(item, btn) {
    if (!item || !item.itemId) return;
    if (!isApiMode()) {
      showToast("请用 mode=api 连接后端演示");
      return;
    }
    if (btn && btn.disabled) return;
    var wasInCart = Boolean(state.cartIds[item.itemId]);
    if (btn) {
      btn.disabled = true;
      btn.textContent = wasInCart ? "移出中…" : "加入中…";
    }
    var restore = function () {
      if (btn) {
        btn.disabled = false;
        syncProductAddCartButton(btn, item.itemId, item.nameZh);
      }
    };
    if (wasInCart) {
      var deleteKey = typeof state.cartIds[item.itemId] === "string" ? state.cartIds[item.itemId] : item.itemId;
      fetchJson("/api/cart/items/" + encodeURIComponent(deleteKey), {
        method: "DELETE"
      }).then(function (data) {
        if (data && Array.isArray(data.items)) {
          state.cartIds = buildCartIdMap(data.items);
          state.cartCount = data.items.length;
        } else {
          delete state.cartIds[item.itemId];
          state.cartCount = Math.max(0, state.cartCount - 1);
        }
        updateCartBadges(state.cartCount);
        syncAllProductAddCartButtons();
        showToast("已移出购物车");
      }).catch(function (err) {
        showToast(friendlyErrorMessage(err, "移出失败，请稍后重试"));
      }).then(restore);
      return;
    }
    fetchJson("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ itemId: item.itemId })
    }).then(function (data) {
      if (!data || typeof data !== "object" || !data.itemId) {
        throw makeRequestError("加购失败，请稍后重试", "BAD_RESPONSE");
      }
      var known = Boolean(state.cartIds[item.itemId]);
      state.cartIds[item.itemId] = safeString(data.itemId);
      state.cartIds[safeString(data.itemId)] = safeString(data.itemId);
      if (!known) state.cartCount += 1;
      updateCartBadges(state.cartCount);
      syncAllProductAddCartButtons();
      showToast(known ? "已在购物车" : "已加入购物车");
    }).catch(function (err) {
      showToast(friendlyErrorMessage(err, "加购失败，请稍后重试"));
    }).then(restore);
  }

  function renderMallGrid() {
    if (!dom.mallGrid) return;
    clearChildren(dom.mallGrid);
    var items = getFilteredMallItems();
    if (!items.length) {
      showMallEmpty();
      return;
    }
    var frag = document.createDocumentFragment();
    for (var i = 0; i < items.length; i += 1) {
      frag.appendChild(buildProductCard(items[i]));
    }
    if (dom.mallLoading) dom.mallLoading.hidden = true;
    if (dom.mallError) dom.mallError.hidden = true;
    if (dom.mallEmpty) dom.mallEmpty.hidden = true;
    dom.mallGrid.hidden = false;
    dom.mallGrid.setAttribute("aria-busy", "false");
    dom.mallGrid.appendChild(frag);
  }

  function selectMallTab(gender) {
    var next = (gender === "female" || gender === "male") ? gender : "all";
    if (state.filter === next) return;
    state.filter = next;
    updateMallTabs();
    if (!state.items.length) return;
    renderMallGrid();
  }

  function loadMallCatalog() {
    var seq = ++state.loadSeq;
    showMallLoading();
    loadCatalog().then(function (items) {
      if (seq !== state.loadSeq) return;
      state.items = items;
      updateMallCounts();
      updateMallTabs();
      refreshMallCoupons();
      if (!items.length) {
        showMallEmpty();
        return;
      }
      renderMallGrid();
    }).catch(function (err) {
      if (seq !== state.loadSeq) return;
      state.items = [];
      updateMallCounts();
      refreshMallCoupons();
      showMallError(err);
    });
  }

  /* 构造跳转 play.html 的链接：只透传白名单参数（mode/userId/ref/apiBase），杜绝旧 recommend/gender 串扰 */
  function buildPlayTryonHref(recommendIds, gender, options) {
    var parts = ["stay=1"];
    if (options && options.lowCartHint) {
      parts.push("lowCartHint=1");
    }
    var params = getUrlParams();
    var mode = carryMode();
    if (mode) parts.push("mode=" + encodeURIComponent(mode));
    var carryKeys = ["userId", "ref", "apiBase"];
    for (var i = 0; i < carryKeys.length; i += 1) {
      var key = carryKeys[i];
      var val = paramVal(params, key);
      if (val) parts.push(key + "=" + encodeURIComponent(val));
    }
    var cleanIds = safeString(recommendIds).replace(/\s+/g, "").replace(/[^A-Za-z0-9_,-]/g, "");
    if (cleanIds) parts.push("recommend=" + cleanIds);
    var cleanGender = safeString(gender).trim().toLowerCase();
    if (cleanGender === "male" || cleanGender === "female") {
      parts.push("gender=" + cleanGender);
    }
    return "play.html?" + parts.join("&");
  }

  /* OOTD 横幅模特卡：整卡与「试穿同款」同指 play.html?stay=1&recommend=<上装>,<下装>&gender=<男/女> */
  function wireOotdCards() {
    var cards = document.querySelectorAll(".ootd-card[data-recommend]");
    for (var i = 0; i < cards.length; i += 1) {
      var ids = safeString(cards[i].getAttribute("data-recommend")).replace(/\s+/g, "");
      if (!ids) continue;
      var gender = safeString(cards[i].getAttribute("data-gender")).trim().toLowerCase();
      cards[i].setAttribute("href", buildPlayTryonHref(ids, gender));
    }
  }

  /* H16/D4 OOTD 自绘滑轨：thumb 宽 = 可见/总长比例（最小 24px）。
     拖拽 thumb（pointer 事件换算 scrollLeft）、点击轨跳段、卡片原生触摸/滚轮滚动
     三通道同步；原生滚动条保持隐藏。无可滑行程时整轨隐藏。 */
  function wireOotdSlider() {
    var scroll = document.querySelector(".ootd-scroll");
    var track = $("ootd-slider");
    var thumb = $("ootd-slider-thumb");
    if (!scroll || !track || !thumb) return;

    var dragging = false;
    var dragPointerId = null;
    var dragStartX = 0;
    var dragStartScroll = 0;
    var dragTravel = 0;
    var dragMaxScroll = 0;

    function metrics() {
      var trackW = track.clientWidth;
      var maxScroll = Math.max(0, scroll.scrollWidth - scroll.clientWidth);
      var thumbW = maxScroll > 0
        ? Math.max(24, Math.round(trackW * scroll.clientWidth / scroll.scrollWidth))
        : trackW;
      if (thumbW > trackW) thumbW = trackW;
      return { trackW: trackW, maxScroll: maxScroll, thumbW: thumbW };
    }

    function syncThumb() {
      var m = metrics();
      thumb.style.width = m.thumbW + "px";
      var travel = Math.max(0, m.trackW - m.thumbW);
      var left = m.maxScroll > 0 ? travel * scroll.scrollLeft / m.maxScroll : 0;
      thumb.style.transform = "translateX(" + Math.round(left) + "px)";
      track.style.visibility = m.maxScroll > 0 ? "visible" : "hidden";
    }

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      dragPointerId = null;
      thumb.classList.remove("is-dragging");
    }

    on(scroll, "scroll", syncThumb);
    on(global, "resize", syncThumb);

    on(thumb, "pointerdown", function (event) {
      var m = metrics();
      if (m.maxScroll <= 0) return;
      dragging = true;
      dragPointerId = event.pointerId;
      dragStartX = event.clientX;
      dragStartScroll = scroll.scrollLeft;
      dragTravel = Math.max(1, m.trackW - m.thumbW);
      dragMaxScroll = m.maxScroll;
      thumb.classList.add("is-dragging");
      if (typeof thumb.setPointerCapture === "function") {
        try {
          thumb.setPointerCapture(event.pointerId);
        } catch (_err) {
          // 捕获失败不影响拖拽换算
        }
      }
      if (typeof event.preventDefault === "function") event.preventDefault();
    });

    on(thumb, "pointermove", function (event) {
      if (!dragging || event.pointerId !== dragPointerId) return;
      var delta = (event.clientX - dragStartX) / dragTravel * dragMaxScroll;
      var next = Math.min(dragMaxScroll, Math.max(0, dragStartScroll + delta));
      scroll.scrollLeft = Math.round(next);
      syncThumb();
      if (typeof event.preventDefault === "function") event.preventDefault();
    });

    on(thumb, "pointerup", endDrag);
    on(thumb, "pointercancel", endDrag);

    /* 点击轨跳段：按点击位置占轨宽比例换算目标 scrollLeft（thumb 自身按下已走拖拽通道） */
    on(track, "pointerdown", function (event) {
      if (event.target === thumb) return;
      var m = metrics();
      if (m.maxScroll <= 0) return;
      var rect = track.getBoundingClientRect();
      if (!rect.width) return;
      var ratio = (event.clientX - rect.left) / rect.width;
      ratio = Math.min(1, Math.max(0, ratio));
      scroll.scrollLeft = Math.round(ratio * m.maxScroll);
      syncThumb();
      if (typeof event.preventDefault === "function") event.preventDefault();
    });

    syncThumb();
    /* 图片加载可能改变 scrollWidth，load 后再同步一次 */
    on(global, "load", syncThumb);
  }

  /* ------------------------------------------------------------------------
     H23 OOTD 横幅：api 模式拉取穿搭广场今日人气榜，重建真实推荐卡
     ------------------------------------------------------------------------ */

  /* 预览图白名单与后端 requirePreviewImageUrl 对齐：assets/、/assets/、/runtime-assets/；
     内部空白/控制字符/反斜杠拒绝（与 plaza sanitizeImageUrl 同语义），其余来源一律跳过该卡 */
  function isPlazaPreviewUrlSafe(rawUrl) {
    var url = safeString(rawUrl).trim();
    if (/[\u0000-\u001F\u007F\s\\]/.test(url)) return false;
    return url.indexOf("assets/") === 0 || url.indexOf("/assets/") === 0 || url.indexOf("/runtime-assets/") === 0;
  }

  /* 单帖 -> 横幅卡：topId/bottomId 缺失或 NONE 的帖跳过（recommend 无意义）。
     徽标：隐藏限定优先 purple；其余 rank1 gold、rank n pink。 */
  function buildOotdPostCard(post, index) {
    if (!post || typeof post !== "object") return null;
    var topId = safeString(post.topId).trim();
    var bottomId = safeString(post.bottomId).trim();
    if (!topId || !bottomId || topId === "NONE" || bottomId === "NONE") return null;
    /* ID 白名单：防异常帖把 &/#/空白 注入 href 与 data-recommend（R3 P2） */
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(topId) || !/^[A-Za-z0-9_-]{1,32}$/.test(bottomId)) return null;
    var previewUrl = safeString(post.previewImageUrl).trim();
    if (!isPlazaPreviewUrlSafe(previewUrl)) return null;

    var rawRank = toFiniteNumber(post.rank);
    var rank = (rawRank !== null && rawRank >= 1) ? Math.floor(rawRank) : (index + 1);
    var postGender = safeString(post.gender).trim().toLowerCase() === "male" ? "male" : "female";
    var styleTitle = safeString(post.styleTitle).trim() || "穿搭广场搭配";
    var recommend = topId + "," + bottomId;

    var card = document.createElement("a");
    card.className = "ootd-card";
    card.setAttribute("data-recommend", recommend);
    card.setAttribute("data-gender", postGender);
    card.setAttribute("href", buildPlayTryonHref(recommend, postGender));
    card.setAttribute("aria-label", "人气第" + rank + "穿搭：" + styleTitle);

    var badge;
    if (rank === 1) {
      badge = createEl("span", "ootd-card-badge ootd-card-badge--gold", "👑 人气第1");
    } else {
      badge = createEl("span", "ootd-card-badge ootd-card-badge--pink", "🔥 人气第" + rank);
    }
    card.appendChild(badge);

    var media = createEl("span", "ootd-card-media");
    var img = document.createElement("img");
    img.className = "ootd-card-img";
    img.alt = styleTitle + " 穿搭预览";
    img.decoding = "async";
    /* 加载失败隐藏图片，保留卡面渐变底兜底 */
    img.onerror = function () {
      img.onerror = null;
      img.style.display = "none";
    };
    img.src = previewUrl;
    media.appendChild(img);
    card.appendChild(media);

    var btnRow = createEl("span", "ootd-card-btn-row");
    btnRow.appendChild(createEl("span", "ootd-card-btn", "试穿同款"));
    card.appendChild(btnRow);
    return card;
  }

  /* 按返回序重建 .ootd-scroll 内最多 4 张卡；有效卡为 0 时保留静态兜底不动。
     重建后重跑接线与滑轨：wireOotdSlider 度量实时读 DOM，re-init 自洽。 */
  function renderOotdPlazaCards(posts) {
    var scroll = document.querySelector(".ootd-scroll");
    if (!scroll) return;
    var cards = [];
    for (var i = 0; i < posts.length && cards.length < 4; i += 1) {
      var card = buildOotdPostCard(posts[i], i);
      if (card) cards.push(card);
    }
    if (!cards.length) return;
    clearChildren(scroll);
    var frag = document.createDocumentFragment();
    for (var j = 0; j < cards.length; j += 1) {
      frag.appendChild(cards[j]);
    }
    scroll.appendChild(frag);
    wireOotdCards();
    wireOotdSlider();
  }

  /* api 模式 init 目录加载后拉取今日人气榜（sort=hot 即人气序，响应顶层 {posts:[...]}）；
     mock/请求失败/posts 空/有效卡 0 → 保留 mall.html 静态 4 卡兜底 */
  function loadOotdPlazaPosts() {
    /* embed 背景层横幅被 CSS 整块隐藏，不发无谓请求（R3 P3） */
    if (!isApiMode() || isEmbedMode()) return;
    var url = "/api/plaza/posts?sort=hot&gender=all";
    if (state.userId) url += "&userId=" + encodeURIComponent(state.userId);
    fetchJson(url, { method: "GET" }).then(function (body) {
      var posts = (body && Array.isArray(body.posts)) ? body.posts : [];
      if (!posts.length) return;
      renderOotdPlazaCards(posts);
    }).catch(function () {
      // 失败静默保留静态兜底卡，不打扰目录主流程
    });
  }

  /* ------------------------------------------------------------------------
     轻量「我的卡券」抽屉（mall.html 底栏「卡券」）
     ------------------------------------------------------------------------ */

  function formatCouponTime(isoStr) {
    if (!isoStr) return "";
    var d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    function pad(n) {
      return n < 10 ? "0" + n : String(n);
    }
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function getMallCoupons() {
    var root = getOOTD();
    if (!root || !root.DataService || typeof root.DataService.getUserCoupons !== "function") {
      return [];
    }
    var act = typeof root.DataService.getActiveActivity === "function"
      ? root.DataService.getActiveActivity()
      : null;
    try {
      return root.DataService.getUserCoupons(act, state.userId) || [];
    } catch (_err) {
      return [];
    }
  }

  function buildCouponCardNode(coupon) {
    var isFreeShip = coupon.type === "free_shipping";
    var cardClass = "coupon-card"
      + (isFreeShip ? " coupon-card--freeship" : "")
      + (coupon.used ? " coupon-card--used" : "");
    var card = createEl("div", cardClass);

    var left = createEl("div", "coupon-card-left");
    if (isFreeShip) {
      left.appendChild(createEl("div", "coupon-card-value coupon-card-value--text", "免运费"));
      left.appendChild(createEl("div", "coupon-card-rule", "权益一次"));
    } else if (coupon.type === "coupon" && Number(coupon.value) > 0) {
      var valNum = Number(coupon.value);
      var valText = "$" + (valNum % 1 === 0 ? String(valNum) : valNum.toFixed(2));
      left.appendChild(createEl("div", "coupon-card-value", valText));
      var minNum = Number(coupon.minSpend) || 0;
      left.appendChild(createEl("div", "coupon-card-rule", minNum > 0 ? ("满$" + (minNum % 1 === 0 ? minNum : minNum.toFixed(2)) + "可用") : "无门槛"));
    } else {
      left.appendChild(createEl("div", "coupon-card-value coupon-card-value--text", "好礼"));
      left.appendChild(createEl("div", "coupon-card-rule", "大促权益"));
    }
    card.appendChild(left);

    var main = createEl("div", "coupon-card-main");
    var info = createEl("div", "coupon-card-info");
    info.appendChild(createEl("p", "coupon-card-name", coupon.name || "大促优惠券"));

    var metaParts = [];
    if (coupon.used) {
      if (coupon.usedOrderNo) metaParts.push("订单 " + coupon.usedOrderNo);
      var usedTime = formatCouponTime(coupon.usedAt);
      if (usedTime) metaParts.push(usedTime + " 核销");
    } else {
      var wonTime = formatCouponTime(coupon.wonAt);
      if (wonTime) metaParts.push(wonTime + " 领取");
      if (isFreeShip) metaParts.push("下单自动生效（演示）");
    }
    if (metaParts.length) {
      info.appendChild(createEl("p", "coupon-card-meta", metaParts.join(" · ")));
    }
    main.appendChild(info);

    if (coupon.used) {
      main.appendChild(createEl("span", "coupon-status-pill", "已使用"));
    } else if (isFreeShip) {
      var shipLink = createEl("a", "coupon-card-action", "去购物");
      shipLink.setAttribute("href", appendMode("cart.html"));
      main.appendChild(shipLink);
    } else {
      var useLink = createEl("a", "coupon-card-action", "去使用");
      useLink.setAttribute("href", appendMode("cart.html"));
      main.appendChild(useLink);
    }

    card.appendChild(main);
    return card;
  }

  function renderCouponSheet(coupons) {
    var list = Array.isArray(coupons) ? coupons : getMallCoupons();
    var avail = [];
    var used = [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].used) used.push(list[i]);
      else if (list[i]) avail.push(list[i]);
    }
    setText(dom.couponSheetSummary, avail.length + " 张可用");

    if (!avail.length && !used.length) {
      if (dom.couponSheetEmpty) dom.couponSheetEmpty.hidden = false;
      if (dom.couponAvailSection) dom.couponAvailSection.hidden = true;
      if (dom.couponUsedSection) dom.couponUsedSection.hidden = true;
      if (dom.couponSheetFooter) dom.couponSheetFooter.hidden = true;
      return;
    }

    if (dom.couponSheetEmpty) dom.couponSheetEmpty.hidden = true;
    if (dom.couponSheetFooter) dom.couponSheetFooter.hidden = false;

    if (dom.couponAvailSection && dom.couponAvailList) {
      clearChildren(dom.couponAvailList);
      if (avail.length) {
        var availFrag = document.createDocumentFragment();
        for (var a = 0; a < avail.length; a += 1) {
          availFrag.appendChild(buildCouponCardNode(avail[a]));
        }
        dom.couponAvailList.appendChild(availFrag);
        dom.couponAvailSection.hidden = false;
      } else {
        dom.couponAvailSection.hidden = true;
      }
    }

    if (dom.couponUsedSection && dom.couponUsedList) {
      clearChildren(dom.couponUsedList);
      if (used.length) {
        var usedFrag = document.createDocumentFragment();
        for (var u = 0; u < used.length; u += 1) {
          usedFrag.appendChild(buildCouponCardNode(used[u]));
        }
        dom.couponUsedList.appendChild(usedFrag);
        dom.couponUsedSection.hidden = false;
      } else {
        dom.couponUsedSection.hidden = true;
      }
    }
  }

  function refreshMallCoupons() {
    var coupons = getMallCoupons();
    var availCount = 0;
    for (var i = 0; i < coupons.length; i += 1) {
      if (coupons[i] && !coupons[i].used) availCount += 1;
    }
    if (dom.couponBadge) {
      dom.couponBadge.textContent = String(availCount);
      dom.couponBadge.hidden = availCount <= 0;
    }
    if (dom.couponTab) {
      dom.couponTab.setAttribute("aria-label", "我的卡券，" + availCount + " 张可用");
    }
    if (dom.couponSheetBackdrop && !dom.couponSheetBackdrop.hidden) {
      renderCouponSheet(coupons);
    }
  }

  function openCouponSheet() {
    if (!dom.couponSheetBackdrop) return;
    setLinkHref("coupon-empty-go-play", buildPlayTryonHref("", ""));
    setLinkHref("coupon-footer-go-play", buildPlayTryonHref("", ""));
    renderCouponSheet(getMallCoupons());
    dom.couponSheetBackdrop.hidden = false;
    if (dom.couponTab) dom.couponTab.setAttribute("aria-expanded", "true");
    if (dom.couponSheetClose && typeof dom.couponSheetClose.focus === "function") {
      dom.couponSheetClose.focus();
    }
  }

  function closeCouponSheet() {
    if (!dom.couponSheetBackdrop || dom.couponSheetBackdrop.hidden) return;
    dom.couponSheetBackdrop.hidden = true;
    if (dom.couponTab) {
      dom.couponTab.setAttribute("aria-expanded", "false");
      if (typeof dom.couponTab.focus === "function") {
        dom.couponTab.focus();
      }
    }
  }

  function cacheMallDom() {
    dom.topBackBtn = $("top-back-btn");
    dom.searchInput = $("mall-search-input");
    dom.searchBtn = $("mall-search-btn");
    dom.mallGrid = $("mall-grid");
    dom.mallLoading = $("mall-loading");
    dom.skeletonGrid = $("skeleton-grid");
    dom.mallError = $("mall-error");
    dom.mallErrorMsg = $("mall-error-msg");
    dom.mallRetryBtn = $("mall-retry-btn");
    dom.mallErrorBack = $("mall-error-back");
    dom.mallEmpty = $("mall-empty");
    dom.mallEmptyTitle = dom.mallEmpty ? dom.mallEmpty.querySelector(".state-title") : null;
    dom.mallEmptyDesc = dom.mallEmpty ? dom.mallEmpty.querySelector(".state-desc") : null;
    dom.mallEmptyReset = $("mall-empty-reset");
    dom.categoryTabs = document.querySelectorAll(".category-tab");
    dom.couponTab = $("mall-coupon-tab");
    dom.couponBadge = $("mall-coupon-badge");
    dom.couponSheetBackdrop = $("coupon-sheet-backdrop");
    dom.couponSheetClose = $("btn-close-coupon-sheet");
    dom.couponSheetSummary = $("coupon-sheet-summary");
    dom.couponSheetEmpty = $("coupon-sheet-empty");
    dom.couponEmptyGoPlay = $("coupon-empty-go-play");
    dom.couponAvailSection = $("coupon-avail-section");
    dom.couponAvailList = $("coupon-avail-list");
    dom.couponUsedSection = $("coupon-used-section");
    dom.couponUsedList = $("coupon-used-list");
    dom.couponSheetFooter = $("coupon-sheet-footer");
    dom.couponFooterGoPlay = $("coupon-footer-go-play");
  }

  function applyMallSearch() {
    var next = dom.searchInput ? safeString(dom.searchInput.value) : "";
    state.searchQuery = next;
    if (!state.items.length) return;
    renderMallGrid();
  }

  function initMallPage() {
    markEntryMallSeen();
    cacheMallDom();
    state.userId = getUserId(getUrlParams());
    // 底栏「虚拟试穿」与横幅「我也配一套」均进入 play.html?stay=1&lowCartHint=1（仅透传白名单参数）
    setLinkHref("mall-cart-tab", appendMode("cart.html"));
    setLinkHref("mall-error-back", buildPlayTryonHref("", ""));
    setLinkHref("mall-tryon-tab", buildPlayTryonHref("", "", { lowCartHint: true }));
    setLinkHref("ootd-game-link", buildPlayTryonHref("", "", { lowCartHint: true }));
    setLinkHref("coupon-empty-go-play", buildPlayTryonHref("", ""));
    setLinkHref("coupon-footer-go-play", buildPlayTryonHref("", ""));
    wireOotdCards();
    wireOotdSlider();
    bindBackButton(dom.topBackBtn);

    if (dom.couponTab) {
      on(dom.couponTab, "click", openCouponSheet);
    }
    if (dom.couponSheetClose) {
      on(dom.couponSheetClose, "click", closeCouponSheet);
    }
    if (dom.couponSheetBackdrop) {
      on(dom.couponSheetBackdrop, "click", function (event) {
        if (event && event.target === dom.couponSheetBackdrop) {
          closeCouponSheet();
        }
      });
    }
    on(document, "keydown", function (event) {
      if (event && event.key === "Escape" && dom.couponSheetBackdrop && !dom.couponSheetBackdrop.hidden) {
        closeCouponSheet();
      }
    });
    on(global, "pageshow", function () {
      refreshMallCoupons();
    });
    on(document, "visibilitychange", function () {
      if (!document.hidden) refreshMallCoupons();
    });
    on(global, "storage", function () {
      refreshMallCoupons();
    });

    if (dom.searchInput) {
      on(dom.searchInput, "input", applyMallSearch);
      on(dom.searchInput, "search", applyMallSearch);
      on(dom.searchInput, "keydown", function (event) {
        if (event && event.key === "Enter") {
          if (typeof event.preventDefault === "function") event.preventDefault();
          applyMallSearch();
        }
      });
    }
    if (dom.searchBtn) {
      on(dom.searchBtn, "click", function () {
        if (dom.searchInput && typeof dom.searchInput.focus === "function") {
          dom.searchInput.focus();
        }
        applyMallSearch();
      });
    }

    for (var i = 0; i < dom.categoryTabs.length; i += 1) {
      (function (tab) {
        on(tab, "click", function () {
          selectMallTab(tab.getAttribute("data-gender") || "all");
        });
      })(dom.categoryTabs[i]);
    }

    on(dom.mallRetryBtn, "click", function () {
      loadMallCatalog();
    });
    on(dom.mallEmptyReset, "click", function () {
      state.filter = "all";
      state.searchQuery = "";
      if (dom.searchInput) dom.searchInput.value = "";
      updateMallTabs();
      renderMallGrid();
    });

    renderMallSkeletons();
    updateMallTabs();
    refreshMallCoupons();
    state.badgePromise = refreshCartBadge();
    loadMallCatalog();
    // H23：目录加载发起后拉取广场人气榜重建横幅卡（仅 api 模式，失败保留静态卡）
    loadOotdPlazaPosts();
  }

  /* ------------------------------------------------------------------------
     详情页 item.html
     ------------------------------------------------------------------------ */

  function showItemLoading() {
    if (dom.itemLoading) dom.itemLoading.hidden = false;
    if (dom.itemError) dom.itemError.hidden = true;
    if (dom.itemContent) dom.itemContent.hidden = true;
    if (dom.itemActionBar) dom.itemActionBar.hidden = true;
  }

  function showItemError(title, message, canRetry) {
    if (dom.itemLoading) dom.itemLoading.hidden = true;
    if (dom.itemContent) dom.itemContent.hidden = true;
    if (dom.itemActionBar) dom.itemActionBar.hidden = true;
    if (dom.itemError) dom.itemError.hidden = false;
    setText(dom.itemErrorTitle, title || "商品暂时无法展示");
    setText(dom.itemErrorMsg, message || "网络开小差了，请稍后重试。");
    if (dom.itemRetryBtn) dom.itemRetryBtn.hidden = !canRetry;
  }

  function buildThumbRow(item) {
    if (!dom.itemThumbRow) return;
    clearChildren(dom.itemThumbRow);
    for (var i = 0; i < 4; i += 1) {
      var cell = createEl("div", "item-thumb-item" + (i === 0 ? " is-active" : ""));
      var img = document.createElement("img");
      img.alt = "";
      img.decoding = "async";
      setImgWithFallback(img, item.thumbUrl, item);
      cell.appendChild(img);
      dom.itemThumbRow.appendChild(cell);
    }
  }

  function renderItem(item) {
    state.item = item;
    if (dom.itemLoading) dom.itemLoading.hidden = true;
    if (dom.itemError) dom.itemError.hidden = true;
    if (dom.itemContent) dom.itemContent.hidden = false;
    if (dom.itemActionBar) dom.itemActionBar.hidden = false;

    try {
      document.title = item.nameZh + " · 商品详情";
    } catch (_err) {
      // Ignore title errors
    }

    if (dom.itemHeroImg) {
      dom.itemHeroImg.alt = item.nameZh + " 商品图";
      setImgWithFallback(dom.itemHeroImg, item.thumbUrl, item);
    }
    buildThumbRow(item);

    setText(dom.itemPriceNow, formatUsd(item.priceUsd));
    var showOrig = roundUsd(item.origPriceUsd) > roundUsd(item.priceUsd);
    if (dom.itemPriceOrig) {
      if (showOrig) {
        dom.itemPriceOrig.textContent = formatUsd(item.origPriceUsd);
        dom.itemPriceOrig.hidden = false;
      } else {
        dom.itemPriceOrig.textContent = "";
        dom.itemPriceOrig.hidden = true;
      }
    }
    setText(dom.itemSales, demoSalesText(item.itemId));
    setText(dom.itemTitle, item.nameZh);

    if (dom.itemTags) {
      clearChildren(dom.itemTags);
      dom.itemTags.appendChild(createEl("span", "tag-chip", "正品险"));
      dom.itemTags.appendChild(createEl("span", "tag-chip", "7天无理由"));
    }

    if (!isApiMode() && dom.itemMockGuide) {
      dom.itemMockGuide.hidden = false;
    }
  }

  function loadItemDetail() {
    var seq = ++state.itemLoadSeq;
    showItemLoading();
    loadCatalog().then(function (items) {
      if (seq !== state.itemLoadSeq) return;
      var found = null;
      for (var i = 0; i < items.length; i += 1) {
        if (items[i].itemId === state.itemId) {
          found = items[i];
          break;
        }
      }
      if (!found) {
        showItemError("商品不存在或已下架", "该商品未上架，请返回商城挑选其他单品。", false);
        return;
      }
      renderItem(found);
    }).catch(function (err) {
      if (seq !== state.itemLoadSeq) return;
      showItemError("商品加载失败", friendlyErrorMessage(err, "网络开小差了，请稍后重试。"), true);
    });
  }

  function handleAddCart() {
    var item = state.item;
    if (!item) return;
    if (!isApiMode()) {
      if (dom.itemMockGuide) {
        dom.itemMockGuide.hidden = false;
        try {
          dom.itemMockGuide.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch (_err) {
          // Ignore scroll errors
        }
      }
      showToast("请用 mode=api 连接后端演示");
      return;
    }
    if (state.adding) return;
    state.adding = true;
    var btn = dom.btnAddCart;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "加入中…";
    }

    var waitBadge = state.badgePromise ? Promise.resolve(state.badgePromise).catch(function () {}) : Promise.resolve();
    waitBadge.then(function () {
      var wasKnown = Boolean(state.cartIds[item.itemId]);
      return fetchJson("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ itemId: item.itemId })
      }).then(function (data) {
        if (!data || typeof data !== "object" || !data.itemId) {
          throw makeRequestError("加购失败，请稍后重试", "BAD_RESPONSE");
        }
        var cartHref = appendMode("cart.html");
        if (wasKnown) {
          showToast("已在购物车", { label: "去购物车", href: cartHref });
        } else {
          state.cartIds[item.itemId] = safeString(data.itemId);
          state.cartIds[safeString(data.itemId)] = safeString(data.itemId);
          state.cartCount += 1;
          updateCartBadges(state.cartCount);
          showToast("已加入购物车", { label: "去购物车", href: cartHref });
        }
      });
    }).catch(function (err) {
      showToast(friendlyErrorMessage(err, "加购失败，请稍后重试"));
    }).then(function () {
      state.adding = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "加入购物车";
      }
    });
  }

  function handleBuyNow() {
    var item = state.item;
    if (!item) return;
    var url = appendMode("pay.html?items=" + encodeURIComponent(item.itemId) + "&from=detail");
    try {
      global.location.href = url;
    } catch (_err) {
      // Ignore navigation errors
    }
  }

  function cacheItemDom() {
    dom.topBackBtn = $("top-back-btn");
    dom.topCartLink = $("top-cart-link");
    dom.itemLoading = $("item-loading");
    dom.itemError = $("item-error");
    dom.itemErrorTitle = $("item-error-title");
    dom.itemErrorMsg = $("item-error-msg");
    dom.itemRetryBtn = $("item-retry-btn");
    dom.itemErrorBack = $("item-error-back");
    dom.itemContent = $("item-content");
    dom.itemHeroImg = $("item-hero-img");
    dom.itemThumbRow = $("item-thumb-row");
    dom.itemPriceNow = $("item-price-now");
    dom.itemPriceOrig = $("item-price-orig");
    dom.itemSales = $("item-sales");
    dom.itemTitle = $("item-title");
    dom.itemTags = $("item-tags");
    dom.itemMockGuide = $("item-mock-guide");
    dom.itemMockGuideLink = $("item-mock-guide-link");
    dom.itemActionBar = $("item-action-bar");
    dom.btnAddCart = $("btn-add-cart");
    dom.btnBuyNow = $("btn-buy-now");
    dom.btnDetailShop = $("btn-detail-shop");
    dom.btnDetailService = $("btn-detail-service");
    dom.detailCartLink = $("detail-cart-link");
    dom.decoButtons = document.querySelectorAll("[data-deco]");
  }

  function initItemPage() {
    cacheItemDom();
    var params = getUrlParams();
    state.userId = getUserId(params);
    state.itemId = paramVal(params, "id");

    setLinkHref("top-cart-link", appendMode("cart.html"));
    setLinkHref("detail-cart-link", appendMode("cart.html"));
    setLinkHref("item-error-back", appendMode("mall.html"));
    setLinkHref("item-mock-guide-link", appendMode("mall.html"));
    bindBackButton(dom.topBackBtn);

    on(dom.itemRetryBtn, "click", function () {
      loadItemDetail();
    });
    on(dom.btnAddCart, "click", handleAddCart);
    on(dom.btnBuyNow, "click", handleBuyNow);

    // 店铺 / 客服 = 禁用装饰按钮：仅 toast「演示装饰」（D12）
    on(dom.btnDetailShop, "click", function () {
      showToast("演示装饰");
    });
    on(dom.btnDetailService, "click", function () {
      showToast("演示装饰");
    });

    for (var i = 0; i < dom.decoButtons.length; i += 1) {
      (function (btn) {
        on(btn, "click", function () {
          showToast("演示装饰");
        });
      })(dom.decoButtons[i]);
    }

    state.badgePromise = refreshCartBadge();

    if (!state.itemId) {
      showItemError("缺少商品 ID", "请从商城商品列表进入商品详情。", false);
      return;
    }
    loadItemDetail();
  }

  /* ------------------------------------------------------------------------
     初始化
     ------------------------------------------------------------------------ */

  function init() {
    try {
      state.isEmbed = isEmbedMode();
      if (state.isEmbed && document.body) {
        document.body.classList.add("is-embed");
      }
      markEntryMallSeen();
      var page = document.body ? (document.body.getAttribute("data-page") || "") : "";
      if (page === "mall" || $("mall-main")) {
        initMallPage();
      } else if (page === "item" || $("item-main")) {
        initItemPage();
      }
    } catch (err) {
      var errorNode = $("mall-error") || $("item-error");
      if (errorNode) errorNode.hidden = false;
      var msgNode = $("mall-error-msg") || $("item-error-msg");
      if (msgNode) msgNode.textContent = "页面初始化遇到异常，请刷新页面或返回重试。";
    }
  }

  global.MallApp = { init: init };

  if (typeof document !== "undefined") {
    if (document.readyState === "complete") {
      init();
    } else {
      document.addEventListener("DOMContentLoaded", init);
    }
  }
})(typeof window !== "undefined" ? window : this);

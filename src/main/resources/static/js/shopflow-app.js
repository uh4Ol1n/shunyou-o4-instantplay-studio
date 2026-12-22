(function (global) {
  "use strict";

  var REQUEST_TIMEOUT_MS = 8000;
  var TOAST_DURATION_MS = 3200;
  // 前端结算护栏：单次结算最多 50 件（与后端护栏一致）
  var MAX_CHECKOUT_ITEMS = 50;
  var DEMO_PAY_DELAY_MS = 800;
  var SVG_NS = "http" + "://www.w3.org/2000/svg";

  var cartState = {
    items: [],
    maxItems: null,
    selectedIds: [],
    loadSeq: 0,
    removingId: "",
    userId: "",
    catalogLookup: {}
  };

  var payState = {
    itemIds: [],
    from: "",
    urlCoupon: "",
    coupon: null,
    couponInstanceId: null,
    userManuallyClearedCoupon: false,
    availableCoupons: [],
    couponListOpen: false,
    activity: null,
    userId: "",
    checkoutResult: null,
    payItems: [],
    catalogLookup: {},
    catalogAdapterLookup: {},
    catalogList: [],
    checkoutSeq: 0,
    paying: false,
    paid: false
  };

  var cartDom = {};
  var payDom = {};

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

  function formatPct(value) {
    var num = toFiniteNumber(value);
    if (num === null) num = 0;
    return String(Math.round(num * 10) / 10);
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
    var fb = fallback || "操作失败，请稍后重试。";
    if (!err) return fb;
    if (err.code === "TIMEOUT") return "请求超时了，请检查网络后重试。";
    if (err.code === "NETWORK_ERROR" || err.code === "NO_FETCH") return "网络连接失败，请确认网络正常后重试。";
    if (typeof err.status === "number" && err.status >= 500) return "服务器开小差了，请稍后重试。";
    var msg = safeString(err.message).trim();
    if (msg && msg.length <= 80 && /[\u4e00-\u9fa5]/.test(msg)) return msg;
    return fb;
  }

  /* ------------------------------------------------------------------------
     Toast（最多 3 条，3200ms 自动消失）
     ------------------------------------------------------------------------ */

  function showToast(message) {
    var region = $("toast-region");
    if (!region) return;
    var text = safeString(message).trim();
    if (!text) return;

    var toast = createEl("div", "toast");
    toast.appendChild(createEl("span", "toast-text", text));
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
     目录工具：loadActivity -> adaptH5Config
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
    if (price === null) price = null;
    if (orig === null) orig = price;
    if (price !== null && orig !== null && orig < price) orig = price;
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

  function buildAdapterCatalogLookup(cfg) {
    var lookup = {};
    var list = extractTryonItems(cfg);
    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];
      if (item && item.itemId && !hasOwn(lookup, item.itemId)) {
        lookup[item.itemId] = item;
      }
    }
    return lookup;
  }

  function loadAdapterCatalogLookup() {
    var root = getOOTD();
    if (!root || !root.DataService || !root.H5ConfigAdapter || typeof root.DataService.loadActivity !== "function") {
      return Promise.resolve({});
    }
    return root.DataService.loadActivity().then(function (res) {
      if (!res || !res.ok || !res.activity) {
        return {};
      }
      var fallback = (root.MockData && Array.isArray(root.MockData.CATALOG_ITEMS))
        ? root.MockData.CATALOG_ITEMS
        : [];
      var cfg = root.H5ConfigAdapter.adaptH5Config(res.activity.h5_config, fallback);
      return buildAdapterCatalogLookup(cfg);
    }).catch(function () {
      return {};
    });
  }

  function applyAdapterDisplayFields(item, lookup) {
    var id = safeString(item && item.itemId).trim();
    var adapterItem = id && lookup && hasOwn(lookup, id) ? lookup[id] : null;
    if (!adapterItem) return item;
    var merged = {};
    for (var key in item) {
      if (hasOwn(item, key)) merged[key] = item[key];
    }
    if (adapterItem.nameZh) merged.nameZh = adapterItem.nameZh;
    var adapterPrice = toFiniteNumber(adapterItem.priceUsd);
    if (adapterPrice !== null) merged.priceUsd = adapterPrice;
    var adapterOrig = toFiniteNumber(adapterItem.origPriceUsd);
    if (adapterOrig !== null) merged.origPriceUsd = adapterOrig;
    if (adapterItem.thumbUrl) merged.thumbUrl = adapterItem.thumbUrl;
    return merged;
  }

  function applyAdapterDisplayFieldsToItems(items, lookup) {
    var out = [];
    for (var i = 0; i < items.length; i += 1) {
      out.push(applyAdapterDisplayFields(items[i], lookup));
    }
    return out;
  }

  function buildPayCatalog(cfg) {
    var lookup = {};
    function addItem(raw, genderHint) {
      if (!raw || typeof raw !== "object") return;
      var id = safeString(raw.itemId || raw.item_id).trim();
      if (!id || lookup[id]) return;
      lookup[id] = cloneCatalogItem(raw, genderHint || "");
    }

    var tryonList = extractTryonItems(cfg);
    for (var i = 0; i < tryonList.length; i += 1) {
      addItem(tryonList[i], tryonList[i].gender);
    }

    var mapNames = ["femaleItemsById", "maleItemsById", "itemsById"];
    for (var m = 0; m < mapNames.length; m += 1) {
      var map = cfg && cfg[mapNames[m]];
      if (!map || typeof map !== "object") continue;
      var keys = Object.keys(map);
      for (var k = 0; k < keys.length; k += 1) {
        var genderHint = "";
        if (mapNames[m] === "femaleItemsById") genderHint = "female";
        else if (mapNames[m] === "maleItemsById") genderHint = "male";
        addItem(map[keys[k]], genderHint);
      }
    }

    if (cfg && Array.isArray(cfg.featuredItems)) {
      for (var f = 0; f < cfg.featuredItems.length; f += 1) {
        addItem(cfg.featuredItems[f], "");
      }
    }

    var root = getOOTD();
    var rawList = [];
    if (root && root.MockData) {
      if (Array.isArray(root.MockData.CATALOG_ITEMS)) {
        rawList = rawList.concat(root.MockData.CATALOG_ITEMS);
      }
      if (Array.isArray(root.MockData.SUPPLEMENTAL_ITEMS)) {
        rawList = rawList.concat(root.MockData.SUPPLEMENTAL_ITEMS);
      }
    }
    for (var r = 0; r < rawList.length; r += 1) {
      var rawItem = rawList[r];
      var rid = safeString(rawItem && (rawItem.itemId || rawItem.item_id)).trim();
      if (!rid || lookup[rid]) continue;
      var norm = rawItem;
      if (root && root.H5ConfigAdapter && typeof root.H5ConfigAdapter.normalizeItem === "function") {
        try {
          norm = root.H5ConfigAdapter.normalizeItem(rawItem);
        } catch (_e) {
          norm = rawItem;
        }
      }
      var cat = safeString(norm && norm.category);
      var gender = "";
      if (cat.indexOf("男") !== -1) gender = "male";
      else if (cat.indexOf("女") !== -1) gender = "female";
      addItem(norm, gender);
    }

    return { list: tryonList, lookup: lookup };
  }

  function loadPayCatalog() {
    var root = getOOTD();
    if (!root || !root.DataService || !root.H5ConfigAdapter || typeof root.DataService.loadActivity !== "function") {
      return Promise.resolve({ list: [], lookup: {}, adapterLookup: {} });
    }
    return root.DataService.loadActivity().then(function (res) {
      if (!res || !res.ok || !res.activity) {
        throw makeRequestError((res && res.message) || "目录加载失败", "CATALOG_LOAD_FAILED", res && res.status);
      }
      var fallback = (root.MockData && Array.isArray(root.MockData.CATALOG_ITEMS))
        ? root.MockData.CATALOG_ITEMS
        : [];
      var cfg = root.H5ConfigAdapter.adaptH5Config(res.activity.h5_config, fallback);
      var catalog = buildPayCatalog(cfg);
      return {
        activity: res.activity,
        list: catalog.list,
        lookup: catalog.lookup,
        adapterLookup: buildAdapterCatalogLookup(cfg)
      };
    }).catch(function () {
      // 目录只用于展示逐件商品卡；失败时不阻断演示订单明细
      return { activity: null, list: [], lookup: {}, adapterLookup: {} };
    });
  }

  function resolveColorName(item) {
    if (!item) return "经典色";
    var color = safeString(item.color).trim();
    if (color) return color;
    var hex = safeString(item.colorHex).trim().toUpperCase();
    if (hex) {
      var root = getOOTD();
      var adapter = root && root.H5ConfigAdapter;
      var map = (adapter && adapter.COLOR_MAP) || {};
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i += 1) {
        if (map[keys[i]] && safeString(map[keys[i]].colorHex).toUpperCase() === hex) {
          return keys[i];
        }
      }
    }
    return "经典色";
  }

  /* ------------------------------------------------------------------------
     顶栏返回 & 购物车角标
     ------------------------------------------------------------------------ */

  function bindBackButton(button) {
    on(button, "click", function () {
      var fallback = appendMode("play.html");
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

  function updateTopCartBadge(count) {
    var n = Math.max(0, Math.floor(Number(count) || 0));
    // 购物车页已移除顶部购物车图标：节点不存在时跳过刷新，不抛错
    var badge = $("top-cart-badge");
    if (badge) badge.textContent = String(n);
    var link = $("top-cart-link");
    if (link) link.setAttribute("aria-label", "购物车，共 " + n + " 件");
  }

  function refreshTopCartBadge() {
    if (!isApiMode()) {
      updateTopCartBadge(0);
      return Promise.resolve(0);
    }
    return fetchJson("/api/cart/items?gender=all", { method: "GET" }).then(function (data) {
      var items = data && Array.isArray(data.items) ? data.items : [];
      updateTopCartBadge(items.length);
      return items.length;
    }).catch(function () {
      return null;
    });
  }

  /* ========================================================================
     购物车页 cart.html
     ======================================================================== */

  function sourceLabel(item) {
    var src = safeString(item && item.source).trim().toLowerCase();
    if (src === "mall") return "商城加购";
    if (src === "egg") return "彩蛋款";
    if (src === "builtin") return "内置款";
    if (src === "import") return "导入款";
    if (item && item.isEasterEgg) return "彩蛋款";
    if (item && item.custom) return "自定义";
    return "购物车";
  }

  function genderLabel(value) {
    var g = safeString(value).trim().toLowerCase();
    if (g === "female") return "女装";
    if (g === "male") return "男装";
    return "服饰";
  }

  function getCartItemIds(items) {
    var ids = [];
    var seen = {};
    for (var i = 0; i < items.length; i += 1) {
      var id = safeString(items[i] && items[i].itemId).trim();
      if (id && !seen[id]) {
        seen[id] = true;
        ids.push(id);
      }
    }
    return ids;
  }

  function filterSelectedIds(selected, items) {
    var valid = {};
    for (var i = 0; i < items.length; i += 1) {
      var id = safeString(items[i] && items[i].itemId).trim();
      if (id) valid[id] = true;
    }
    // 仅过滤失效与重复项，不做件数截断（件数护栏在结算入口拦截）
    var out = [];
    for (var j = 0; j < selected.length; j += 1) {
      if (valid[selected[j]] && out.indexOf(selected[j]) === -1) out.push(selected[j]);
    }
    return out;
  }

  function updateCartTitle(count) {
    setText(cartDom.cartTitle, "我的购物车(" + Math.max(0, Math.floor(Number(count) || 0)) + ")");
  }

  function showCartLoading() {
    if (cartDom.cartLoading) cartDom.cartLoading.hidden = false;
    if (cartDom.cartGuide) cartDom.cartGuide.hidden = true;
    if (cartDom.cartError) cartDom.cartError.hidden = true;
    if (cartDom.cartEmpty) cartDom.cartEmpty.hidden = true;
    if (cartDom.cartList) {
      cartDom.cartList.hidden = true;
      cartDom.cartList.setAttribute("aria-busy", "true");
    }
    if (cartDom.cartBottomBar) cartDom.cartBottomBar.hidden = true;
  }

  function showCartGuide() {
    if (cartDom.cartLoading) cartDom.cartLoading.hidden = true;
    if (cartDom.cartError) cartDom.cartError.hidden = true;
    if (cartDom.cartEmpty) cartDom.cartEmpty.hidden = true;
    if (cartDom.cartList) {
      cartDom.cartList.hidden = true;
      cartDom.cartList.setAttribute("aria-busy", "false");
    }
    if (cartDom.cartBottomBar) cartDom.cartBottomBar.hidden = true;
    if (cartDom.cartGuide) cartDom.cartGuide.hidden = false;
    updateCartTitle(0);
    updateTopCartBadge(0);
  }

  function showCartError(err) {
    if (cartDom.cartLoading) cartDom.cartLoading.hidden = true;
    if (cartDom.cartGuide) cartDom.cartGuide.hidden = true;
    if (cartDom.cartEmpty) cartDom.cartEmpty.hidden = true;
    if (cartDom.cartList) {
      cartDom.cartList.hidden = true;
      cartDom.cartList.setAttribute("aria-busy", "false");
    }
    if (cartDom.cartBottomBar) cartDom.cartBottomBar.hidden = true;
    if (cartDom.cartError) cartDom.cartError.hidden = false;
    setText(cartDom.cartErrorMsg, friendlyErrorMessage(err, "购物车加载失败，请稍后重试。"));
  }

  function showCartEmpty() {
    if (cartDom.cartLoading) cartDom.cartLoading.hidden = true;
    if (cartDom.cartGuide) cartDom.cartGuide.hidden = true;
    if (cartDom.cartError) cartDom.cartError.hidden = true;
    if (cartDom.cartList) {
      cartDom.cartList.hidden = true;
      cartDom.cartList.setAttribute("aria-busy", "false");
    }
    clearChildren(cartDom.cartList);
    if (cartDom.cartBottomBar) cartDom.cartBottomBar.hidden = true;
    if (cartDom.cartEmpty) cartDom.cartEmpty.hidden = false;
    updateCartTitle(0);
    updateTopCartBadge(0);
  }

  function buildCartRow(item) {
    var itemId = safeString(item && item.itemId).trim();
    var name = safeString(item && item.nameZh).trim() || itemId || "时尚单品";
    var price = roundUsd(item && item.priceUsd);
    var origPrice = toFiniteNumber(item && item.origPriceUsd);

    var row = createEl("div", "cart-row");
    row.setAttribute("role", "listitem");
    row.setAttribute("data-item-id", itemId);

    var checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "cart-check";
    checkbox.setAttribute("data-item-id", itemId);
    checkbox.checked = cartState.selectedIds.indexOf(itemId) !== -1;
    checkbox.setAttribute("aria-label", "选择 " + name);
    on(checkbox, "change", function () {
      handleCartToggle(itemId, checkbox.checked, checkbox);
    });
    row.appendChild(checkbox);

    var thumbWrap = createEl("div", "goods-img cart-thumb");
    var img = document.createElement("img");
    img.alt = name;
    img.decoding = "async";
    setImgWithFallback(img, item && item.thumbUrl, {
      nameZh: name,
      colorHex: safeString(item && item.colorHex),
      itemId: itemId
    });
    thumbWrap.appendChild(img);
    row.appendChild(thumbWrap);

    var info = createEl("div", "cart-info");
    info.appendChild(createEl("p", "cart-name", name));

    var badges = createEl("div", "cart-badges");
    badges.appendChild(createEl("span", "cart-badge-chip cart-badge-chip--gender", genderLabel(item && item.gender)));
    badges.appendChild(createEl("span", "cart-badge-chip", sourceLabel(item)));
    info.appendChild(badges);

    var priceRow = createEl("div", "cart-price-row");
    priceRow.appendChild(createEl("span", "cart-price", formatUsd(price)));
    if (origPrice !== null && roundUsd(origPrice) > price) {
      priceRow.appendChild(createEl("span", "cart-orig", formatUsd(origPrice)));
    }
    priceRow.appendChild(createEl("span", "cart-qty", "×1"));
    info.appendChild(priceRow);
    row.appendChild(info);

    var side = createEl("div", "cart-side");
    var removeBtn = createEl("button", "cart-remove", "移除");
    removeBtn.type = "button";
    removeBtn.setAttribute("data-remove-id", itemId);
    removeBtn.setAttribute("aria-label", "移除 " + name);
    if (cartState.removingId === itemId) {
      removeBtn.disabled = true;
      removeBtn.textContent = "移除中…";
    }
    on(removeBtn, "click", function () {
      handleCartRemove(itemId, name, removeBtn);
    });
    side.appendChild(removeBtn);
    row.appendChild(side);

    return row;
  }

  function syncRowCheckboxes() {
    var checks = document.querySelectorAll(".cart-check");
    for (var i = 0; i < checks.length; i += 1) {
      var cb = checks[i];
      var id = cb.getAttribute("data-item-id") || "";
      cb.checked = id !== "" && cartState.selectedIds.indexOf(id) !== -1;
    }
  }

  function buildCartTryonUrl() {
    var params = getUrlParams();
    var parts = ["stay=1", "lowCartHint=1"];
    var mode = carryMode();
    if (mode) parts.push("mode=" + encodeURIComponent(mode));
    var carryKeys = ["userId", "ref", "apiBase"];
    for (var i = 0; i < carryKeys.length; i += 1) {
      var key = carryKeys[i];
      var val = paramVal(params, key);
      if (val) parts.push(key + "=" + encodeURIComponent(val));
    }

    var itemMap = {};
    for (var j = 0; j < cartState.items.length; j += 1) {
      var it = cartState.items[j];
      var id = safeString(it && it.itemId).trim();
      if (id) itemMap[id] = it;
    }

    var selected = [];
    for (var k = 0; k < cartState.selectedIds.length; k += 1) {
      var sid = cartState.selectedIds[k];
      if (hasOwn(itemMap, sid)) selected.push(itemMap[sid]);
    }

    var recCount = 0;
    if (selected.length >= 1 && selected.length <= 2) {
      var gender = "";
      var topId = "";
      var bottomId = "";
      var valid = true;
      for (var s = 0; s < selected.length; s += 1) {
        var entry = selected[s];
        var itemId = safeString(entry && entry.itemId).trim();
        var itemGender = safeString(entry && entry.gender).trim().toLowerCase();
        var itemSlot = safeString(entry && entry.slot).trim().toLowerCase();
        if (!itemId || !/^[A-Za-z0-9_-]{1,32}$/.test(itemId)) {
          valid = false;
          break;
        }
        if (itemGender !== "female" && itemGender !== "male") {
          valid = false;
          break;
        }
        if (!gender) gender = itemGender;
        else if (gender !== itemGender) {
          valid = false;
          break;
        }
        if (itemSlot === "top" || itemSlot === "outer" || itemSlot === "outerwear") {
          if (topId) {
            valid = false;
            break;
          }
          topId = itemId;
        } else if (itemSlot === "bottom") {
          if (bottomId) {
            valid = false;
            break;
          }
          bottomId = itemId;
        } else {
          valid = false;
          break;
        }
      }
      if (valid && gender && (topId || bottomId)) {
        var recIds = [];
        if (topId) recIds.push(topId);
        if (bottomId) recIds.push(bottomId);
        recCount = recIds.length;
        parts.push("recommend=" + recIds.join(","));
        parts.push("gender=" + gender);
      }
    }

    return {
      href: "play.html?" + parts.join("&"),
      count: recCount
    };
  }

  function syncCartTryonLink() {
    var btn = cartDom.cartTryonBtn || $("cart-tryon-btn");
    if (!btn) return;
    var info = buildCartTryonUrl();
    btn.setAttribute("href", info.href);
    btn.setAttribute("aria-label", info.count > 0 ? ("去试穿已选 " + info.count + " 件单品") : "前往虚拟试穿");
  }

  function syncCartBottomUI() {
    if (!cartDom.cartBottomBar) return;
    var itemMap = {};
    for (var i = 0; i < cartState.items.length; i += 1) {
      var id = safeString(cartState.items[i] && cartState.items[i].itemId).trim();
      if (id) itemMap[id] = cartState.items[i];
    }

    var total = 0;
    var count = 0;
    for (var j = 0; j < cartState.selectedIds.length; j += 1) {
      var selId = cartState.selectedIds[j];
      if (hasOwn(itemMap, selId)) {
        total += roundUsd(itemMap[selId].priceUsd);
        count += 1;
      }
    }
    total = roundUsd(total);

    setText(cartDom.cartTotal, formatUsd(total));
    if (cartDom.cartCheckoutBtn) {
      cartDom.cartCheckoutBtn.textContent = "结算(" + count + ")";
      // >50 件不灰按钮：保持可点，交由 handleCartCheckout 的 toast 拦截（D6）
      var canCheckout = count >= 1;
      cartDom.cartCheckoutBtn.disabled = !canCheckout;
      cartDom.cartCheckoutBtn.setAttribute("aria-disabled", canCheckout ? "false" : "true");
    }

    if (cartDom.cartSelectAll) {
      // 全选覆盖车内全部商品（内置/彩蛋/加购/导入），半选态沿用 indeterminate
      var allIds = getCartItemIds(cartState.items);
      var allSelected = allIds.length > 0;
      for (var k = 0; k < allIds.length; k += 1) {
        if (cartState.selectedIds.indexOf(allIds[k]) === -1) {
          allSelected = false;
          break;
        }
      }
      cartDom.cartSelectAll.checked = allSelected;
      cartDom.cartSelectAll.indeterminate = !allSelected && count > 0;
    }
    syncCartTryonLink();
  }

  function renderCartList() {
    if (!cartDom.cartList) return;
    if (!cartState.items.length) {
      showCartEmpty();
      return;
    }
    if (cartDom.cartLoading) cartDom.cartLoading.hidden = true;
    if (cartDom.cartGuide) cartDom.cartGuide.hidden = true;
    if (cartDom.cartError) cartDom.cartError.hidden = true;
    if (cartDom.cartEmpty) cartDom.cartEmpty.hidden = true;
    if (cartDom.cartBottomBar) cartDom.cartBottomBar.hidden = false;

    clearChildren(cartDom.cartList);
    var frag = document.createDocumentFragment();
    for (var i = 0; i < cartState.items.length; i += 1) {
      frag.appendChild(buildCartRow(cartState.items[i]));
    }
    cartDom.cartList.hidden = false;
    cartDom.cartList.setAttribute("aria-busy", "false");
    cartDom.cartList.appendChild(frag);
    syncCartBottomUI();
  }

  function handleCartToggle(itemId, checked, checkbox) {
    if (!itemId) return;
    var idx = cartState.selectedIds.indexOf(itemId);
    if (checked) {
      if (idx !== -1) return;
      cartState.selectedIds.push(itemId);
    } else if (idx !== -1) {
      cartState.selectedIds.splice(idx, 1);
    }
    syncCartBottomUI();
  }

  function handleCartSelectAll(checked) {
    if (checked) {
      cartState.selectedIds = getCartItemIds(cartState.items);
    } else {
      cartState.selectedIds = [];
    }
    syncRowCheckboxes();
    syncCartBottomUI();
  }

  function handleCartRemove(itemId, name, button) {
    if (!itemId) return;
    if (!isApiMode()) {
      showToast("请用 mode=api 连接后端演示");
      return;
    }
    if (cartState.removingId) return;
    cartState.removingId = itemId;
    if (button) {
      button.disabled = true;
      button.textContent = "移除中…";
    }

    fetchJson("/api/cart/items/" + encodeURIComponent(itemId), { method: "DELETE" }).then(function (data) {
      if (!data || typeof data !== "object" || !Array.isArray(data.items)) {
        throw makeRequestError("移除结果格式异常", "BAD_RESPONSE");
      }
      cartState.removingId = "";
      cartState.items = applyAdapterDisplayFieldsToItems(data.items, cartState.catalogLookup);
      cartState.maxItems = data.maxItems;
      cartState.selectedIds = filterSelectedIds(cartState.selectedIds, cartState.items);
      updateCartTitle(cartState.items.length);
      updateTopCartBadge(cartState.items.length);
      if (!cartState.items.length) {
        showCartEmpty();
        syncCartTryonLink();
      } else {
        renderCartList();
      }
      showToast("已移除 " + (name || itemId));
    }).catch(function (err) {
      cartState.removingId = "";
      showToast(friendlyErrorMessage(err, "移除失败，请稍后重试"));
      if (err && (err.status === 404 || err.code === "ITEM_NOT_FOUND")) {
        loadCartList();
        return;
      }
      if (button) {
        button.disabled = false;
        button.textContent = "移除";
      }
    });
  }

  function handleCartCheckout() {
    if (!isApiMode()) {
      showToast("请用 mode=api 连接后端演示");
      return;
    }
    var valid = filterSelectedIds(cartState.selectedIds, cartState.items);
    if (valid.length < 1) {
      showToast("请先勾选商品");
      return;
    }
    if (valid.length > MAX_CHECKOUT_ITEMS) {
      // 超过前端护栏：仅提示，不发起结算跳转
      showToast("单次结算最多 " + MAX_CHECKOUT_ITEMS + " 件");
      return;
    }
    var encoded = [];
    for (var i = 0; i < valid.length; i += 1) {
      encoded.push(encodeURIComponent(valid[i]));
    }
    var url = appendMode("pay.html?items=" + encoded.join(",") + "&from=cart");
    try {
      global.location.href = url;
    } catch (_err) {
      // Ignore navigation errors
    }
  }

  function loadCartList() {
    var seq = ++cartState.loadSeq;
    showCartLoading();
    Promise.all([
      fetchJson("/api/cart/items?gender=all", { method: "GET" }),
      loadAdapterCatalogLookup()
    ]).then(function (results) {
      if (seq !== cartState.loadSeq) return;
      var data = results[0];
      var adapterLookup = results[1] || {};
      if (!data || typeof data !== "object" || !Array.isArray(data.items)) {
        throw makeRequestError("购物车数据格式异常", "BAD_RESPONSE");
      }
      cartState.catalogLookup = adapterLookup;
      cartState.items = applyAdapterDisplayFieldsToItems(data.items, cartState.catalogLookup);
      cartState.maxItems = data.maxItems;
      cartState.removingId = "";
      cartState.selectedIds = filterSelectedIds(cartState.selectedIds, cartState.items);
      updateCartTitle(cartState.items.length);
      updateTopCartBadge(cartState.items.length);
      if (!cartState.items.length) {
        cartState.selectedIds = [];
        showCartEmpty();
        syncCartTryonLink();
      } else {
        renderCartList();
      }
    }).catch(function (err) {
      if (seq !== cartState.loadSeq) return;
      cartState.removingId = "";
      showCartError(err);
    });
  }

  function cacheCartDom() {
    cartDom.topBackBtn = $("top-back-btn");
    cartDom.topCartLink = $("top-cart-link");
    cartDom.cartTryonBtn = $("cart-tryon-btn");
    cartDom.cartTitle = $("cart-title");
    cartDom.cartLoading = $("cart-loading");
    cartDom.cartGuide = $("cart-guide");
    cartDom.cartError = $("cart-error");
    cartDom.cartErrorMsg = $("cart-error-msg");
    cartDom.cartRetryBtn = $("cart-retry-btn");
    cartDom.cartEmpty = $("cart-empty");
    cartDom.cartList = $("cart-list");
    cartDom.cartBottomBar = $("cart-bottom-bar");
    cartDom.cartSelectAll = $("cart-select-all");
    cartDom.cartTotal = $("cart-total");
    cartDom.cartCheckoutBtn = $("btn-cart-checkout");
    cartDom.cartEmptyGo = $("cart-empty-go");
  }

  function initCartPage() {
    cacheCartDom();
    cartState.userId = getUserId(getUrlParams());

    setLinkHref("top-cart-link", appendMode("cart.html"));
    setLinkHref("cart-guide-mall", appendMode("mall.html"));
    setLinkHref("cart-guide-play", appendMode("play.html"));
    setLinkHref("cart-error-back", appendMode("mall.html"));
    setLinkHref("cart-empty-go", appendMode("mall.html"));
    syncCartTryonLink();
    bindBackButton(cartDom.topBackBtn);

    on(cartDom.cartRetryBtn, "click", function () {
      loadCartList();
    });
    on(cartDom.cartCheckoutBtn, "click", handleCartCheckout);
    on(cartDom.cartSelectAll, "change", function () {
      handleCartSelectAll(Boolean(cartDom.cartSelectAll.checked));
    });

    if (!isApiMode()) {
      showCartGuide();
      return;
    }
    loadCartList();
  }

  /* ========================================================================
     演示付款页 pay.html
     ======================================================================== */

  function parsePayItemIds(raw) {
    var text = safeString(raw).trim();
    if (!text) {
      return { ok: false, message: "缺少商品参数 items，请返回商城重新进入。" };
    }
    var parts = text.split(",");
    var ids = [];
    for (var i = 0; i < parts.length; i += 1) {
      var id = parts[i].trim();
      if (!id || !/^[A-Za-z0-9_]{1,64}$/.test(id)) {
        return { ok: false, message: "商品参数格式不正确，请返回商城重新进入。" };
      }
      if (ids.indexOf(id) === -1) ids.push(id);
    }
    if (ids.length < 1 || ids.length > MAX_CHECKOUT_ITEMS) {
      return { ok: false, message: "演示付款一次仅支持 1–" + MAX_CHECKOUT_ITEMS + " 件商品，请返回重新选择。" };
    }
    return { ok: true, ids: ids };
  }

  function showPayLoading() {
    if (payDom.payLoading) payDom.payLoading.hidden = false;
    if (payDom.payGuide) payDom.payGuide.hidden = true;
    if (payDom.payError) payDom.payError.hidden = true;
    if (payDom.payContent) payDom.payContent.hidden = true;
    if (payDom.payBottomBar) payDom.payBottomBar.hidden = true;
  }

  function showPayGuide() {
    if (payDom.payLoading) payDom.payLoading.hidden = true;
    if (payDom.payError) payDom.payError.hidden = true;
    if (payDom.payContent) payDom.payContent.hidden = true;
    if (payDom.payBottomBar) payDom.payBottomBar.hidden = true;
    if (payDom.payGuide) payDom.payGuide.hidden = false;
    updateTopCartBadge(0);
  }

  function updatePayErrorBackLink() {
    var href = payState.from === "cart"
      ? appendMode("cart.html")
      : appendMode("mall.html");
    setLinkHref("pay-error-back", href);
  }

  function showPayError(title, message, canRetry) {
    if (payDom.payLoading) payDom.payLoading.hidden = true;
    if (payDom.payGuide) payDom.payGuide.hidden = true;
    if (payDom.payContent) payDom.payContent.hidden = true;
    if (payDom.payBottomBar) payDom.payBottomBar.hidden = true;
    if (payDom.payError) payDom.payError.hidden = false;
    setText(payDom.payErrorTitle, title || "演示订单暂时无法生成");
    setText(payDom.payErrorMsg, message || "请稍后重试。");
    if (payDom.payRetryBtn) payDom.payRetryBtn.hidden = !canRetry;
    updatePayErrorBackLink();
  }

  function requestCheckoutMock(ids, coupon) {
    var payload = {
      userId: payState.userId,
      items: ids.map(function (id) {
        return { itemId: id, qty: 1 };
      }),
      appliedCouponId: coupon || null
    };
    return fetchJson("/api/cart/checkout-mock", {
      method: "POST",
      body: JSON.stringify(payload)
    }).then(function (data) {
      if (!data || typeof data !== "object" || !safeString(data.orderNo).trim()) {
        throw makeRequestError("演示订单返回数据异常", "BAD_RESPONSE");
      }
      return data;
    });
  }

  function enrichLookupFromCart(lookup, missingIds) {
    if (!missingIds.length || !isApiMode()) return Promise.resolve();
    return fetchJson("/api/cart/items?gender=all", { method: "GET" }).then(function (data) {
      var items = data && Array.isArray(data.items) ? data.items : [];
      for (var i = 0; i < items.length; i += 1) {
        var it = items[i];
        var id = safeString(it && it.itemId).trim();
        if (!id || lookup[id]) continue;
        if (missingIds.indexOf(id) === -1) continue;
        lookup[id] = cloneCatalogItem({
          itemId: it.itemId,
          nameZh: it.nameZh,
          gender: it.gender,
          slot: it.slot,
          priceUsd: it.priceUsd,
          origPriceUsd: it.origPriceUsd,
          colorHex: it.colorHex,
          thumbUrl: it.thumbUrl,
          tags: [],
          rating: 4.5
        }, safeString(it.gender).trim().toLowerCase());
      }
    }).catch(function () {
      // 兜底展示占位卡，不阻断付款明细
    });
  }

  function resolvePayItems(ids, lookup, adapterLookup) {
    var missing = [];
    for (var i = 0; i < ids.length; i += 1) {
      var hasAdapter = Boolean(adapterLookup && hasOwn(adapterLookup, ids[i]));
      if (!lookup[ids[i]] && !hasAdapter) missing.push(ids[i]);
    }
    return enrichLookupFromCart(lookup, missing).then(function () {
      var out = [];
      for (var j = 0; j < ids.length; j += 1) {
        var id = ids[j];
        var item = (adapterLookup && hasOwn(adapterLookup, id))
          ? adapterLookup[id]
          : lookup[id];
        if (!item) {
          item = {
            itemId: id,
            nameZh: "商品 " + id,
            gender: "",
            slot: "",
            priceUsd: null,
            origPriceUsd: null,
            color: "",
            colorHex: "",
            thumbUrl: "",
            tags: [],
            rating: 4.5
          };
        }
        out.push(item);
      }
      return out;
    });
  }

  function buildPayItemRow(item) {
    var name = safeString(item && item.nameZh).trim() || safeString(item && item.itemId).trim() || "时尚单品";
    var row = createEl("div", "pay-item-row");

    var imgWrap = createEl("div", "goods-img pay-item-img");
    var img = document.createElement("img");
    img.alt = name;
    img.decoding = "async";
    setImgWithFallback(img, item && item.thumbUrl, item);
    imgWrap.appendChild(img);
    row.appendChild(imgWrap);

    var info = createEl("div", "pay-item-info");
    info.appendChild(createEl("p", "pay-item-name", name));
    var specText = "规格：" + resolveColorName(item) + " · 均码·演示";
    info.appendChild(createEl("div", "pay-item-spec", specText));
    row.appendChild(info);

    var price = toFiniteNumber(item && item.priceUsd);
    var priceText = price === null ? "—" : formatUsd(price);
    row.appendChild(createEl("div", "pay-item-price", priceText + " ×1"));
    return row;
  }

  function getPayableUserCoupons() {
    var root = getOOTD();
    if (!root || !root.DataService || typeof root.DataService.getUserCoupons !== "function") {
      return [];
    }
    var act = payState.activity;
    if (!act && typeof root.DataService.getActiveActivity === "function") {
      act = root.DataService.getActiveActivity();
    }
    var all = [];
    try {
      all = root.DataService.getUserCoupons(act, payState.userId) || [];
    } catch (_err) {
      return [];
    }
    var out = [];
    for (var i = 0; i < all.length; i += 1) {
      var c = all[i];
      if (!c || c.used) continue;
      if (String(c.type || "").toLowerCase() !== "coupon") continue;
      if (Number(c.value) <= 0) continue;
      out.push(c);
    }
    return out;
  }

  function estimatePromoTotal(payItems) {
    var sum = 0;
    var items = Array.isArray(payItems) ? payItems : [];
    for (var i = 0; i < items.length; i += 1) {
      var p = toFiniteNumber(items[i] && items[i].priceUsd);
      if (p !== null && p > 0) sum += roundUsd(p);
    }
    return roundUsd(sum);
  }

  function findCouponOptionById(coupons, idOrInst) {
    if (!idOrInst || !Array.isArray(coupons)) return null;
    for (var i = 0; i < coupons.length; i += 1) {
      if (coupons[i] && coupons[i].instanceId === idOrInst) return coupons[i];
    }
    for (var j = 0; j < coupons.length; j += 1) {
      if (coupons[j] && coupons[j].prizeId === idOrInst) return coupons[j];
    }
    return null;
  }

  function renderPayCouponBox(receipt) {
    if (!payDom.payCouponBox || !payDom.payCouponEmptyLink) return;
    var coupons = payState.availableCoupons || [];
    var promoTotal = roundUsd(receipt && receipt.promoTotalUsd);
    var savedUsd = roundUsd(receipt && receipt.couponSavedUsd);
    var playHref = appendMode("play.html?stay=1");
    setLinkHref("pay-coupon-empty-link", playHref);

    if (coupons.length === 0) {
      payDom.payCouponBox.hidden = true;
      payDom.payCouponEmptyLink.hidden = Boolean(payState.urlCoupon && savedUsd > 0);
      return;
    }

    payDom.payCouponBox.hidden = false;
    payDom.payCouponEmptyLink.hidden = true;

    var eligibleCount = 0;
    for (var e = 0; e < coupons.length; e += 1) {
      if (promoTotal >= Math.max(0, Number(coupons[e].minSpend) || 0)) {
        eligibleCount += 1;
      }
    }

    var selectedCoupon = findCouponOptionById(coupons, payState.couponInstanceId || payState.coupon);
    var summaryText = "不使用优惠券";
    var muted = true;
    if (selectedCoupon && savedUsd > 0) {
      summaryText = "已选「" + selectedCoupon.name + "」(-" + formatUsd(savedUsd) + ")";
      muted = false;
    } else if (payState.coupon && savedUsd > 0) {
      summaryText = "已减 " + formatUsd(savedUsd);
      muted = false;
    } else if (payState.userManuallyClearedCoupon) {
      summaryText = eligibleCount > 0 ? ("不使用优惠券（" + eligibleCount + " 张可用）") : "不使用优惠券";
      muted = true;
    } else if (eligibleCount === 0) {
      summaryText = "有 " + coupons.length + " 张券未达门槛";
      muted = true;
    } else {
      summaryText = eligibleCount + " 张可用";
      muted = false;
    }

    setText(payDom.payCouponSummary, summaryText);
    if (payDom.payCouponSummary && payDom.payCouponSummary.classList) {
      payDom.payCouponSummary.classList.toggle("is-muted", muted);
    }
    if (payDom.btnTogglePayCoupons) {
      payDom.btnTogglePayCoupons.disabled = payState.paying || payState.paid;
      payDom.btnTogglePayCoupons.setAttribute("aria-expanded", payState.couponListOpen ? "true" : "false");
    }

    if (payDom.payCouponList) {
      clearChildren(payDom.payCouponList);
      var frag = document.createDocumentFragment();
      for (var i = 0; i < coupons.length; i += 1) {
        (function (coupon) {
          var minSpend = Math.max(0, Number(coupon.minSpend) || 0);
          var val = Math.max(0, Number(coupon.value) || 0);
          var eligible = promoTotal >= minSpend;
          var isSelected = Boolean(
            (payState.couponInstanceId && coupon.instanceId === payState.couponInstanceId) ||
            (!payState.couponInstanceId && payState.coupon && coupon.prizeId === payState.coupon)
          );
          var opt = createEl("button", "pay-coupon-option" + (isSelected ? " is-selected" : "") + (!eligible ? " is-ineligible" : ""));
          opt.type = "button";
          opt.setAttribute("role", "radio");
          opt.setAttribute("aria-checked", isSelected ? "true" : "false");
          opt.disabled = !eligible || payState.paying || payState.paid;

          var info = createEl("span", "pay-coupon-opt-info");
          info.appendChild(createEl("span", "pay-coupon-opt-title", coupon.name || coupon.prizeId));
          if (eligible) {
            var subText = minSpend > 0 ? ("满 " + formatUsd(minSpend) + " 可用") : "无门槛可用";
            info.appendChild(createEl("span", "pay-coupon-opt-sub", subText));
          } else {
            var gap = roundUsd(minSpend - promoTotal);
            info.appendChild(createEl("span", "pay-coupon-opt-sub pay-coupon-opt-sub--warn", "满 " + formatUsd(minSpend) + " 可用，还差 " + formatUsd(gap)));
          }
          opt.appendChild(info);

          var right = createEl("span", "pay-coupon-opt-right");
          right.appendChild(createEl("span", null, "-" + formatUsd(Math.min(val, eligible ? promoTotal : val))));
          right.appendChild(createEl("span", "pay-coupon-opt-check", "✓"));
          opt.appendChild(right);

          on(opt, "click", function () {
            if (!eligible) return;
            selectPayCoupon(coupon);
          });
          frag.appendChild(opt);
        })(coupons[i]);
      }

      var noneSelected = !payState.coupon;
      var noneOpt = createEl("button", "pay-coupon-option" + (noneSelected ? " is-selected" : ""));
      noneOpt.type = "button";
      noneOpt.setAttribute("role", "radio");
      noneOpt.setAttribute("aria-checked", noneSelected ? "true" : "false");
      noneOpt.disabled = payState.paying || payState.paid;

      var noneInfo = createEl("span", "pay-coupon-opt-info");
      noneInfo.appendChild(createEl("span", "pay-coupon-opt-title", "不使用优惠券"));
      noneOpt.appendChild(noneInfo);

      var noneRight = createEl("span", "pay-coupon-opt-right");
      noneRight.appendChild(createEl("span", "pay-coupon-opt-check", "✓"));
      noneOpt.appendChild(noneRight);

      on(noneOpt, "click", function () {
        selectPayCoupon(null);
      });
      frag.appendChild(noneOpt);

      payDom.payCouponList.appendChild(frag);
      payDom.payCouponList.hidden = !payState.couponListOpen;
    }
  }

  function selectPayCoupon(couponOrNull) {
    if (payState.paying || payState.paid) return;
    if (couponOrNull) {
      payState.coupon = couponOrNull.prizeId;
      payState.couponInstanceId = couponOrNull.instanceId;
      payState.userManuallyClearedCoupon = false;
    } else {
      payState.coupon = null;
      payState.couponInstanceId = null;
      payState.userManuallyClearedCoupon = true;
    }
    payState.couponListOpen = false;
    var seq = ++payState.checkoutSeq;
    if (payDom.btnGoPay) payDom.btnGoPay.disabled = true;
    if (payDom.btnTogglePayCoupons) payDom.btnTogglePayCoupons.disabled = true;
    requestCheckoutMock(payState.itemIds.slice(), payState.coupon).then(function (receipt) {
      if (seq !== payState.checkoutSeq) return;
      payState.checkoutResult = receipt;
      renderPayContent(receipt, payState.payItems);
    }).catch(function (err) {
      if (seq !== payState.checkoutSeq) return;
      showToast(friendlyErrorMessage(err, "切换优惠券失败，请稍后重试"));
      if (payState.checkoutResult) {
        renderPayContent(payState.checkoutResult, payState.payItems);
      } else if (payDom.btnGoPay) {
        payDom.btnGoPay.disabled = false;
      }
    });
  }

  function renderPayContent(receipt, payItems) {
    if (payDom.payLoading) payDom.payLoading.hidden = true;
    if (payDom.payGuide) payDom.payGuide.hidden = true;
    if (payDom.payError) payDom.payError.hidden = true;
    if (payDom.payContent) payDom.payContent.hidden = false;
    if (payDom.payBottomBar) payDom.payBottomBar.hidden = false;

    if (payDom.payItems) {
      clearChildren(payDom.payItems);
      for (var i = 0; i < payItems.length; i += 1) {
        payDom.payItems.appendChild(buildPayItemRow(payItems[i]));
      }
    }

    var origTotal = roundUsd(receipt.origTotalUsd);
    var promoTotal = roundUsd(receipt.promoTotalUsd);
    var couponSaved = roundUsd(receipt.couponSavedUsd);
    var finalPay = roundUsd(receipt.finalPayUsd);
    var storeDiscount = Math.max(0, roundUsd(origTotal - promoTotal));
    var savedAmount = Math.max(0, roundUsd(origTotal - finalPay));

    setText(payDom.payOrigTotal, formatUsd(origTotal));
    setText(payDom.payStoreDiscount, "-" + formatUsd(storeDiscount));
    setText(payDom.payCouponDiscount, "-" + formatUsd(couponSaved));
    setText(payDom.paySavedPct, "已优惠 " + formatPct(receipt.savedPct) + "%");
    setText(payDom.payFinalPay, formatUsd(finalPay));

    var couponNote = safeString(receipt.couponNote).trim();
    if (payDom.payCouponNote) {
      if (couponNote) {
        payDom.payCouponNote.textContent = couponNote;
        payDom.payCouponNote.hidden = false;
      } else {
        payDom.payCouponNote.textContent = "";
        payDom.payCouponNote.hidden = true;
      }
    }

    renderPayCouponBox(receipt);

    setText(payDom.payBarFinal, formatUsd(finalPay));
    setText(payDom.payBarSaved, formatUsd(savedAmount));

    if (payDom.btnGoPay) {
      payDom.btnGoPay.disabled = payState.paid;
      payDom.btnGoPay.textContent = payState.paid ? "已支付（演示）" : "去支付";
    }
    if (payDom.payProcessing) payDom.payProcessing.hidden = true;
    if (payDom.paySuccessModal && !payState.paid) payDom.paySuccessModal.hidden = true;
  }

  function selectPaymentMethod(methodBtn) {
    if (!methodBtn) return;
    var buttons = document.querySelectorAll(".pay-method");
    for (var i = 0; i < buttons.length; i += 1) {
      var selected = buttons[i] === methodBtn;
      if (buttons[i].classList) buttons[i].classList.toggle("is-selected", selected);
      buttons[i].setAttribute("aria-checked", selected ? "true" : "false");
    }
  }

  function clearPurchasedCartItems(ids) {
    var tasks = [];
    for (var i = 0; i < ids.length; i += 1) {
      (function (id) {
        tasks.push(fetchJson("/api/cart/items/" + encodeURIComponent(id), {
          method: "DELETE"
        }).catch(function () {
          return null;
        }));
      })(ids[i]);
    }
    return Promise.all(tasks).then(function () {
      if (isApiMode()) {
        return refreshTopCartBadge();
      }
      return null;
    });
  }

  function showPaySuccessModal() {
    var receipt = payState.checkoutResult || {};
    var orderNo = safeString(receipt.orderNo).trim() || "--";
    var amount = formatUsd(receipt.finalPayUsd);
    setText(payDom.successOrderNo, orderNo);
    setText(payDom.successAmount, amount);
    setLinkHref("success-back-play", appendMode("play.html"));
    setLinkHref("success-continue-mall", appendMode("mall.html"));
    if (payDom.payProcessing) payDom.payProcessing.hidden = true;
    if (payDom.paySuccessModal) payDom.paySuccessModal.hidden = false;
  }

  function startDemoPay() {
    if (payState.paying || payState.paid || !payState.checkoutResult) return;
    payState.paying = true;
    var seq = payState.checkoutSeq;
    if (payDom.btnGoPay) {
      payDom.btnGoPay.disabled = true;
      payDom.btnGoPay.textContent = "支付处理中…";
    }
    if (payDom.payProcessing) payDom.payProcessing.hidden = false;

    setTimeout(function () {
      if (seq !== payState.checkoutSeq) return;
      var finish = function () {
        if (seq !== payState.checkoutSeq) return;
        payState.paying = false;
        payState.paid = true;
        var root = getOOTD();
        if (
          payState.coupon &&
          payState.checkoutResult &&
          Number(payState.checkoutResult.couponSavedUsd) > 0 &&
          root &&
          root.DataService &&
          typeof root.DataService.markCouponUsed === "function"
        ) {
          root.DataService.markCouponUsed(
            payState.couponInstanceId || payState.coupon,
            payState.checkoutResult.orderNo,
            payState.userId,
            payState.activity && payState.activity.activity_id
          );
          payState.availableCoupons = getPayableUserCoupons();
        }
        payState.couponListOpen = false;
        if (payDom.payCouponList) payDom.payCouponList.hidden = true;
        if (payDom.btnTogglePayCoupons) {
          payDom.btnTogglePayCoupons.disabled = true;
          payDom.btnTogglePayCoupons.setAttribute("aria-expanded", "false");
        }
        if (payDom.payProcessing) payDom.payProcessing.hidden = true;
        if (payDom.btnGoPay) {
          payDom.btnGoPay.disabled = true;
          payDom.btnGoPay.textContent = "已支付（演示）";
        }
        showPaySuccessModal();
      };
      if (payState.from === "cart") {
        clearPurchasedCartItems(payState.itemIds).then(finish, finish);
      } else {
        finish();
      }
    }, DEMO_PAY_DELAY_MS);
  }

  function runPayLoad() {
    var seq = ++payState.checkoutSeq;
    payState.checkoutResult = null;
    payState.payItems = [];
    payState.paying = false;
    payState.paid = false;
    payState.couponListOpen = false;
    showPayLoading();
    if (payDom.btnGoPay) {
      payDom.btnGoPay.disabled = true;
      payDom.btnGoPay.textContent = "去支付";
    }

    var ids = payState.itemIds.slice();
    var catalogPromise = loadPayCatalog();
    var badgePromise = refreshTopCartBadge();

    Promise.all([catalogPromise, badgePromise]).then(function (results) {
      if (seq !== payState.checkoutSeq) return null;
      var catalogData = results[0] || { activity: null, list: [], lookup: {}, adapterLookup: {} };
      var root = getOOTD();
      payState.activity = catalogData.activity || (root && root.DataService && typeof root.DataService.getActiveActivity === "function" ? root.DataService.getActiveActivity() : null);
      payState.catalogList = Array.isArray(catalogData.list) ? catalogData.list : [];
      payState.catalogLookup = catalogData.lookup || {};
      payState.catalogAdapterLookup = catalogData.adapterLookup || {};
      return resolvePayItems(ids, payState.catalogLookup, payState.catalogAdapterLookup).then(function (payItems) {
        if (seq !== payState.checkoutSeq) return null;
        payState.payItems = payItems;
        payState.availableCoupons = getPayableUserCoupons();
        if (!payState.userManuallyClearedCoupon) {
          if (payState.urlCoupon) {
            var matched = findCouponOptionById(payState.availableCoupons, payState.urlCoupon);
            payState.coupon = payState.urlCoupon;
            payState.couponInstanceId = matched ? matched.instanceId : null;
          } else if (root && root.DataService && typeof root.DataService.pickBestAvailableCoupon === "function") {
            var estimatedPromo = estimatePromoTotal(payItems);
            var picked = root.DataService.pickBestAvailableCoupon(payState.availableCoupons, estimatedPromo);
            if (picked && picked.coupon) {
              payState.coupon = picked.coupon.prizeId;
              payState.couponInstanceId = picked.coupon.instanceId;
            } else {
              payState.coupon = null;
              payState.couponInstanceId = null;
            }
          }
        }
        return requestCheckoutMock(ids, payState.coupon).then(function (receipt) {
          if (seq !== payState.checkoutSeq) return;
          payState.checkoutResult = receipt;
          renderPayContent(receipt, payItems);
        });
      });
    }).catch(function (err) {
      if (seq !== payState.checkoutSeq) return;
      showPayError("演示订单暂时无法生成", friendlyErrorMessage(err, "演示订单生成失败，请稍后重试。"), true);
    });
  }

  function cachePayDom() {
    payDom.topBackBtn = $("top-back-btn");
    payDom.topCartLink = $("top-cart-link");
    payDom.payGuessBanner = $("pay-guess-banner");
    payDom.payLoading = $("pay-loading");
    payDom.payGuide = $("pay-guide");
    payDom.payError = $("pay-error");
    payDom.payErrorTitle = $("pay-error-title");
    payDom.payErrorMsg = $("pay-error-msg");
    payDom.payRetryBtn = $("pay-retry-btn");
    payDom.payContent = $("pay-content");
    payDom.payItems = $("pay-items");
    payDom.payOrigTotal = $("pay-orig-total");
    payDom.payStoreDiscount = $("pay-store-discount");
    payDom.payCouponDiscount = $("pay-coupon-discount");
    payDom.paySavedPct = $("pay-saved-pct");
    payDom.payFinalPay = $("pay-final-pay");
    payDom.payCouponNote = $("pay-coupon-note");
    payDom.payCouponBox = $("pay-coupon-box");
    payDom.btnTogglePayCoupons = $("btn-toggle-pay-coupons");
    payDom.payCouponSummary = $("pay-coupon-summary");
    payDom.payCouponList = $("pay-coupon-list");
    payDom.payCouponEmptyLink = $("pay-coupon-empty-link");
    payDom.payBottomBar = $("pay-bottom-bar");
    payDom.payBarFinal = $("pay-bar-final");
    payDom.payBarSaved = $("pay-bar-saved");
    payDom.btnGoPay = $("btn-go-pay");
    payDom.payProcessing = $("pay-processing");
    payDom.paySuccessModal = $("pay-success-modal");
    payDom.successOrderNo = $("success-order-no");
    payDom.successAmount = $("success-amount");
    payDom.paymentMethods = document.querySelectorAll(".pay-method");
  }

  function initPayPage() {
    cachePayDom();
    var params = getUrlParams();
    payState.userId = getUserId(params);
    payState.from = paramVal(params, "from").toLowerCase();
    payState.urlCoupon = paramVal(params, "coupon") || "";
    payState.coupon = payState.urlCoupon || null;
    payState.couponInstanceId = null;
    payState.userManuallyClearedCoupon = false;

    setLinkHref("top-cart-link", appendMode("cart.html"));
    setLinkHref("pay-guide-back", appendMode("mall.html"));
    setLinkHref("pay-guide-play", appendMode("play.html"));
    setLinkHref("success-back-play", appendMode("play.html"));
    setLinkHref("success-continue-mall", appendMode("mall.html"));
    setLinkHref("pay-coupon-empty-link", appendMode("play.html?stay=1"));
    updatePayErrorBackLink();
    bindBackButton(payDom.topBackBtn);

    if (payDom.btnTogglePayCoupons) {
      on(payDom.btnTogglePayCoupons, "click", function () {
        if (payState.paying || payState.paid) return;
        payState.couponListOpen = !payState.couponListOpen;
        if (payDom.payCouponList) payDom.payCouponList.hidden = !payState.couponListOpen;
        payDom.btnTogglePayCoupons.setAttribute("aria-expanded", payState.couponListOpen ? "true" : "false");
      });
    }

    if (payState.from === "guess" && payDom.payGuessBanner) {
      payDom.payGuessBanner.hidden = false;
    }

    for (var i = 0; i < payDom.paymentMethods.length; i += 1) {
      (function (btn) {
        on(btn, "click", function () {
          selectPaymentMethod(btn);
        });
      })(payDom.paymentMethods[i]);
    }

    on(payDom.btnGoPay, "click", startDemoPay);
    on(payDom.payRetryBtn, "click", function () {
      if (payState.itemIds.length < 1 || payState.itemIds.length > MAX_CHECKOUT_ITEMS) return;
      runPayLoad();
    });

    if (!isApiMode()) {
      showPayGuide();
      return;
    }

    var parsed = parsePayItemIds(paramVal(params, "items"));
    if (!parsed.ok) {
      updateTopCartBadge(0);
      refreshTopCartBadge();
      showPayError("付款链接参数无效", parsed.message, false);
      return;
    }

    payState.itemIds = parsed.ids;
    runPayLoad();
  }

  /* ------------------------------------------------------------------------
     初始化
     ------------------------------------------------------------------------ */

  function init() {
    try {
      var page = document.body ? (document.body.getAttribute("data-page") || "") : "";
      if (page === "cart" || $("cart-main")) {
        initCartPage();
      } else if (page === "pay" || $("pay-main")) {
        initPayPage();
      }
    } catch (err) {
      var errorNode = $("cart-error") || $("pay-error");
      if (errorNode) errorNode.hidden = false;
      var msgNode = $("cart-error-msg") || $("pay-error-msg");
      if (msgNode) msgNode.textContent = "页面初始化遇到异常，请刷新页面或返回重试。";
    }
  }

  global.ShopFlowApp = { init: init };

  if (typeof document !== "undefined") {
    if (document.readyState === "complete") {
      init();
    } else {
      document.addEventListener("DOMContentLoaded", init);
    }
  }
})(typeof window !== "undefined" ? window : this);

(function (global) {
  "use strict";

  var root = global.OOTDApp = global.OOTDApp || {};

  var SCENARIO_LABELS = {
    normal: "当前状态：正常活动",
    exhaust_chances: "已模拟：次数用完 (E06)",
    before_start: "已模拟：活动未开始 (E07)",
    ended: "已模拟：活动已结束 (E07)",
    tier_sold_out: "已模拟：头奖已抢光 (E08)",
    next_draw_error: "已武装：下次拆盒将模拟断网/500 (E09)"
  };

  var DROP_HITBOX_EXPAND_PX = 18;
  var MOUSE_DRAG_THRESHOLD_PX = 6;
  var TOUCH_SWIPE_THRESHOLD_PX = 8;
  var LONG_PRESS_MS = 220;
  var CLICK_SUPPRESS_MS = 350;
  var CART_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
  var CART_TRYON_POLL_MS = 1200;
  var CART_TRYON_MAX_POLLS = 100;
  var RECOMMEND_MIN = 5;
  var ENTRY_MALL_SEEN_KEY = "ootd_entry_mall_seen";
  var entryMallSeenMemory = false;

  var LOCAL_EGG_DEFS = [
    {
      itemId: "EGG_F_COS_TOP",
      nameZh: "轻奇幻旅人 Cos 斗篷开衫",
      gender: "female",
      slot: "top",
      equipTopId: "C003",
      equipBottomId: "C062",
      thumbUrl: "assets/tryon/thumbs/C003.webp",
      eggTag: "轻奇幻旅人 Cos 套装"
    },
    {
      itemId: "EGG_F_COS_BOTTOM",
      nameZh: "星穹百褶半身裙",
      gender: "female",
      slot: "bottom",
      equipTopId: "C003",
      equipBottomId: "C062",
      thumbUrl: "assets/tryon/thumbs/C062.webp",
      eggTag: "轻奇幻旅人 Cos 套装"
    },
    {
      itemId: "EGG_M_STAGE_TOP",
      nameZh: "舞台内搭象牙白针织 Polo",
      gender: "male",
      slot: "top",
      equipTopId: "C018",
      equipBottomId: "M002",
      thumbUrl: "assets/tryon-male/thumbs/C018.webp",
      eggTag: "潮酷复古背带裤 · 练习生限定"
    },
    {
      itemId: "EGG_M_STAGE_BOTTOM",
      nameZh: "潮酷复古背带裤 · 练习生限定",
      gender: "male",
      slot: "bottom",
      equipTopId: "C018",
      equipBottomId: "M002",
      thumbUrl: "assets/tryon-male/thumbs/M002.webp",
      eggTag: "潮酷复古背带裤 · 练习生限定"
    }
  ];

  var state = {
    userId: "",
    activity: null,
    h5Config: null,
    timeWindowStatus: "active",
    remainingChances: 3,
    startupError: null,
    drawError: null,
    reconcileMessage: null,
    bannerDismissed: false,
    isDrawing: false,
    isRefreshing: false,
    guessRevealed: false,
    guessEvaluation: null,
    revealedPricing: null,
    lastDrawResult: null,
    activeOutfitKey: "",
    outfitCycleIndex: -1,
    currentAngle: 0,
    mannequinGender: "female",
    wardrobeSeqByGender: { female: 0, male: 0 },
    extraCatalogItems: [],
    extraCatalogPromise: null,
    pendingTryonInfo: null,
    wardrobePollTimer: null,
    unsubscribePendingCombo: null,
    refInviter: null,
    inviteBannerVisible: false,
    inviteBannerDismissed: false,
    referralClaimInFlight: false,
    referralClaimSettled: false,
    hiddenUnlockNotice: null,
    hiddenUnlockTimer: null,
    unsubscribeHiddenUnlock: null,
    stylistSeq: 0,
    stylistAnalysis: null,
    stylistKey: "",
    stylistTopId: "",
    stylistBottomId: "",
    stylistLoadingKey: "",
    stylistCardOpen: false,
    cartOpen: false,
    cartItems: [],
    cartLoading: false,
    cartOffline: false,
    cartSeq: 0,
    cartMaxItems: null,
    cartCountAll: null,
    enterRecommendToastShown: false,
    cartImporting: false,
    cartTryon: null,
    cartTryonTimer: null,
    cartTryonSeq: 0,
    checkoutOpen: false,
    checkoutContext: null,
    checkoutSubmitting: false,
    posterOpen: false,
    posterDrawSeq: 0,
    posterData: null
  };

  var dom = {};
  var gesture = null;
  var stageGesture = null;
  var lastRackTapAt = 0;
  var lastRackTapId = "";
  var lastMannequinTapAt = 0;
  var lastMannequinTapSlot = "";
  var suppressMannequinClickUntil = 0;
  var touchMoveGuardAttached = false;
  var lastFocusedBeforeGiftModal = null;
  var lastFocusedBeforePoolModal = null;
  var lastFocusedBeforeHistoryModal = null;
  var lastFocusedBeforeCartDrawer = null;
  var lastFocusedBeforeCheckoutDrawer = null;
  var lastFocusedBeforePosterModal = null;
  var rackShuffleCache = {};

  function qs(id) {
    return document.getElementById(id);
  }

  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function roundUsd(val) {
    if (root.H5ConfigAdapter && typeof root.H5ConfigAdapter.roundUsd === "function") {
      return root.H5ConfigAdapter.roundUsd(val);
    }
    var num = Number(val);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * 100) / 100;
  }

  function formatUsd(val) {
    return "$" + roundUsd(val).toFixed(2);
  }

  function formatDateTime(isoStr, timeZone) {
    if (!isoStr) return "";
    var ms = Date.parse(isoStr);
    if (!Number.isFinite(ms)) return String(isoStr);
    try {
      var fmt = new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: timeZone || undefined
      });
      return fmt.format(new Date(ms));
    } catch (_err) {
      return new Date(ms).toISOString().replace("T", " ").slice(0, 16);
    }
  }

  function delayMs(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function cacheDom() {
    dom.mallBgFrame = qs("mall-bg-frame");
    dom.statusBannerRegion = qs("status-banner-region");

    dom.leftRackPrev = qs("left-rack-prev");
    dom.rackTopList = qs("rack-top-list");
    dom.leftRackNext = qs("left-rack-next");

    dom.rightRackPrev = qs("right-rack-prev");
    dom.rackBottomList = qs("rack-bottom-list");
    dom.rightRackNext = qs("right-rack-next");

    dom.mannequinStage = qs("mannequin-stage");
    dom.mannequinDropPrompt = qs("mannequin-drop-prompt");
    dom.btnGenderMale = qs("btn-gender-male");
    dom.btnGenderFemale = qs("btn-gender-female");

    dom.bottomGuessBar = qs("bottom-guess-bar");
    dom.guessUnreadyMsg = qs("guess-unready-msg");
    dom.guessControlsWrap = qs("guess-controls-wrap");
    dom.guessOrigTotal = qs("guess-orig-total");
    dom.guessReadoutAmount = qs("guess-readout-amount");
    dom.guessSlider = qs("guess-slider");
    dom.btnConfirmGuess = qs("btn-confirm-guess");

    dom.cornerSlogan = document.querySelector(".corner-slogan");
    dom.chancesPill = qs("chances-pill");
    dom.btnQuickOutfit = qs("btn-quick-outfit");
    dom.btnOpenHistory = qs("btn-open-history");
    dom.btnOpenPool = qs("btn-open-pool");
    dom.btnToggleDebug = qs("btn-toggle-debug");

    dom.dragGhost = qs("drag-ghost");

    dom.giftBoxModal = qs("gift-box-modal");
    dom.btnCloseGiftModal = qs("btn-close-gift-modal");
    dom.giftPriceSummary = qs("gift-price-summary");
    dom.giftGradeBadge = qs("gift-grade-badge");
    dom.giftBoxStage = qs("gift-box-stage");
    dom.giftBoxEmblemBtn = qs("gift-box-emblem-btn");
    dom.giftBoxSubtitle = qs("gift-box-subtitle");
    dom.giftBoxBtn = qs("gift-box-btn");
    dom.giftErrorRegion = qs("gift-error-region");
    dom.drawResultContainer = qs("draw-result-container");

    dom.poolModal = qs("prize-pool-modal");
    dom.btnClosePool = qs("btn-close-pool");
    dom.poolRuleSummary = qs("pool-rule-summary");
    dom.poolTierList = qs("pool-tier-list");
    dom.poolNoPrizeNote = qs("pool-no-prize-note");

    dom.historyModal = qs("win-history-modal");
    dom.btnCloseHistory = qs("btn-close-history");
    dom.historyEmpty = qs("win-history-empty");
    dom.historyList = qs("win-history-list");

    dom.debugPopover = qs("debug-popover");
    dom.debugStatusNote = qs("debug-status-note");

    dom.hiddenCollectionBadge = qs("hidden-collection-badge");
    dom.btnOpenCart = qs("btn-open-cart");
    dom.btnOpenPlaza = qs("btn-open-plaza");
    dom.btnOpenMall = qs("btn-open-mall");
    dom.mannequinColumn = document.querySelector(".mannequin-column");

    dom.stylistCapsule = qs("stylist-capsule");
    dom.stylistCapsuleEmoji = qs("stylist-capsule-emoji");
    dom.stylistCapsuleTitle = qs("stylist-capsule-title");
    dom.stylistCapsuleHidden = qs("stylist-capsule-hidden");
    dom.stylistCapsuleScores = qs("stylist-capsule-scores");
    dom.stylistCard = qs("stylist-card");
    dom.stylistCardBody = qs("stylist-card-body");
    dom.btnCloseStylistCard = qs("btn-close-stylist-card");

    dom.giftEvalComment = qs("gift-eval-comment");

    dom.cartBackdrop = qs("cart-backdrop");
    dom.cartDrawer = qs("cart-drawer");
    dom.btnCloseCart = qs("btn-close-cart");
    dom.cartOfflineNote = qs("cart-offline-note");
    dom.cartList = qs("cart-list");
    dom.cartImportFile = qs("cart-import-file");
    dom.cartImportName = qs("cart-import-name");
    dom.cartImportGender = qs("cart-import-gender");
    dom.cartImportSlot = qs("cart-import-slot");
    dom.cartImportOrigPrice = qs("cart-import-orig-price");
    dom.cartImportPrice = qs("cart-import-price");
    dom.cartImportError = qs("cart-import-error");
    dom.btnCartImport = qs("btn-cart-import");
    dom.btnOpenCartPage = qs("btn-open-cart-page");
    dom.btnCartCheckout = qs("btn-cart-checkout");

    dom.checkoutBackdrop = qs("checkout-backdrop");
    dom.checkoutDrawer = qs("checkout-drawer");
    dom.btnCloseCheckout = qs("btn-close-checkout");
    dom.checkoutBody = qs("checkout-body");
    dom.checkoutReceipt = qs("checkout-receipt");
    dom.checkoutError = qs("checkout-error");
    dom.btnCheckoutSubmit = qs("btn-checkout-submit");
    dom.btnCheckoutContinue = qs("btn-checkout-continue");

    dom.posterModal = qs("poster-modal");
    dom.posterDialog = document.querySelector(".poster-dialog");
    dom.btnClosePoster = qs("btn-close-poster");
    dom.posterCanvas = qs("poster-canvas");
    dom.btnPosterDownload = qs("btn-poster-download");
    dom.btnPosterInvite = qs("btn-poster-invite");
    dom.posterFeedbackNote = qs("poster-feedback-note");

    dom.toastRegion = qs("toast-region");
    dom.topToastRegion = qs("top-toast-region");
  }

  /* ==========================================================================
     Layer 0: Non-Interactive Background (real mall via iframe)
     ========================================================================== */

  /* 背景改为真实商城：iframe 加载 mall.html?embed=1，并透传当前 query（mode/stay/recommend 等） */
  function renderLayer0Feed() {
    var frame = dom.mallBgFrame;
    if (!frame) return;
    var search = getLocationSearch();
    var extra = search.charAt(0) === "?" ? search.slice(1) : search;
    frame.src = "mall.html?embed=1" + (extra ? "&" + extra : "");
  }

  /* ==========================================================================
     Outfit Pricing & Bottom Guess Bar
     ========================================================================== */

  function getEquippedOutfitPair() {
    if (!root.MannequinEngine || typeof root.MannequinEngine.getEquippedState !== "function") {
      return { ready: false, top: null, bottom: null, dress: null, outerwear: null, items: [] };
    }
    var eq = root.MannequinEngine.getEquippedState();
    var ready = Boolean(eq && ((eq.top && eq.bottom) || eq.dress));
    var items = [];
    if (eq) {
      if (eq.dress) {
        items.push(eq.dress);
      } else {
        if (eq.top) items.push(eq.top);
        if (eq.bottom) items.push(eq.bottom);
      }
      if (eq.outerwear) {
        items.push(eq.outerwear);
      }
    }
    return {
      ready: ready,
      top: eq ? eq.top : null,
      bottom: eq ? eq.bottom : null,
      dress: eq ? eq.dress : null,
      outerwear: eq ? eq.outerwear : null,
      items: items
    };
  }

  function isGuessOutfitReady(pair) {
    if (!pair) return false;
    return Boolean(pair.ready || pair.top || pair.bottom || pair.dress);
  }

  function computeOutfitPricing(pairOrTop, maybeBottom) {
    var items = [];
    if (pairOrTop && Array.isArray(pairOrTop.items)) {
      items = pairOrTop.items.filter(Boolean);
    } else if (pairOrTop && (pairOrTop.top || pairOrTop.bottom || pairOrTop.dress || pairOrTop.outerwear)) {
      if (pairOrTop.dress) {
        items.push(pairOrTop.dress);
      } else {
        if (pairOrTop.top) items.push(pairOrTop.top);
        if (pairOrTop.bottom) items.push(pairOrTop.bottom);
      }
      if (pairOrTop.outerwear) items.push(pairOrTop.outerwear);
    } else {
      if (pairOrTop) items.push(pairOrTop);
      if (maybeBottom) items.push(maybeBottom);
    }

    var origSum = 0;
    var promoSum = 0;
    var titleColors = [];
    var titleNames = [];
    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      if (!it) continue;
      origSum += Number(it.origPriceUsd || 0);
      promoSum += Number(it.priceUsd || 0);
      if (it.color) titleColors.push(it.color);
      if (it.nameZh) titleNames.push(it.nameZh);
    }

    var origTotal = roundUsd(origSum);
    var promoTotal = roundUsd(promoSum);
    if (promoTotal <= 0) {
      promoTotal = origTotal > 0 ? roundUsd(Math.max(0.5, origTotal * 0.75)) : 10;
    }
    if (origTotal < promoTotal) {
      origTotal = promoTotal;
    }

    var title = titleColors.length >= 2
      ? (titleColors.slice(0, 2).join(" × ") + " 穿搭")
      : (titleNames.length > 0 ? titleNames.join(" + ") : "OOTD 穿搭");

    return {
      title: title,
      origTotalUsd: origTotal,
      promoTotalUsd: promoTotal,
      items: items
    };
  }

  function updateGuessReadout() {
    if (!dom.guessSlider || !dom.guessReadoutAmount) return;
    var val = Number(dom.guessSlider.value || 0);
    dom.guessReadoutAmount.textContent = formatUsd(val);
  }

  function getActiveGenderCatalog() {
    var cfg = state.h5Config || {};
    if (
      state.mannequinGender === "male" &&
      Array.isArray(cfg.maleTopItems) &&
      cfg.maleTopItems.length > 0
    ) {
      return {
        topItems: cfg.maleTopItems,
        bottomItems: cfg.maleBottomItems || [],
        outfitSets: Array.isArray(cfg.maleOutfitSets) ? cfg.maleOutfitSets : [],
        itemsById: cfg.maleItemsById || cfg.itemsById || {}
      };
    }
    if (
      state.mannequinGender === "female" &&
      Array.isArray(cfg.femaleTopItems) &&
      cfg.femaleTopItems.length > 0
    ) {
      return {
        topItems: cfg.femaleTopItems,
        bottomItems: cfg.femaleBottomItems || [],
        outfitSets: Array.isArray(cfg.femaleOutfitSets) ? cfg.femaleOutfitSets : [],
        itemsById: cfg.femaleItemsById || cfg.itemsById || {}
      };
    }
    return {
      topItems: Array.isArray(cfg.topItems) ? cfg.topItems : [],
      bottomItems: Array.isArray(cfg.bottomItems) ? cfg.bottomItems : [],
      outfitSets: Array.isArray(cfg.outfitSets) ? cfg.outfitSets : [],
      itemsById: cfg.itemsById || {}
    };
  }

  function buildGarmentThumbElement(item) {
    if ((state.mannequinGender === "female" || state.mannequinGender === "male") && item && item.thumbUrl) {
      var img = document.createElement("img");
      img.className = "rack-thumb-img";
      var resolvedThumb = (root.DataService && typeof root.DataService.resolveAssetUrl === "function")
        ? root.DataService.resolveAssetUrl(item.thumbUrl)
        : item.thumbUrl;
      img.src = resolvedThumb || item.thumbUrl;
      img.alt = item.nameZh || item.itemId || "服装单品";
      img.draggable = false;
      img.decoding = "async";
      img.onerror = function () {
        img.onerror = null;
        if (root.MannequinEngine && typeof root.MannequinEngine.buildGarmentThumbnailSvg === "function") {
          var fallbackSvg = root.MannequinEngine.buildGarmentThumbnailSvg(item);
          if (fallbackSvg && img.parentNode) {
            img.parentNode.replaceChild(fallbackSvg, img);
            return;
          }
        }
        img.style.display = "none";
      };
      return img;
    }
    if (root.MannequinEngine && typeof root.MannequinEngine.buildGarmentThumbnailSvg === "function") {
      return root.MannequinEngine.buildGarmentThumbnailSvg(item);
    }
    return null;
  }

  function syncFeedCategoryTab(gender) {
    if (typeof document === "undefined" || !document.querySelectorAll) return;
    var tabs = document.querySelectorAll(".feed-category-tabs .feed-tab");
    var targetLabel = gender === "male" ? "男装" : "女装";
    for (var i = 0; i < tabs.length; i += 1) {
      var tab = tabs[i];
      var txt = tab.textContent ? tab.textContent.trim() : "";
      tab.classList.toggle("is-active", txt === targetLabel);
    }
  }

  function syncGenderSwitchUI() {
    if (dom.btnGenderMale) {
      dom.btnGenderMale.setAttribute("aria-pressed", state.mannequinGender === "male" ? "true" : "false");
    }
    if (dom.btnGenderFemale) {
      dom.btnGenderFemale.setAttribute("aria-pressed", state.mannequinGender === "female" ? "true" : "false");
    }
  }

  function reconcileEquippedForGender(gender) {
    if (!root.MannequinEngine || typeof root.MannequinEngine.getEquippedState !== "function") return;
    var eq = root.MannequinEngine.getEquippedState();
    var catalog = getActiveGenderCatalog();
    var allowedMap = catalog.itemsById || {};

    if (gender === "female") {
      if (eq.dress) root.MannequinEngine.unequipSlot("dress");
      if (eq.outerwear) root.MannequinEngine.unequipSlot("outerwear");
    } else if (gender === "male") {
      if (eq.dress) root.MannequinEngine.unequipSlot("dress");
      if (eq.outerwear) root.MannequinEngine.unequipSlot("outerwear");
    }
    var slots = ["top", "bottom"];
    for (var i = 0; i < slots.length; i += 1) {
      var s = slots[i];
      var cur = eq[s];
      if (!cur) continue;
      var latest = allowedMap[cur.itemId];
      if (!latest || latest.slot !== s) {
        root.MannequinEngine.unequipSlot(s);
      } else if (
        Number(cur.origPriceUsd) !== Number(latest.origPriceUsd) ||
        Number(cur.priceUsd) !== Number(latest.priceUsd) ||
        cur.nameZh !== latest.nameZh
      ) {
        root.MannequinEngine.equipItem(latest);
      }
    }
  }

  function stopWardrobePoll() {
    if (state.wardrobePollTimer !== null) {
      clearTimeout(state.wardrobePollTimer);
      state.wardrobePollTimer = null;
    }
  }

  function scheduleWardrobePoll() {
    stopWardrobePoll();
    if (!root.DataService || root.DataService.mode !== "api") {
      return;
    }
    if (!state.pendingTryonInfo || !state.pendingTryonInfo.pending) {
      return;
    }
    var pollGender = state.mannequinGender === "male" ? "male" : "female";
    state.wardrobePollTimer = setTimeout(function () {
      state.wardrobePollTimer = null;
      if (state.mannequinGender !== pollGender) return;
      loadAndApplyWardrobe(pollGender).then(function () {
        if (state.pendingTryonInfo && state.pendingTryonInfo.pending && state.mannequinGender === pollGender) {
          scheduleWardrobePoll();
        }
      });
    }, 4000);
  }

  /* ==========================================================================
     H13 路径A：独立补充目录（男装16新款 T001-T008 / K001-K008）merge
     api 模式 fetch /api/catalog/extra；mock 模式端点不可达，跳过 merge。
     ========================================================================== */

  function mapExtraCatalogItem(raw) {
    if (!raw || typeof raw !== "object") return null;
    var itemId = String(raw.itemId || "").trim();
    if (!itemId) return null;
    var slot = String(raw.slot || "").trim().toLowerCase() === "bottom" ? "bottom" : "top";
    var price = Number(raw.priceUsd);
    var orig = Number(raw.origPriceUsd);
    if (!Number.isFinite(price) || price <= 0) return null;
    if (!Number.isFinite(orig) || orig < price) orig = price;
    var item = {
      itemId: itemId,
      nameZh: String(raw.nameZh || itemId),
      nameEn: String(raw.nameEn || ""),
      category: String(raw.category || "男装"),
      slot: slot,
      gender: "male",
      priceUsd: price,
      origPriceUsd: orig,
      color: String(raw.color || ""),
      colorHex: String(raw.colorHex || ""),
      thumbUrl: "assets/tryon-male/thumbs/" + itemId + ".webp",
      tags: Array.isArray(raw.tags) ? raw.tags.slice() : [],
      rating: Number.isFinite(Number(raw.rating)) ? Number(raw.rating) : 4.5,
      wearable: true,
      custom: false,
      status: "COMPLETED"
    };
    if (root.H5ConfigAdapter && typeof root.H5ConfigAdapter.normalizeItem === "function") {
      var norm = root.H5ConfigAdapter.normalizeItem(item);
      norm.gender = "male";
      norm.wearable = true;
      norm.custom = false;
      norm.status = "COMPLETED";
      norm.thumbUrl = item.thumbUrl;
      return norm;
    }
    return item;
  }

  function fetchExtraCatalogItems() {
    if (!root.DataService || root.DataService.mode !== "api" || typeof root.DataService.fetchWithTimeout !== "function") {
      return Promise.resolve([]);
    }
    if (state.extraCatalogPromise) {
      return state.extraCatalogPromise;
    }
    var url = root.DataService.apiBase + "/api/catalog/extra";
    var promise = root.DataService.fetchWithTimeout(url, {
      method: "GET",
      headers: { Accept: "application/json" }
    }).then(function (res) {
      if (!res || !res.ok || typeof res.text !== "function") {
        return [];
      }
      return res.text().then(function (text) {
        var body = null;
        if (text) {
          try {
            body = JSON.parse(text);
          } catch (_err) {
            body = null;
          }
        }
        if (!body || body.code !== 0 || !Array.isArray(body.data)) {
          return [];
        }
        var out = [];
        var seen = {};
        for (var i = 0; i < body.data.length; i += 1) {
          var item = mapExtraCatalogItem(body.data[i]);
          if (!item || seen[item.itemId]) continue;
          seen[item.itemId] = true;
          out.push(item);
        }
        return out;
      });
    }).catch(function () {
      // 失败不缓存空结果，允许下一次 wardrobe 加载时重试
      state.extraCatalogPromise = null;
      return [];
    });
    state.extraCatalogPromise = promise;
    return promise;
  }

  function applyExtraCatalogToConfig(cfg, extraItems) {
    if (!cfg || typeof cfg !== "object" || !Array.isArray(extraItems) || extraItems.length === 0) {
      return cfg;
    }
    function appendToCache(holder, topsKey, bottomsKey, byIdKey) {
      if (!holder || typeof holder !== "object") return;
      var tops = Array.isArray(holder[topsKey]) ? holder[topsKey] : [];
      var bottoms = Array.isArray(holder[bottomsKey]) ? holder[bottomsKey] : [];
      var byId = (holder[byIdKey] && typeof holder[byIdKey] === "object") ? holder[byIdKey] : {};
      var seen = {};
      var i;
      for (i = 0; i < tops.length; i += 1) {
        if (tops[i] && tops[i].itemId) seen[tops[i].itemId] = true;
      }
      for (i = 0; i < bottoms.length; i += 1) {
        if (bottoms[i] && bottoms[i].itemId) seen[bottoms[i].itemId] = true;
      }
      var changed = false;
      for (i = 0; i < extraItems.length; i += 1) {
        var item = extraItems[i];
        if (!item || !item.itemId || seen[item.itemId]) continue;
        seen[item.itemId] = true;
        var clone = Object.assign({}, item);
        if (item.slot === "bottom") {
          bottoms.push(clone);
        } else {
          tops.push(clone);
        }
        byId[item.itemId] = clone;
        changed = true;
      }
      if (changed) {
        holder[topsKey] = tops;
        holder[bottomsKey] = bottoms;
        holder[byIdKey] = byId;
      }
    }
    // 补充款均为男装：追加进男档 catalog 缓存（去重 by itemId）
    appendToCache(cfg, "maleTopItems", "maleBottomItems", "maleItemsById");
    // 同步写入 baseTryonCatalog.male，保证后续 wardrobe re-merge 不丢失新款
    if (cfg.baseTryonCatalog && typeof cfg.baseTryonCatalog === "object" && cfg.baseTryonCatalog.male) {
      appendToCache(cfg.baseTryonCatalog.male, "topItems", "bottomItems", "itemsById");
    }
    return cfg;
  }

  function enrichMaleWardrobeWithExtra(wardrobeData, extraItems) {
    if (!wardrobeData || typeof wardrobeData !== "object" || !Array.isArray(extraItems) || extraItems.length === 0) {
      return wardrobeData;
    }
    var extraTops = [];
    var extraBottoms = [];
    var i;
    for (i = 0; i < extraItems.length; i += 1) {
      var it = extraItems[i];
      if (!it || !it.itemId) continue;
      if (it.slot === "bottom") {
        extraBottoms.push(it);
      } else {
        extraTops.push(it);
      }
    }
    if (extraTops.length === 0 && extraBottoms.length === 0) return wardrobeData;

    var tops = Array.isArray(wardrobeData.tops) ? wardrobeData.tops.slice() : [];
    var bottoms = Array.isArray(wardrobeData.bottoms) ? wardrobeData.bottoms.slice() : [];
    var seenTop = {};
    var seenBottom = {};
    for (i = 0; i < tops.length; i += 1) {
      if (tops[i] && tops[i].itemId) seenTop[tops[i].itemId] = true;
    }
    for (i = 0; i < bottoms.length; i += 1) {
      if (bottoms[i] && bottoms[i].itemId) seenBottom[bottoms[i].itemId] = true;
    }
    for (i = 0; i < extraTops.length; i += 1) {
      if (!seenTop[extraTops[i].itemId]) {
        seenTop[extraTops[i].itemId] = true;
        tops.push(extraTops[i]);
      }
    }
    for (i = 0; i < extraBottoms.length; i += 1) {
      if (!seenBottom[extraBottoms[i].itemId]) {
        seenBottom[extraBottoms[i].itemId] = true;
        bottoms.push(extraBottoms[i]);
      }
    }

    // 矩阵通用拼接 {top}_{bottom}.webp：新款素材已备；个别缺失组合由 mannequin 现有 onerror 兜底
    var matrixMap = {};
    var key;
    if (wardrobeData.matrixMap && typeof wardrobeData.matrixMap === "object") {
      for (key in wardrobeData.matrixMap) {
        if (Object.prototype.hasOwnProperty.call(wardrobeData.matrixMap, key)) {
          matrixMap[key] = wardrobeData.matrixMap[key];
        }
      }
    }
    var allTops = ["NONE"];
    var allBottoms = ["NONE"];
    for (i = 0; i < tops.length; i += 1) {
      if (tops[i] && tops[i].itemId) allTops.push(String(tops[i].itemId));
    }
    for (i = 0; i < bottoms.length; i += 1) {
      if (bottoms[i] && bottoms[i].itemId) allBottoms.push(String(bottoms[i].itemId));
    }
    for (var t = 0; t < allTops.length; t += 1) {
      for (var b = 0; b < allBottoms.length; b += 1) {
        var comboKey = allTops[t] + "_" + allBottoms[b];
        if (!matrixMap[comboKey]) {
          matrixMap[comboKey] = "assets/tryon-male/" + comboKey + ".webp";
        }
      }
    }

    return {
      gender: wardrobeData.gender || "male",
      maxCustomItems: wardrobeData.maxCustomItems,
      customCount: wardrobeData.customCount,
      tops: tops,
      bottoms: bottoms,
      customItems: Array.isArray(wardrobeData.customItems) ? wardrobeData.customItems : [],
      matrixMap: matrixMap,
      hiddenSets: Array.isArray(wardrobeData.hiddenSets) ? wardrobeData.hiddenSets : []
    };
  }

  function loadAndApplyWardrobe(targetGender) {
    if (!root.DataService || typeof root.DataService.loadTryonWardrobe !== "function") {
      return Promise.resolve(null);
    }
    var g = targetGender === "male" ? "male" : "female";
    if (!state.wardrobeSeqByGender) {
      state.wardrobeSeqByGender = { female: 0, male: 0 };
    }
    var reqSeq = (state.wardrobeSeqByGender[g] || 0) + 1;
    state.wardrobeSeqByGender[g] = reqSeq;

    // H13 路径A：补充目录与 wardrobe 并行拉取（mock 模式 extra 直接返回空列表）
    return Promise.all([
      root.DataService.loadTryonWardrobe(g),
      fetchExtraCatalogItems()
    ]).then(function (results) {
      var wardrobeData = results[0];
      var extraItems = Array.isArray(results[1]) ? results[1] : [];
      if (extraItems.length > 0) {
        state.extraCatalogItems = extraItems;
      }
      if (!wardrobeData) {
        return null;
      }
      if (reqSeq !== state.wardrobeSeqByGender[g]) {
        return null;
      }
      if (state.h5Config && root.H5ConfigAdapter && typeof root.H5ConfigAdapter.mergeTryonWardrobe === "function") {
        state.h5Config = root.H5ConfigAdapter.mergeTryonWardrobe(state.h5Config, g, wardrobeData);
      }
      // wardrobe merge 之后：extra 追加进男档 catalog 缓存（去重），并扩展试穿矩阵，随后重渲染
      if (state.h5Config && state.extraCatalogItems.length > 0) {
        applyExtraCatalogToConfig(state.h5Config, state.extraCatalogItems);
        if (g === "male") {
          wardrobeData = enrichMaleWardrobeWithExtra(wardrobeData, state.extraCatalogItems);
        }
      }
      if (g === state.mannequinGender) {
        reconcileEquippedForGender(g);
      }
      if (root.MannequinEngine && typeof root.MannequinEngine.setTryonWardrobe === "function") {
        root.MannequinEngine.setTryonWardrobe(g, wardrobeData);
      }
      renderHiddenCollectionBadge();
      if (g !== state.mannequinGender) {
        return wardrobeData;
      }
      renderRacks();
      renderCornerMeta();
      syncBottomGuessBar();
      syncAllRackSelections();
      return wardrobeData;
    }).catch(function () {
      return null;
    });
  }

  function setMannequinGender(gender) {
    if (gender !== "male" && gender !== "female") return;
    if (gender === state.mannequinGender) return;
    stopWardrobePoll();
    state.mannequinGender = gender;
    state.outfitCycleIndex = -1;
    reconcileEquippedForGender(gender);
    if (root.MannequinEngine && typeof root.MannequinEngine.setGender === "function") {
      root.MannequinEngine.setGender(gender);
    }
    syncGenderSwitchUI();
    syncFeedCategoryTab(gender);
    clearRackShuffleCache();
    renderRacks();
    renderCornerMeta();
    onOutfitMutated();
    loadAndApplyWardrobe(gender);
    loadCartListForCurrentGender();
  }

  function syncBottomGuessBar() {
    var pair = getEquippedOutfitPair();
    if (!isGuessOutfitReady(pair)) {
      state.activeOutfitKey = "";
      if (dom.guessUnreadyMsg) dom.guessUnreadyMsg.hidden = false;
      if (dom.guessOrigTotal) dom.guessOrigTotal.textContent = "$0.00";
      if (dom.guessReadoutAmount) dom.guessReadoutAmount.textContent = "$0.00";
      if (dom.guessSlider) dom.guessSlider.disabled = true;
      if (dom.btnConfirmGuess) dom.btnConfirmGuess.disabled = true;
      return;
    }

    var pricing = computeOutfitPricing(pair);
    var range = root.H5ConfigAdapter.getGuessRange(pricing.origTotalUsd);
    var nextKey = [
      pair.top ? pair.top.itemId : "",
      pair.bottom ? pair.bottom.itemId : "",
      pair.dress ? pair.dress.itemId : "",
      pair.outerwear ? pair.outerwear.itemId : ""
    ].join("|");
    var outfitChanged = nextKey !== state.activeOutfitKey;
    state.activeOutfitKey = nextKey;

    if (dom.guessUnreadyMsg) dom.guessUnreadyMsg.hidden = true;
    if (dom.guessOrigTotal) dom.guessOrigTotal.textContent = formatUsd(pricing.origTotalUsd);

    if (dom.guessSlider) {
      dom.guessSlider.min = String(range.minGuess);
      dom.guessSlider.max = String(range.maxGuess);
      dom.guessSlider.step = String(range.step);
      if (outfitChanged || dom.guessSlider.disabled) {
        dom.guessSlider.value = String(range.initialGuess);
      }
      dom.guessSlider.disabled = false;
    }

    if (dom.btnConfirmGuess) {
      dom.btnConfirmGuess.disabled = false;
    }

    updateGuessReadout();
  }

  function renderCornerMeta() {
    var chances = Math.max(0, Number(state.remainingChances || 0));
    if (dom.chancesPill) {
      dom.chancesPill.textContent = "剩 " + chances + " 次";
      dom.chancesPill.classList.toggle("is-empty", chances <= 0);
    }
    if (dom.btnQuickOutfit) {
      var qc = getActiveGenderCatalog();
      var canRandomPair = qc.topItems.length > 0 && qc.bottomItems.length > 0;
      dom.btnQuickOutfit.disabled = !canRandomPair && qc.outfitSets.length === 0;
    }
    if (dom.cornerSlogan && state.h5Config && typeof state.h5Config.challengeHint === "string") {
      var hint = state.h5Config.challengeHint.trim();
      if (hint && !(new RegExp("\\u5fc5\\u4e2d|100%\\u5f97|100%\\u4e2d|\\u767e\\u5206\\u767e")).test(hint)) {
        dom.cornerSlogan.textContent = hint;
      }
    }
  }

  /* ==========================================================================
     Left & Right Racks (Strict Price Secrecy: origPriceUsd ONLY)
     ========================================================================== */

  function updateRackHintsForList(listEl, prevBtn, nextBtn) {
    if (!listEl) return;
    var canScrollUp = listEl.scrollTop > 4;
    var canScrollDown = listEl.scrollTop + listEl.clientHeight < listEl.scrollHeight - 4;
    if (prevBtn) {
      prevBtn.classList.toggle("is-hidden-hint", !canScrollUp);
      prevBtn.setAttribute("aria-hidden", canScrollUp ? "false" : "true");
      prevBtn.tabIndex = canScrollUp ? 0 : -1;
    }
    if (nextBtn) {
      nextBtn.classList.remove("is-hidden-hint");
      nextBtn.disabled = !canScrollDown;
      nextBtn.setAttribute("aria-hidden", "false");
      nextBtn.tabIndex = 0;
    }
  }

  function updateAllRackHints() {
    updateRackHintsForList(dom.rackTopList, dom.leftRackPrev, dom.leftRackNext);
    updateRackHintsForList(dom.rackBottomList, dom.rightRackPrev, dom.rightRackNext);
  }

  function syncRackCardSelection(listEl, equippedItem) {
    if (!listEl) return;
    var cards = listEl.querySelectorAll(".rack-card");
    var wornId = equippedItem ? equippedItem.itemId : "";
    for (var i = 0; i < cards.length; i += 1) {
      var card = cards[i];
      var id = card.getAttribute("data-item-id") || "";
      var isWorn = Boolean(wornId && id === wornId);
      card.classList.toggle("is-selected", isWorn);
      card.classList.toggle("is-worn", isWorn);
      card.setAttribute("aria-pressed", isWorn ? "true" : "false");

      var badge = card.querySelector(".rack-worn-badge");
      if (isWorn && !badge) {
        card.appendChild(el("span", "rack-worn-badge", "已穿"));
      } else if (!isWorn && badge && badge.parentNode) {
        badge.parentNode.removeChild(badge);
      }
    }
  }

  function syncAllRackSelections() {
    var eq = root.MannequinEngine ? root.MannequinEngine.getEquippedState() : {};
    syncRackCardSelection(dom.rackTopList, eq.top || null);
    syncRackCardSelection(dom.rackBottomList, eq.bottom || null);
  }

  function clearRackShuffleCache(gender) {
    if (gender === "male" || gender === "female") {
      delete rackShuffleCache[gender];
      return;
    }
    rackShuffleCache = {};
  }

  function readCartItemAddedAt(cartItem) {
    if (!cartItem || cartItem.addedAt === undefined || cartItem.addedAt === null) return null;
    var num = Number(cartItem.addedAt);
    return Number.isFinite(num) ? num : null;
  }

  function buildCartRackPinMap(catalog, slotName) {
    var pinMap = {};
    if (!catalog || state.cartOffline) return pinMap;
    var slotItems = slotName === "bottom"
      ? (Array.isArray(catalog.bottomItems) ? catalog.bottomItems : [])
      : (Array.isArray(catalog.topItems) ? catalog.topItems : []);
    var slotIds = {};
    for (var i = 0; i < slotItems.length; i += 1) {
      if (slotItems[i] && slotItems[i].itemId) {
        slotIds[slotItems[i].itemId] = true;
      }
    }
    var cartItems = Array.isArray(state.cartItems) ? state.cartItems : [];
    var markPin = function (id, addedAt) {
      if (!id || !slotIds[id]) return;
      if (!Object.prototype.hasOwnProperty.call(pinMap, id)) {
        pinMap[id] = addedAt;
        return;
      }
      if (pinMap[id] === null && addedAt !== null) {
        pinMap[id] = addedAt;
      } else if (pinMap[id] !== null && addedAt !== null && addedAt > pinMap[id]) {
        pinMap[id] = addedAt;
      }
    };
    for (var c = 0; c < cartItems.length; c += 1) {
      var cartItem = cartItems[c];
      if (!cartItem) continue;
      var addedAt = readCartItemAddedAt(cartItem);
      if (slotName === "top") {
        if (cartItem.itemId) markPin(cartItem.itemId, addedAt);
        if (cartItem.equipTopId) markPin(cartItem.equipTopId, addedAt);
      } else {
        if (cartItem.itemId) markPin(cartItem.itemId, addedAt);
        if (cartItem.equipBottomId) markPin(cartItem.equipBottomId, addedAt);
      }
    }
    return pinMap;
  }

  function shuffleRackRest(genderKey, slotName, restItems) {
    if (!restItems || restItems.length === 0) return [];
    var cacheKey = genderKey + "|" + slotName;
    var cachedIds = Array.isArray(rackShuffleCache[cacheKey]) ? rackShuffleCache[cacheKey] : null;
    var byId = {};
    var availableIds = [];
    for (var i = 0; i < restItems.length; i += 1) {
      var it = restItems[i];
      if (!it || !it.itemId) continue;
      if (!Object.prototype.hasOwnProperty.call(byId, it.itemId)) {
        byId[it.itemId] = it;
        availableIds.push(it.itemId);
      }
    }
    var resultIds = [];
    var used = {};
    if (cachedIds) {
      for (var c = 0; c < cachedIds.length; c += 1) {
        var cid = cachedIds[c];
        if (byId[cid] && !used[cid]) {
          used[cid] = true;
          resultIds.push(cid);
        }
      }
    }
    var freshIds = [];
    for (var r = 0; r < availableIds.length; r += 1) {
      if (!used[availableIds[r]]) {
        freshIds.push(availableIds[r]);
      }
    }
    for (var f = freshIds.length - 1; f > 0; f -= 1) {
      var j = Math.floor(Math.random() * (f + 1));
      var tmp = freshIds[f];
      freshIds[f] = freshIds[j];
      freshIds[j] = tmp;
    }
    for (var k = 0; k < freshIds.length; k += 1) {
      resultIds.push(freshIds[k]);
    }
    rackShuffleCache[cacheKey] = resultIds.slice();
    var ordered = [];
    for (var o = 0; o < resultIds.length; o += 1) {
      if (byId[resultIds[o]]) {
        ordered.push(byId[resultIds[o]]);
      }
    }
    return ordered;
  }

  function parseRecommendInputIds() {
    var raw = "";
    var search = getLocationSearch();
    if (!search) return [];
    try {
      if (typeof global.URLSearchParams === "function") {
        var params = new global.URLSearchParams(search);
        raw = params.get("recommend") || "";
      } else {
        var matched = /[?&]recommend=([^&]*)/.exec(search);
        raw = matched ? decodeURIComponent(matched[1].replace(/\+/g, " ")) : "";
      }
    } catch (_err) {
      raw = "";
    }
    var ids = [];
    var parts = String(raw).split(",");
    for (var i = 0; i < parts.length; i += 1) {
      var id = parts[i].trim();
      if (id && ids.indexOf(id) === -1) {
        ids.push(id);
      }
    }
    return ids;
  }

  function readSessionRecommendIds(genderKey) {
    var raw = safeSessionGet("ootd_recommend_fill_" + genderKey);
    if (!raw) return [];
    var ids = [];
    var parts = String(raw).split(",");
    for (var i = 0; i < parts.length; i += 1) {
      var id = parts[i].trim();
      if (id && ids.indexOf(id) === -1) {
        ids.push(id);
      }
    }
    return ids;
  }

  function pickRandomRecommendFill(genderKey, catalog, pinnedIds, needCount) {
    if (needCount <= 0) return [];
    var pool = [];
    var byId = {};
    var appendPool = function (list) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i += 1) {
        var it = list[i];
        if (!it || !it.itemId) continue;
        if (Object.prototype.hasOwnProperty.call(byId, it.itemId)) continue;
        if (pinnedIds[it.itemId]) continue;
        if (it.slot !== "top" && it.slot !== "bottom") continue;
        byId[it.itemId] = it;
        pool.push(it);
      }
    };
    appendPool(catalog.topItems);
    appendPool(catalog.bottomItems);

    var chosen = [];
    var chosenMap = {};
    var cachedIds = readSessionRecommendIds(genderKey);
    for (var c = 0; c < cachedIds.length && chosen.length < needCount; c += 1) {
      var cid = cachedIds[c];
      if (byId[cid] && !chosenMap[cid] && !pinnedIds[cid]) {
        chosenMap[cid] = true;
        chosen.push(byId[cid]);
      }
    }
    var remaining = [];
    for (var p = 0; p < pool.length; p += 1) {
      if (!chosenMap[pool[p].itemId]) remaining.push(pool[p]);
    }
    for (var r = remaining.length - 1; r > 0; r -= 1) {
      var j = Math.floor(Math.random() * (r + 1));
      var tmp = remaining[r];
      remaining[r] = remaining[j];
      remaining[j] = tmp;
    }
    for (var k = 0; k < remaining.length && chosen.length < needCount; k += 1) {
      chosenMap[remaining[k].itemId] = true;
      chosen.push(remaining[k]);
    }
    var chosenIds = [];
    for (var o = 0; o < chosen.length; o += 1) {
      chosenIds.push(chosen[o].itemId);
    }
    safeSessionSet("ootd_recommend_fill_" + genderKey, chosenIds.join(","));
    return chosen;
  }

  function buildRackRecommendationPlan(catalog, topPinMap, bottomPinMap) {
    var plan = { top: [], bottom: [] };
    var byId = {};
    var collect = function (list) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i += 1) {
        var it = list[i];
        if (!it || !it.itemId) continue;
        if (it.slot !== "top" && it.slot !== "bottom") continue;
        if (!Object.prototype.hasOwnProperty.call(byId, it.itemId)) {
          byId[it.itemId] = it;
        }
      }
    };
    collect(catalog.topItems);
    collect(catalog.bottomItems);
    var pinnedIds = {};
    var markPinned = function (map) {
      if (!map) return;
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i += 1) {
        pinnedIds[keys[i]] = true;
      }
    };
    markPinned(topPinMap);
    markPinned(bottomPinMap);
    var used = {};
    var urlIds = parseRecommendInputIds();
    if (urlIds.length > 0) {
      var validUrlCount = 0;
      for (var u = 0; u < urlIds.length; u += 1) {
        var uid = urlIds[u];
        var item = byId[uid];
        if (!item || pinnedIds[uid] || used[uid]) continue;
        used[uid] = true;
        plan[item.slot].push(item);
        validUrlCount += 1;
      }
      if (validUrlCount > 0) return plan;
    }
    if (state.cartOffline) return plan;
    if (typeof state.cartCountAll !== "number" || state.cartCountAll >= RECOMMEND_MIN) {
      return plan;
    }
    var need = Math.max(0, RECOMMEND_MIN - state.cartCountAll);
    var genderKey = state.mannequinGender === "male" ? "male" : "female";
    var chosen = pickRandomRecommendFill(genderKey, catalog, pinnedIds, need);
    for (var ch = 0; ch < chosen.length; ch += 1) {
      var rec = chosen[ch];
      if (!rec || pinnedIds[rec.itemId] || used[rec.itemId]) continue;
      used[rec.itemId] = true;
      plan[rec.slot].push(rec);
    }
    return plan;
  }

  function sortPinnedRackItems(items, slotName, catalog, recommendItems) {
    var safeItems = Array.isArray(items) ? items.slice() : [];
    var pinMap = buildCartRackPinMap(catalog, slotName);
    if (safeItems.length === 0) {
      return { items: [], pinMap: pinMap };
    }
    var byId = {};
    for (var b = 0; b < safeItems.length; b += 1) {
      var candidate = safeItems[b];
      if (!candidate || !candidate.itemId) continue;
      if (!Object.prototype.hasOwnProperty.call(byId, candidate.itemId)) {
        byId[candidate.itemId] = candidate;
      }
    }
    var recommendById = {};
    var recommendIds = [];
    if (Array.isArray(recommendItems)) {
      for (var r = 0; r < recommendItems.length; r += 1) {
        var recItem = recommendItems[r];
        if (!recItem || !recItem.itemId) continue;
        var rid = recItem.itemId;
        if (Object.prototype.hasOwnProperty.call(pinMap, rid)) continue;
        if (Object.prototype.hasOwnProperty.call(recommendById, rid)) continue;
        if (!byId[rid]) continue;
        recommendById[rid] = byId[rid];
        recommendIds.push(rid);
      }
    }
    var pinned = [];
    var rest = [];
    for (var i = 0; i < safeItems.length; i += 1) {
      var item = safeItems[i];
      if (!item) continue;
      if (Object.prototype.hasOwnProperty.call(pinMap, item.itemId)) {
        pinned.push({ item: item, addedAt: pinMap[item.itemId], index: i });
      } else if (!Object.prototype.hasOwnProperty.call(recommendById, item.itemId)) {
        rest.push(item);
      }
    }
    pinned.sort(function (a, b) {
      var aHas = a.addedAt !== null;
      var bHas = b.addedAt !== null;
      if (aHas && bHas && a.addedAt !== b.addedAt) {
        return b.addedAt - a.addedAt;
      }
      if (aHas !== bHas) {
        return aHas ? -1 : 1;
      }
      return a.index - b.index;
    });
    var genderKey = state.mannequinGender === "male" ? "male" : "female";
    var shuffledRest = shuffleRackRest(genderKey, slotName, rest);
    var ordered = [];
    for (var p = 0; p < pinned.length; p += 1) {
      ordered.push(pinned[p].item);
    }
    for (var q = 0; q < recommendIds.length; q += 1) {
      ordered.push(recommendById[recommendIds[q]]);
    }
    for (var s = 0; s < shuffledRest.length; s += 1) {
      ordered.push(shuffledRest[s]);
    }
    return { items: ordered, pinMap: pinMap };
  }

  function createRackCardElement(item, isCartPinned, isRecommend) {
    var card = el("button", "rack-card" + (isCartPinned ? " is-cart" : "") + (isRecommend ? " is-recommend" : ""));
    card.type = "button";
    card.setAttribute("role", "listitem");
    card.setAttribute("data-item-id", item.itemId);
    card.setAttribute("data-slot", item.slot);
    card.setAttribute("aria-pressed", "false");
    card.setAttribute("aria-label", item.nameZh + " 吊牌原价 " + formatUsd(item.origPriceUsd));
    if (isRecommend) {
      card.setAttribute("title", "为您推荐");
    }

    var thumb = el("div", "rack-card-thumb");
    var thumbEl = buildGarmentThumbElement(item);
    if (thumbEl) {
      thumb.appendChild(thumbEl);
    }

    var title = el("div", "rack-card-title", item.nameZh);
    var price = el("div", "rack-card-price", formatUsd(item.origPriceUsd));

    card.appendChild(thumb);
    card.appendChild(title);
    card.appendChild(price);
    if (isCartPinned) {
      card.appendChild(el("span", "rack-cart-badge", "购物车中"));
    }

    bindRackCardEvents(card, item);
    return card;
  }

  function renderRackList(listEl, items, pinMap, recommendItems) {
    if (!listEl) return;
    clearChildren(listEl);
    var safeItems = Array.isArray(items) ? items : [];
    var recommendSet = {};
    if (Array.isArray(recommendItems)) {
      for (var r = 0; r < recommendItems.length; r += 1) {
        if (recommendItems[r] && recommendItems[r].itemId) {
          recommendSet[recommendItems[r].itemId] = true;
        }
      }
    }
    for (var i = 0; i < safeItems.length; i += 1) {
      if (!safeItems[i]) continue;
      var itemId = safeItems[i].itemId;
      var isPinned = Boolean(pinMap && itemId && Object.prototype.hasOwnProperty.call(pinMap, itemId));
      var isRecommend = Boolean(!isPinned && itemId && recommendSet[itemId]);
      listEl.appendChild(createRackCardElement(safeItems[i], isPinned, isRecommend));
    }
  }

  function renderRacks() {
    if (!state.h5Config) return;
    var catalog = getActiveGenderCatalog();
    var topPinMap = buildCartRackPinMap(catalog, "top");
    var bottomPinMap = buildCartRackPinMap(catalog, "bottom");
    var recommendPlan = buildRackRecommendationPlan(catalog, topPinMap, bottomPinMap);
    var topDisplay = sortPinnedRackItems(catalog.topItems, "top", catalog, recommendPlan.top);
    var bottomDisplay = sortPinnedRackItems(catalog.bottomItems, "bottom", catalog, recommendPlan.bottom);
    renderRackList(dom.rackTopList, topDisplay.items, topDisplay.pinMap, recommendPlan.top);
    renderRackList(dom.rackBottomList, bottomDisplay.items, bottomDisplay.pinMap, recommendPlan.bottom);
    syncAllRackSelections();
    updateAllRackHints();
    if (typeof global.requestAnimationFrame === "function") {
      global.requestAnimationFrame(updateAllRackHints);
    }
  }

  /* ==========================================================================
     Equip / Unequip Helpers
     ========================================================================== */

  function onOutfitMutated() {
    state.guessRevealed = false;
    state.guessEvaluation = null;
    state.revealedPricing = null;
    syncAllRackSelections();
    syncBottomGuessBar();
    maybeClaimReferral();
    refreshStylistAnalysisForCurrentOutfit();
  }

  function equipGarment(item) {
    if (!item || !root.MannequinEngine) return;
    var res = root.MannequinEngine.equipItem(item);
    if (res && res.changed) {
      onOutfitMutated();
    }
  }

  function toggleOrEquipGarment(item) {
    if (!item || !root.MannequinEngine) return;
    var eq = root.MannequinEngine.getEquippedState();
    var currentInSlot = eq ? eq[item.slot] : null;
    if (currentInSlot && currentInSlot.itemId === item.itemId) {
      var unRes = root.MannequinEngine.unequipSlot(item.slot);
      if (unRes && unRes.changed) {
        onOutfitMutated();
      }
      return;
    }
    equipGarment(item);
  }

  function unequipMannequinSlot(slotName) {
    if (!slotName || !root.MannequinEngine) return;
    var res = root.MannequinEngine.unequipSlot(slotName);
    if (res && res.changed) {
      onOutfitMutated();
    }
  }

  function equipQuickOutfit() {
    if (!root.MannequinEngine || typeof root.MannequinEngine.equipSet !== "function") {
      return null;
    }
    var catalog = getActiveGenderCatalog();
    var tops = catalog.topItems || [];
    var bottoms = catalog.bottomItems || [];
    if (tops.length > 0 && bottoms.length > 0) {
      var currentPair = typeof getEquippedOutfitPair === "function" ? getEquippedOutfitPair() : null;
      var curTopId = currentPair && currentPair.top ? currentPair.top.itemId : "";
      var curBotId = currentPair && currentPair.bottom ? currentPair.bottom.itemId : "";
      var totalCombos = tops.length * bottoms.length;
      var topPick = tops[Math.floor(Math.random() * tops.length)];
      var botPick = bottoms[Math.floor(Math.random() * bottoms.length)];
      if (totalCombos > 1 && topPick.itemId === curTopId && botPick.itemId === curBotId) {
        for (var attempt = 0; attempt < 12; attempt += 1) {
          topPick = tops[Math.floor(Math.random() * tops.length)];
          botPick = bottoms[Math.floor(Math.random() * bottoms.length)];
          if (topPick.itemId !== curTopId || botPick.itemId !== curBotId) {
            break;
          }
        }
        if (topPick.itemId === curTopId && botPick.itemId === curBotId) {
          if (tops.length > 1) {
            topPick = tops[(tops.indexOf(topPick) + 1) % tops.length];
          } else {
            botPick = bottoms[(bottoms.indexOf(botPick) + 1) % bottoms.length];
          }
        }
      }
      var randomSet = {
        setId: "RAND_" + topPick.itemId + "_" + botPick.itemId,
        title: "随机灵感穿搭",
        styleTag: "随机 / 双件混搭",
        itemIds: [topPick.itemId, botPick.itemId],
        slots: { top: topPick.itemId, bottom: botPick.itemId },
        origTotalUsd: roundUsd(Number(topPick.origPriceUsd || 0) + Number(botPick.origPriceUsd || 0)),
        promoTotalUsd: roundUsd(Number(topPick.priceUsd || 0) + Number(botPick.priceUsd || 0)),
        matchHint: (topPick.nameZh || topPick.itemId) + " × " + (botPick.nameZh || botPick.itemId)
      };
      root.MannequinEngine.equipSet(randomSet, catalog.itemsById);
      onOutfitMutated();
      return randomSet;
    }

    var sets = catalog.outfitSets;
    if (sets.length === 0) {
      return null;
    }
    var nextIdx = (state.outfitCycleIndex + 1) % sets.length;
    state.outfitCycleIndex = nextIdx;
    var chosenSet = sets[nextIdx];
    root.MannequinEngine.equipSet(chosenSet, catalog.itemsById);
    onOutfitMutated();
    return chosenSet;
  }

  /* ==========================================================================
     Pointer Events Drag-and-Drop (Mouse vs Touch/Pen) + Tap-to-Wear
     ========================================================================== */

  function isPointInMannequinHitbox(clientX, clientY) {
    if (!dom.mannequinStage || typeof dom.mannequinStage.getBoundingClientRect !== "function") {
      return false;
    }
    var rect = dom.mannequinStage.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    return (
      clientX >= rect.left - DROP_HITBOX_EXPAND_PX &&
      clientX <= rect.right + DROP_HITBOX_EXPAND_PX &&
      clientY >= rect.top - DROP_HITBOX_EXPAND_PX &&
      clientY <= rect.bottom + DROP_HITBOX_EXPAND_PX
    );
  }

  function handleLockedTouchMove(e) {
    if (gesture && gesture.mode === "drag" && e && e.cancelable) {
      e.preventDefault();
    }
  }

  function attachTouchMoveGuard() {
    if (touchMoveGuardAttached) return;
    touchMoveGuardAttached = true;
    document.addEventListener("touchmove", handleLockedTouchMove, { passive: false });
  }

  function detachTouchMoveGuard() {
    if (!touchMoveGuardAttached) return;
    touchMoveGuardAttached = false;
    document.removeEventListener("touchmove", handleLockedTouchMove, { passive: false });
  }

  function showDragGhost(item, clientX, clientY) {
    if (!dom.dragGhost) return;
    clearChildren(dom.dragGhost);
    var ghostEl = buildGarmentThumbElement(item);
    if (ghostEl) {
      dom.dragGhost.appendChild(ghostEl);
    }
    dom.dragGhost.style.left = clientX + "px";
    dom.dragGhost.style.top = clientY + "px";
    dom.dragGhost.hidden = false;
  }

  function updateDragGhostPosition(clientX, clientY) {
    if (dom.dragGhost && !dom.dragGhost.hidden) {
      dom.dragGhost.style.left = clientX + "px";
      dom.dragGhost.style.top = clientY + "px";
    }
    if (dom.mannequinStage) {
      dom.mannequinStage.classList.toggle("is-drop-target", isPointInMannequinHitbox(clientX, clientY));
    }
  }

  function activateDragMode(g, clientX, clientY) {
    if (!g || g.mode === "drag") return;
    if (g.longPressTimer) {
      clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }
    g.mode = "drag";
    attachTouchMoveGuard();

    if (g.cardEl) {
      g.cardEl.classList.add("is-dragging");
      if (typeof g.cardEl.setPointerCapture === "function") {
        try {
          g.cardEl.setPointerCapture(g.pointerId);
        } catch (_err) {
          // Ignore synthetic pointer events without active pointerId
        }
      }
    }

    showDragGhost(g.item, clientX, clientY);
    updateDragGhostPosition(clientX, clientY);
  }

  function cleanupDragState() {
    if (gesture) {
      if (gesture.longPressTimer) {
        clearTimeout(gesture.longPressTimer);
        gesture.longPressTimer = null;
      }
      if (gesture.cardEl) {
        gesture.cardEl.classList.remove("is-dragging");
        if (typeof gesture.cardEl.releasePointerCapture === "function") {
          try {
            gesture.cardEl.releasePointerCapture(gesture.pointerId);
          } catch (_err) {
            // Ignore when pointer capture was not held
          }
        }
      }
    }
    detachTouchMoveGuard();
    if (dom.dragGhost) {
      dom.dragGhost.hidden = true;
      clearChildren(dom.dragGhost);
    }
    if (dom.mannequinStage) {
      dom.mannequinStage.classList.remove("is-drop-target");
    }
    gesture = null;
  }

  function bindRackCardEvents(card, item) {
    card.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") {
        return;
      }
      cleanupDragState();

      var startX = typeof e.clientX === "number" ? e.clientX : 0;
      var startY = typeof e.clientY === "number" ? e.clientY : 0;
      var pointerType = e.pointerType || "mouse";

      gesture = {
        pointerId: e.pointerId,
        pointerType: pointerType,
        cardEl: card,
        item: item,
        startX: startX,
        startY: startY,
        lastX: startX,
        lastY: startY,
        startTime: Date.now(),
        mode: "pending",
        longPressTimer: null
      };

      if (pointerType !== "mouse") {
        gesture.longPressTimer = setTimeout(function () {
          if (gesture && gesture.cardEl === card && gesture.mode === "pending") {
            activateDragMode(gesture, gesture.lastX, gesture.lastY);
          }
        }, LONG_PRESS_MS);
      }
    });

    card.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        lastRackTapAt = Date.now();
        lastRackTapId = item.itemId;
        toggleOrEquipGarment(item);
      }
    });

    card.addEventListener("click", function () {
      var now = Date.now();
      if (lastRackTapId === item.itemId && (now - lastRackTapAt) < CLICK_SUPPRESS_MS) {
        return;
      }
      toggleOrEquipGarment(item);
    });
  }

  function bindGlobalPointerDragListeners() {
    document.addEventListener("pointermove", function (e) {
      if (!gesture) return;
      if (gesture.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== gesture.pointerId) {
        return;
      }
      var cx = typeof e.clientX === "number" ? e.clientX : gesture.lastX;
      var cy = typeof e.clientY === "number" ? e.clientY : gesture.lastY;
      gesture.lastX = cx;
      gesture.lastY = cy;

      var dx = cx - gesture.startX;
      var dy = cy - gesture.startY;
      var absDx = Math.abs(dx);
      var absDy = Math.abs(dy);

      if (gesture.mode === "pending") {
        if (gesture.pointerType === "mouse") {
          if (Math.hypot(dx, dy) > MOUSE_DRAG_THRESHOLD_PX) {
            activateDragMode(gesture, cx, cy);
          }
        } else {
          if (absDy > TOUCH_SWIPE_THRESHOLD_PX && absDx < absDy * 0.7) {
            gesture.mode = "scroll";
            if (gesture.longPressTimer) {
              clearTimeout(gesture.longPressTimer);
              gesture.longPressTimer = null;
            }
            return;
          }
          if (absDx > TOUCH_SWIPE_THRESHOLD_PX && absDx >= absDy * 0.7) {
            activateDragMode(gesture, cx, cy);
          }
        }
      }

      if (gesture && gesture.mode === "drag") {
        updateDragGhostPosition(cx, cy);
      }
    });

    document.addEventListener("pointerup", function (e) {
      if (!gesture) return;
      if (gesture.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== gesture.pointerId) {
        return;
      }

      var active = gesture;
      var cx = typeof e.clientX === "number" ? e.clientX : active.lastX;
      var cy = typeof e.clientY === "number" ? e.clientY : active.lastY;
      var dist = Math.hypot(cx - active.startX, cy - active.startY);
      var elapsed = Date.now() - active.startTime;

      if (active.mode === "drag") {
        var droppedOnMannequin = isPointInMannequinHitbox(cx, cy);
        cleanupDragState();
        lastRackTapAt = Date.now();
        lastRackTapId = active.item.itemId;
        if (droppedOnMannequin) {
          equipGarment(active.item);
        }
        return;
      }

      if (active.mode === "pending" && dist < TOUCH_SWIPE_THRESHOLD_PX && elapsed < LONG_PRESS_MS) {
        cleanupDragState();
        lastRackTapAt = Date.now();
        lastRackTapId = active.item.itemId;
        toggleOrEquipGarment(active.item);
        return;
      }

      cleanupDragState();
    });

    document.addEventListener("pointercancel", function (e) {
      if (!gesture) return;
      if (gesture.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== gesture.pointerId) {
        return;
      }
      cleanupDragState();
    });
  }

  /* ==========================================================================
     Mannequin Stage Interactions (Horizontal Swipe Tilt + Tap Slot to Unequip)
     ========================================================================== */

  function findHitSlotFromTarget(target) {
    if (!target || typeof target.closest !== "function") return "";
    var slotEl = target.closest("[data-slot-hit]");
    if (slotEl) {
      var slotName = slotEl.getAttribute("data-slot-hit") || "";
      if (slotName === "top" || slotName === "bottom" || slotName === "dress" || slotName === "outerwear") {
        return slotName;
      }
    }
    var layerEl = target.closest("#layer-top, #layer-bottom, #layer-dress, #layer-outerwear");
    if (!layerEl) return "";
    var layerId = layerEl.getAttribute("id") || "";
    if (layerId === "layer-top") return "top";
    if (layerId === "layer-bottom") return "bottom";
    if (layerId === "layer-dress") return "dress";
    if (layerId === "layer-outerwear") return "outerwear";
    return "";
  }

  function bindMannequinInteractions() {
    var stage = dom.mannequinStage;
    if (!stage) return;

    stage.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") {
        return;
      }
      var cx = typeof e.clientX === "number" ? e.clientX : 0;
      var cy = typeof e.clientY === "number" ? e.clientY : 0;
      stageGesture = {
        pointerId: e.pointerId,
        startX: cx,
        startY: cy,
        moved: false,
        hitSlot: findHitSlotFromTarget(e.target)
      };
    });

    stage.addEventListener("pointermove", function (e) {
      if (!stageGesture) return;
      if (stageGesture.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== stageGesture.pointerId) {
        return;
      }
      var cx = typeof e.clientX === "number" ? e.clientX : stageGesture.startX;
      var cy = typeof e.clientY === "number" ? e.clientY : stageGesture.startY;
      var dx = cx - stageGesture.startX;
      var dy = cy - stageGesture.startY;
      if (Math.hypot(dx, dy) >= TOUCH_SWIPE_THRESHOLD_PX) {
        stageGesture.moved = true;
      }
      if (Math.abs(dx) >= 4 && root.MannequinEngine && typeof root.MannequinEngine.setAngle === "function") {
        var rect = typeof stage.getBoundingClientRect === "function" ? stage.getBoundingClientRect() : null;
        var span = (rect && rect.width > 0) ? rect.width * 0.45 : 90;
        var angle = Math.max(-15, Math.min(15, Math.round((dx / span) * 15 * 10) / 10));
        state.currentAngle = root.MannequinEngine.setAngle(angle);
      }
    });

    stage.addEventListener("pointerup", function (e) {
      if (!stageGesture) return;
      if (stageGesture.pointerId !== undefined && e.pointerId !== undefined && e.pointerId !== stageGesture.pointerId) {
        return;
      }
      var activeStage = stageGesture;
      var cx = typeof e.clientX === "number" ? e.clientX : activeStage.startX;
      var cy = typeof e.clientY === "number" ? e.clientY : activeStage.startY;
      var dist = Math.hypot(cx - activeStage.startX, cy - activeStage.startY);
      var hitSlot = activeStage.hitSlot || findHitSlotFromTarget(e.target);
      var wasMoved = Boolean(activeStage.moved || dist >= TOUCH_SWIPE_THRESHOLD_PX);
      stageGesture = null;

      if (wasMoved) {
        suppressMannequinClickUntil = Date.now() + CLICK_SUPPRESS_MS;
        return;
      }

      if (hitSlot) {
        lastMannequinTapAt = Date.now();
        lastMannequinTapSlot = hitSlot;
        unequipMannequinSlot(hitSlot);
      }
    });

    stage.addEventListener("pointercancel", function () {
      if (stageGesture && stageGesture.moved) {
        suppressMannequinClickUntil = Date.now() + CLICK_SUPPRESS_MS;
      }
      stageGesture = null;
    });

    stage.addEventListener("click", function (e) {
      var now = Date.now();
      if (now < suppressMannequinClickUntil) {
        return;
      }
      var hitSlot = findHitSlotFromTarget(e.target);
      if (!hitSlot) return;
      if (lastMannequinTapSlot === hitSlot && (now - lastMannequinTapAt) < CLICK_SUPPRESS_MS) {
        return;
      }
      unequipMannequinSlot(hitSlot);
    });
  }

  /* ==========================================================================
     Finals Extensions: Shared Utilities, Toasts & Clipboard Fallbacks
     ========================================================================== */

  function safeStorageGet(key) {
    try {
      if (global.localStorage) {
        var val = global.localStorage.getItem(key);
        return val === null || val === undefined ? null : String(val);
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function safeStorageSet(key, value) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, String(value));
      }
    } catch (_err) {
      // Ignore storage failures under restricted browsing modes
    }
  }

  function safeSessionGet(key) {
    try {
      if (global.sessionStorage) {
        var val = global.sessionStorage.getItem(key);
        return val === null || val === undefined ? null : String(val);
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function safeSessionSet(key, value) {
    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem(key, String(value));
        return true;
      }
    } catch (_err) {
      // Ignore storage failures under restricted browsing modes
    }
    return false;
  }

  function getLocationSearch() {
    try {
      if (global.location && typeof global.location.search === "string") {
        return global.location.search;
      }
    } catch (_err) {
      // Ignore location access failures
    }
    return "";
  }

  function hasStayParam(search) {
    var safeSearch = typeof search === "string" ? search : "";
    try {
      if (typeof global.URLSearchParams === "function") {
        var params = new global.URLSearchParams(safeSearch);
        return params.get("stay") === "1";
      }
    } catch (_err) {
      // Fall back to regex parsing below
    }
    return /(?:^|[?&])stay=1(?:&|$)/.test(safeSearch);
  }

  function shouldRedirectEntryToMall() {
    if (entryMallSeenMemory) return false;
    if (safeSessionGet(ENTRY_MALL_SEEN_KEY)) return false;
    return !hasStayParam(getLocationSearch());
  }

  function redirectEntryToMall() {
    var ok = safeSessionSet(ENTRY_MALL_SEEN_KEY, "1");
    var search = getLocationSearch();
    var target = "mall.html";
    if (!ok) {
      entryMallSeenMemory = true;
      target = "mall.html?stay=1";
      var extra = search.charAt(0) === "?" ? search.slice(1) : search;
      if (extra) {
        target += "&" + extra;
      }
    } else {
      target += search;
    }
    try {
      if (global.location && typeof global.location.replace === "function") {
        global.location.replace(target);
      }
    } catch (_err) {
      // Ignore navigation failures
    }
  }

  function showToast(message, kind, duration, position) {
    var region = (position === "top" && dom.topToastRegion) ? dom.topToastRegion : dom.toastRegion;
    if (!region || !message) return;
    var toast = el("div", "play-toast" + (kind ? " is-" + kind : ""), String(message));
    region.appendChild(toast);
    while (region.children && region.children.length > 3) {
      region.removeChild(region.firstChild);
    }
    var ttl = typeof duration === "number" && duration > 0 ? duration : 3200;
    global.setTimeout(function () {
      if (!toast.parentNode) return;
      toast.classList.add("is-leaving");
      global.setTimeout(function () {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 200);
    }, ttl);
  }

  function getApiBase() {
    if (root.DataService && typeof root.DataService.apiBase === "string") {
      return root.DataService.apiBase.replace(/\/+$/, "");
    }
    return "";
  }

  function extractErrorMessage(res, fallback) {
    if (res && res.data && typeof res.data === "object") {
      if (res.data.message) return String(res.data.message);
      if (res.data.code) return String(res.data.code);
    }
    if (res && res.message) return String(res.message);
    return fallback || "请求未成功，请稍后重试";
  }

  function apiFetchJson(path, options, timeoutMs) {
    var url = path;
    if (typeof path === "string" && path.charAt(0) === "/") {
      var base = getApiBase();
      if (base) {
        url = base + path;
      }
    }
    var fetchFn = (typeof global.fetch === "function") ? global.fetch.bind(global) : null;
    if (!fetchFn) {
      return Promise.resolve({
        ok: false,
        status: 0,
        data: null,
        aborted: false,
        message: "当前环境不支持网络请求"
      });
    }
    var controller = (typeof global.AbortController === "function") ? new global.AbortController() : null;
    var opts = options ? Object.assign({}, options) : {};
    if (controller) {
      opts.signal = controller.signal;
    }
    var timer = null;
    if (controller) {
      timer = global.setTimeout(function () {
        try {
          controller.abort();
        } catch (_err) {
          // Ignore abort errors
        }
      }, timeoutMs || 15000);
    }
    var cleanup = function (result) {
      if (timer !== null) {
        global.clearTimeout(timer);
        timer = null;
      }
      return result;
    };
    return Promise.resolve()
      .then(function () {
        return fetchFn(url, opts);
      })
      .then(function (res) {
        if (!res || typeof res.text !== "function") {
          return {
            ok: false,
            status: res && res.status ? res.status : 0,
            data: null,
            aborted: false,
            message: "服务器响应异常"
          };
        }
        return res.text().then(function (text) {
          var data = null;
          if (text) {
            try {
              data = JSON.parse(text);
            } catch (_parseErr) {
              data = null;
            }
          }
          return {
            ok: Boolean(res.ok),
            status: res.status || 0,
            data: data,
            aborted: false
          };
        });
      })
      .catch(function (err) {
        var aborted = Boolean(err && err.name === "AbortError");
        return {
          ok: false,
          status: 0,
          data: null,
          aborted: aborted,
          message: aborted ? "请求超时，请稍后重试" : "网络开小差了，请检查连接后重试"
        };
      })
      .then(cleanup);
  }

  function fetchImageBlob(url) {
    var fetchFn = (typeof global.fetch === "function") ? global.fetch.bind(global) : null;
    if (!fetchFn || !url) {
      return Promise.resolve(null);
    }
    return Promise.resolve()
      .then(function () {
        return fetchFn(url);
      })
      .then(function (res) {
        if (!res || !res.ok || typeof res.blob !== "function") {
          return null;
        }
        return res.blob();
      })
      .catch(function () {
        return null;
      });
  }

  function copyTextWithFallback(text, feedbackEl, hostEl, successMsg, fallbackMsg, fallbackAriaLabel) {
    var nav = typeof navigator !== "undefined" ? navigator : null;
    var applyResult = function (copied) {
      if (feedbackEl) {
        feedbackEl.textContent = copied ? successMsg : fallbackMsg;
        feedbackEl.hidden = false;
      }
      if (!copied && hostEl) {
        var box = hostEl.querySelector(".share-fallback-box");
        if (!box) {
          box = document.createElement("textarea");
          box.className = "share-fallback-box";
          box.readOnly = true;
          box.rows = 3;
          box.setAttribute("aria-label", fallbackAriaLabel || "可手动复制的文本");
          hostEl.appendChild(box);
        }
        box.value = text;
        box.style.height = "auto";
        box.style.height = Math.max(box.scrollHeight + 2, 74) + "px";
        try {
          box.focus();
          box.select();
          box.scrollTop = 0;
          if (typeof box.scrollIntoView === "function") {
            box.scrollIntoView({ block: "nearest" });
          }
        } catch (_err) {
          // Ignore selection failures
        }
      }
    };
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
      try {
        Promise.resolve(nav.clipboard.writeText(text))
          .then(function () {
            applyResult(true);
          })
          .catch(function () {
            var ok = execCommandCopyFallback(text);
            applyResult(ok);
          });
        return;
      } catch (_err) {
        // Fall through to execCommand fallback
      }
    }
    var fallbackOk = execCommandCopyFallback(text);
    applyResult(fallbackOk);
  }

  function buildInviteUrl() {
    var uid = state.userId || (root.DataService ? root.DataService.getOrCreateUserId() : "");
    var loc = global.location;
    if (!loc) {
      return "?ref=" + encodeURIComponent(uid);
    }
    var base = "";
    if (loc.origin && loc.origin !== "null" && typeof loc.pathname === "string") {
      base = loc.origin + loc.pathname;
    } else {
      base = String(loc.href || "").split("#")[0].split("?")[0];
    }
    var parts = [];
    var add = function (key, value) {
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(value).trim()));
      }
    };
    var existing = null;
    try {
      if (typeof global.URLSearchParams === "function") {
        existing = new global.URLSearchParams(typeof loc.search === "string" ? loc.search : "");
      }
    } catch (_err) {
      existing = null;
    }
    if (existing) {
      add("mode", existing.get("mode"));
      add("gameId", existing.get("gameId"));
    }
    add("ref", uid);
    return base + (parts.length > 0 ? "?" + parts.join("&") : "");
  }

  function copyInviteLinkWithFeedback(feedbackEl, hostEl) {
    var inviteUrl = buildInviteUrl();
    copyTextWithFallback(
      inviteUrl,
      feedbackEl,
      hostEl,
      "已复制邀请链接，快分享给好友一起来试衣猜价！",
      "当前浏览器限制自动剪贴板，请复制下方邀请链接分享给好友：",
      "可手动复制的邀请链接"
    );
  }

  /* ==========================================================================
     Finals Extensions: Hidden Set Collection & Unlock Banner
     ========================================================================== */

  function getHiddenSetsForGender(gender) {
    var cfg = state.h5Config || {};
    var map = cfg.hiddenSetsByGender || {};
    var key = gender === "male" ? "male" : "female";
    var list = map[key];
    return Array.isArray(list) ? list : [];
  }

  function findHiddenSetRule(gender, topId, bottomId) {
    if (!topId || !bottomId) return null;
    var list = getHiddenSetsForGender(gender);
    for (var i = 0; i < list.length; i += 1) {
      var rule = list[i];
      if (rule && rule.requiredTopId === topId && rule.requiredBottomId === bottomId) {
        return rule;
      }
    }
    return null;
  }

  function hiddenRuleToView(rule) {
    if (!rule || typeof rule !== "object") return null;
    return {
      setId: rule.setId ? String(rule.setId) : "",
      setTitle: rule.setTitle ? String(rule.setTitle) : "隐藏限定套装",
      plazaBadgeText: rule.plazaBadgeText ? String(rule.plazaBadgeText) : "✨ 隐藏限定",
      hairDesc: rule.hairDesc ? String(rule.hairDesc) : "",
      shoesDesc: rule.shoesDesc ? String(rule.shoesDesc) : "",
      poseDesc: rule.poseDesc ? String(rule.poseDesc) : "",
      transformImageUrl: rule.transformImageUrl ? String(rule.transformImageUrl) : ""
    };
  }

  function renderHiddenCollectionBadge() {
    if (!dom.hiddenCollectionBadge) return;
    var engine = root.MannequinEngine;
    if (!engine || typeof engine.getHiddenCollection !== "function") {
      dom.hiddenCollectionBadge.hidden = true;
      return;
    }
    var coll = null;
    try {
      coll = engine.getHiddenCollection();
    } catch (_err) {
      coll = null;
    }
    var totalRaw = coll && coll.total !== undefined && coll.total !== null ? Number(coll.total) : 0;
    var total = Number.isFinite(totalRaw) ? Math.max(0, Math.floor(totalRaw)) : 0;
    if (total <= 0) {
      dom.hiddenCollectionBadge.hidden = true;
      dom.hiddenCollectionBadge.textContent = "";
      return;
    }
    var unlockedIds = coll && Array.isArray(coll.unlockedIds) ? coll.unlockedIds : [];
    var unlockedCount = Math.min(unlockedIds.length, total);
    dom.hiddenCollectionBadge.hidden = false;
    dom.hiddenCollectionBadge.textContent = "🏆 隐藏图鉴 " + unlockedCount + "/" + total;
  }

  function handleHiddenSetUnlock(payload) {
    var rule = payload && payload.rule ? payload.rule : null;
    var title = rule && rule.setTitle ? String(rule.setTitle) : "隐藏限定套装";
    if (state.hiddenUnlockTimer) {
      clearTimeout(state.hiddenUnlockTimer);
      state.hiddenUnlockTimer = null;
    }
    state.hiddenUnlockNotice = {
      message: "🎉 恭喜解锁隐藏羁绊套装：" + title
    };
    renderHiddenCollectionBadge();
    renderStatusBanners();
    state.hiddenUnlockTimer = setTimeout(function () {
      state.hiddenUnlockTimer = null;
      state.hiddenUnlockNotice = null;
      renderStatusBanners();
    }, 4000);
  }

  /* ==========================================================================
     Finals Extensions: AI Stylist Capsule & Analysis Card
     ========================================================================== */

  function clampScoreValue(value, fallback) {
    var num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(100, Math.round(num)));
  }

  function hashString(str) {
    var text = String(str || "");
    var hash = 2166136261;
    for (var i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul ? Math.imul(hash, 16777619) : ((hash * 16777619) >>> 0);
    }
    return (hash >>> 0);
  }

  function deriveStylistEmotionTag(analysis) {
    if (!analysis) return "✨";
    if (analysis.hiddenSet) {
      var sid = String(analysis.hiddenSet.setId || "");
      if (sid.indexOf("FEMALE") !== -1 || sid.indexOf("COS") !== -1) return "🌌";
      if (sid.indexOf("MALE") !== -1 || sid.indexOf("STAGE") !== -1) return "🎤";
      return "✨";
    }
    var avg = (Number(analysis.slimmingScore || 0) + Number(analysis.colorScore || 0) + Number(analysis.sceneScore || 0)) / 3;
    if (avg >= 90) return "👑";
    if (avg >= 84) return "✨";
    if (avg >= 78) return "🔥";
    return "💫";
  }

  function buildLocalStylistAnalysis(pair, gender) {
    var top = pair && pair.top ? pair.top : null;
    var bottom = pair && pair.bottom ? pair.bottom : null;
    if (!top || !bottom) return null;
    var pricing = computeOutfitPricing(pair);
    var g = gender === "male" ? "male" : "female";
    var hiddenRule = findHiddenSetRule(g, top.itemId, bottom.itemId);
    var hiddenSet = hiddenRuleToView(hiddenRule);
    var topTags = Array.isArray(top.tags) ? top.tags : [];
    var bottomTags = Array.isArray(bottom.tags) ? bottom.tags : [];
    var commonTags = [];
    for (var i = 0; i < topTags.length; i += 1) {
      if (bottomTags.indexOf(topTags[i]) !== -1 && commonTags.indexOf(topTags[i]) === -1) {
        commonTags.push(topTags[i]);
      }
    }
    var seedKey = g + "|" + top.itemId + "|" + bottom.itemId;
    var topText = String(top.nameZh || "") + " " + topTags.join(" ");
    var bottomText = String(bottom.nameZh || "") + " " + bottomTags.join(" ");

    var keywordPoints = function (text) {
      var pts = 0;
      if (text.indexOf("高腰") !== -1) pts += 6;
      if (text.indexOf("显瘦") !== -1) pts += 5;
      if (text.indexOf("阔腿") !== -1) pts += 5;
      if (text.indexOf("A字") !== -1 || text.indexOf("a字") !== -1) pts += 4;
      if (text.indexOf("直筒") !== -1) pts += 4;
      if (text.indexOf("收腰") !== -1) pts += 4;
      if (text.indexOf("修身") !== -1) pts += 4;
      if (text.indexOf("半身裙") !== -1) pts += 3;
      if (text.indexOf("西装裤") !== -1) pts += 3;
      if (text.indexOf("长款") !== -1 || text.indexOf("长裙") !== -1) pts += 3;
      if (text.indexOf("百褶") !== -1) pts += 2;
      return pts;
    };
    var clamp99 = function (val) {
      return Math.max(70, Math.min(99, Math.round(val)));
    };
    var slimmingScore = clamp99(72 + keywordPoints(topText) + keywordPoints(bottomText) + (hashString(seedKey + "s") % 5));
    var colorSeed = (top.colorHex || top.color || "") + "|" + (bottom.colorHex || bottom.color || "");
    var colorScore = clamp99(78 + (hashString(colorSeed) % 17) + (top.color !== bottom.color ? 3 : 0));
    var sceneScore = clamp99(72 + Math.min(3, commonTags.length) * 6 + (hashString(seedKey + "c") % 6));

    var styleTitle;
    if (hiddenSet) {
      if (hiddenRule && hiddenRule.analysisOverride && hiddenRule.analysisOverride.styleTag) {
        styleTitle = String(hiddenRule.analysisOverride.styleTag);
      } else {
        styleTitle = "✨ 隐藏限定 · " + hiddenSet.setTitle;
      }
    } else {
      var combined = topText + " " + bottomText;
      if (combined.indexOf("派对") !== -1 || combined.indexOf("亮片") !== -1) {
        styleTitle = "派对吸睛焦点";
      } else if (combined.indexOf("通勤") !== -1 || combined.indexOf("西装") !== -1 || combined.indexOf("衬衫") !== -1) {
        styleTitle = g === "female" ? "都市松弛感千金" : "都市质感型男";
      } else if (combined.indexOf("运动") !== -1 || combined.indexOf("卫衣") !== -1 || combined.indexOf("街头") !== -1) {
        styleTitle = "轻运动活力玩家";
      } else if (top.color && bottom.color) {
        styleTitle = top.color + "×" + bottom.color + " 氛围感穿搭";
      } else {
        styleTitle = "百搭氛围感穿搭";
      }
    }

    var highlights = [];
    if (
      hiddenRule &&
      hiddenRule.analysisOverride &&
      Array.isArray(hiddenRule.analysisOverride.highlights) &&
      hiddenRule.analysisOverride.highlights.length > 0
    ) {
      highlights = hiddenRule.analysisOverride.highlights.slice(0, 3);
    }
    var topColor = top.color || top.colorHex || "主色";
    var bottomColor = bottom.color || bottom.colorHex || "配色";
    if (!highlights[0]) {
      highlights.push(
        top.nameZh + "的" + topColor + "与" + bottom.nameZh + "的" + bottomColor +
        "形成" + (top.color === bottom.color ? "同色系高级层次" : "冷暖撞色层次") + "，镜头里质感一眼出挑。"
      );
    }
    if (!highlights[1]) {
      var bottomLower = String(bottom.nameZh || "");
      var waistWord = bottomLower.indexOf("高腰") !== -1 ? "高腰剪裁"
        : (bottomLower.indexOf("A字") !== -1 || bottomLower.indexOf("a字") !== -1 ? "A字裙摆剪裁"
          : (bottomLower.indexOf("百褶") !== -1 ? "百褶层次" : "利落腰线设计"));
      highlights.push(
        top.nameZh + "搭配" + bottom.nameZh + "，" + waistWord + "自然抬高视觉腰线，上短下长比例更显高显瘦。"
      );
    }
    if (!highlights[2]) {
      var sceneWordsList = [];
      var tagPool = commonTags.concat(topTags, bottomTags);
      for (var ti = 0; ti < tagPool.length && sceneWordsList.length < 3; ti += 1) {
        if (tagPool[ti] && sceneWordsList.indexOf(tagPool[ti]) === -1) {
          sceneWordsList.push(tagPool[ti]);
        }
      }
      var sceneWords = sceneWordsList.length > 0 ? sceneWordsList.join("、") : "通勤、约会、出街";
      highlights.push(
        "材质与配色互相托举，在 " + sceneWords + " 场景都能轻松拿捏，出片率稳稳在线。"
      );
    }
    while (highlights.length < 3) {
      highlights.push("整体搭配协调耐看，细节层次丰富，很值得入手。");
    }

    var buyReason = "「" + styleTitle + "」" + top.nameZh + " 搭配 " + bottom.nameZh +
      "，原价 $" + pricing.origTotalUsd.toFixed(2) + "，折后仅 $" + pricing.promoTotalUsd.toFixed(2) +
      "，立省 $" + Math.max(0, roundUsd(pricing.origTotalUsd - pricing.promoTotalUsd)).toFixed(2) + "。";

    var analysis = {
      styleTitle: styleTitle,
      colorScore: colorScore,
      slimmingScore: slimmingScore,
      sceneScore: sceneScore,
      highlights: highlights.slice(0, 3),
      origTotalUsd: pricing.origTotalUsd,
      promoTotalUsd: pricing.promoTotalUsd,
      savedUsd: roundUsd(Math.max(0, pricing.origTotalUsd - pricing.promoTotalUsd)),
      buyReason: buyReason,
      hiddenSet: hiddenSet,
      items: pricing.items || [top, bottom],
      fromApi: false
    };
    analysis.emotionTag = deriveStylistEmotionTag(analysis);
    return analysis;
  }

  function buildLocalSingleEvaluation(guessEval, pricing, item, gender) {
    var g = gender === "male" ? "male" : "female";
    var safeItem = item || {};
    var itemName = safeItem.nameZh || safeItem.itemId || "时尚单品";
    var itemTags = Array.isArray(safeItem.tags) ? safeItem.tags : [];
    var grade = String((guessEval && guessEval.grade) || "B").toUpperCase();
    var gradeBaseMap = { S: 94, A: 90, B: 86, C: 82 };
    var baseScore = gradeBaseMap[grade] || 86;
    var seedKey = g + "|" + (safeItem.itemId || "") + "|" + grade;
    var clamp99 = function (val) {
      return Math.max(75, Math.min(99, Math.round(val)));
    };
    var itemText = String(itemName) + " " + itemTags.join(" ");
    var keywordPts = 0;
    if (itemText.indexOf("高腰") !== -1) keywordPts += 4;
    if (itemText.indexOf("显瘦") !== -1) keywordPts += 4;
    if (itemText.indexOf("修身") !== -1 || itemText.indexOf("收腰") !== -1) keywordPts += 4;
    if (itemText.indexOf("阔腿") !== -1 || itemText.indexOf("直筒") !== -1) keywordPts += 3;
    if (itemText.indexOf("A字") !== -1 || itemText.indexOf("a字") !== -1) keywordPts += 3;
    if (itemText.indexOf("针织") !== -1 || itemText.indexOf("毛衣") !== -1) keywordPts += 3;

    var colorScore = clamp99(baseScore + (hashString(seedKey + "c") % 4));
    var slimmingScore = clamp99(baseScore - 2 + Math.min(5, keywordPts) + (hashString(seedKey + "s") % 3));
    var sceneScore = clamp99(baseScore + (hashString(seedKey + "e") % 4));
    var styleTitle = itemName + "·单件造型";

    var gradePraiseMap = {
      S: "猜价误差极小，眼光和这件单品的质感一样精准，闭眼入也不出错。",
      A: "一眼锁定超值好物，选品直觉稳稳在线，单穿就很有记忆点。",
      B: "价格敏感度在线，挑到的这件单品性价比很高，日常出镜率拉满。",
      C: "风格态度满分，这件单品单穿就能撑起整身造型，越看越耐看。"
    };
    var tagWords = itemTags.slice(0, 3).join("、");
    var highlights = [
      itemName + "的" + (safeItem.color ? "整体配色" : "版型轮廓") + "干净利落，单穿就能把质感与气色一起提亮。",
      "利落单品轮廓自带高级感，日常通勤与周末出街都能轻松驾驭" +
        (tagWords ? "，贴合" + tagWords + "风格" : "") + "。"
    ];
    highlights.push(gradePraiseMap[grade] || gradePraiseMap.B);

    var pricingSafe = pricing || { origTotalUsd: 0, promoTotalUsd: 0, items: [safeItem] };
    var origUsd = roundUsd(pricingSafe.origTotalUsd);
    var promoUsd = roundUsd(pricingSafe.promoTotalUsd);
    var savedUsd = roundUsd(Math.max(0, origUsd - promoUsd));
    var buyReason = "「" + styleTitle + "」" + itemName + " 单件造型，原价 $" + origUsd.toFixed(2) +
      "，折后仅 $" + promoUsd.toFixed(2) + "，立省 $" + savedUsd.toFixed(2) + "。";

    var evaluation = {
      guessPrice: guessEval ? guessEval.guessPrice : promoUsd,
      origTotalUsd: origUsd,
      promoTotalUsd: promoUsd,
      savingsUsd: savedUsd,
      errorRate: guessEval ? guessEval.errorRate : 0,
      errorPct: guessEval ? guessEval.errorPct : 0,
      grade: grade,
      direction: guessEval ? guessEval.direction : "exact",
      title: guessEval ? guessEval.title : "时尚穿搭玩家",
      comment: guessEval ? guessEval.comment : "",
      emotionTag: guessEval ? guessEval.emotionTag : "✨",
      discountRatioText: guessEval ? guessEval.discountRatioText : "超值特惠",
      styleTitle: styleTitle,
      colorScore: colorScore,
      slimmingScore: slimmingScore,
      sceneScore: sceneScore,
      highlights: highlights,
      buyReason: buyReason,
      hiddenSet: null,
      items: Array.isArray(pricingSafe.items) && pricingSafe.items.length > 0 ? pricingSafe.items : [safeItem],
      fromApi: false
    };
    evaluation.emotionTag = evaluation.emotionTag || deriveStylistEmotionTag(evaluation);
    return evaluation;
  }

  function normalizeHiddenSetView(raw) {
    if (!raw || typeof raw !== "object") return null;
    var setId = raw.setId ? String(raw.setId) : "";
    if (!setId) return null;
    return {
      setId: setId,
      setTitle: raw.setTitle ? String(raw.setTitle) : "隐藏限定套装",
      plazaBadgeText: raw.plazaBadgeText ? String(raw.plazaBadgeText) : "✨ 隐藏限定",
      hairDesc: raw.hairDesc ? String(raw.hairDesc) : "",
      shoesDesc: raw.shoesDesc ? String(raw.shoesDesc) : "",
      poseDesc: raw.poseDesc ? String(raw.poseDesc) : "",
      transformImageUrl: raw.transformImageUrl ? String(raw.transformImageUrl) : ""
    };
  }

  function normalizeAnalysisResult(raw, localFallback) {
    var fallback = localFallback || {
      styleTitle: "百搭氛围感穿搭",
      colorScore: 84,
      slimmingScore: 84,
      sceneScore: 84,
      highlights: ["整体搭配协调耐看，很值得入手。"],
      origTotalUsd: 0,
      promoTotalUsd: 0,
      savedUsd: 0,
      buyReason: "",
      hiddenSet: null,
      items: [],
      emotionTag: "✨"
    };
    if (!raw || typeof raw !== "object") {
      return fallback;
    }
    var highlights = Array.isArray(raw.highlights)
      ? raw.highlights.filter(function (item) { return typeof item === "string" && item.trim(); }).map(function (item) { return item.trim(); }).slice(0, 3)
      : [];
    while (highlights.length < 3) {
      highlights.push(fallback.highlights[highlights.length] || "整体搭配协调耐看，细节层次丰富，很值得入手。");
    }
    var toFinite = function (value, def) {
      var num = Number(value);
      return Number.isFinite(num) ? num : def;
    };
    var hiddenView = raw.hiddenSet ? normalizeHiddenSetView(raw.hiddenSet) : null;
    var analysis = {
      styleTitle: (typeof raw.styleTitle === "string" && raw.styleTitle.trim()) ? raw.styleTitle.trim() : fallback.styleTitle,
      colorScore: clampScoreValue(raw.colorScore, fallback.colorScore),
      slimmingScore: clampScoreValue(raw.slimmingScore, fallback.slimmingScore),
      sceneScore: clampScoreValue(raw.sceneScore, fallback.sceneScore),
      highlights: highlights,
      origTotalUsd: roundUsd(toFinite(raw.origTotalUsd, fallback.origTotalUsd)),
      promoTotalUsd: roundUsd(toFinite(raw.promoTotalUsd, fallback.promoTotalUsd)),
      savedUsd: roundUsd(toFinite(raw.savedUsd, fallback.savedUsd)),
      buyReason: (typeof raw.buyReason === "string" && raw.buyReason.trim()) ? raw.buyReason.trim() : fallback.buyReason,
      hiddenSet: hiddenView || fallback.hiddenSet || null,
      items: fallback.items || [],
      fromApi: true
    };
    analysis.emotionTag = deriveStylistEmotionTag(analysis);
    return analysis;
  }

  function showStylistLoading() {
    if (!dom.stylistCapsule) return;
    dom.stylistCapsule.hidden = false;
    if (dom.stylistCapsuleEmoji) dom.stylistCapsuleEmoji.textContent = "✨";
    if (dom.stylistCapsuleTitle) dom.stylistCapsuleTitle.textContent = "AI 造型师正在夸夸这套搭配…";
    if (dom.stylistCapsuleHidden) {
      dom.stylistCapsuleHidden.hidden = true;
      dom.stylistCapsuleHidden.textContent = "";
    }
    if (dom.stylistCapsuleScores) {
      clearChildren(dom.stylistCapsuleScores);
      dom.stylistCapsuleScores.appendChild(el("span", "stylist-capsule-loading-text", "显瘦 -- · 配色 -- · 场景 --"));
    }
    if (dom.mannequinColumn && dom.mannequinColumn.classList) {
      dom.mannequinColumn.classList.add("has-stylist-capsule");
    }
  }

  function applyStylistAnalysis(analysis, key) {
    if (!analysis) return;
    state.stylistAnalysis = analysis;
    state.stylistKey = key || "";
    if (state.stylistLoadingKey === key) {
      state.stylistLoadingKey = "";
    }
    if (dom.stylistCapsule) {
      dom.stylistCapsule.hidden = false;
      if (dom.stylistCapsuleEmoji) dom.stylistCapsuleEmoji.textContent = analysis.emotionTag || "✨";
      if (dom.stylistCapsuleTitle) dom.stylistCapsuleTitle.textContent = analysis.styleTitle || "AI 造型师推荐";
      if (dom.stylistCapsuleHidden) {
        if (analysis.hiddenSet) {
          dom.stylistCapsuleHidden.hidden = false;
          dom.stylistCapsuleHidden.textContent = "✨ 隐藏限定 · " + (analysis.hiddenSet.setTitle || "隐藏套装");
          dom.stylistCapsuleHidden.title = analysis.hiddenSet.setTitle || "隐藏限定";
        } else {
          dom.stylistCapsuleHidden.hidden = true;
          dom.stylistCapsuleHidden.textContent = "";
          dom.stylistCapsuleHidden.removeAttribute("title");
        }
      }
      if (dom.stylistCapsuleScores) {
        clearChildren(dom.stylistCapsuleScores);
        var chips = [
          { label: "显瘦", value: analysis.slimmingScore },
          { label: "配色", value: analysis.colorScore },
          { label: "场景", value: analysis.sceneScore }
        ];
        for (var i = 0; i < chips.length; i += 1) {
          var chip = el("span", "stylist-score-chip");
          chip.appendChild(el("span", null, chips[i].label + " " + chips[i].value));
          var bar = el("span", "stylist-score-chip-bar");
          var fill = el("span", "stylist-score-chip-fill");
          fill.style.width = Math.max(0, Math.min(100, Number(chips[i].value) || 0)) + "%";
          bar.appendChild(fill);
          chip.appendChild(bar);
          dom.stylistCapsuleScores.appendChild(chip);
        }
      }
      var ariaParts = [analysis.styleTitle || "AI 造型师推荐"];
      if (analysis.hiddenSet) ariaParts.push("隐藏限定 " + (analysis.hiddenSet.setTitle || ""));
      ariaParts.push("显瘦 " + analysis.slimmingScore + "，配色 " + analysis.colorScore + "，场景 " + analysis.sceneScore);
      dom.stylistCapsule.setAttribute("aria-label", ariaParts.join("，"));
    }
    if (dom.mannequinColumn && dom.mannequinColumn.classList) {
      dom.mannequinColumn.classList.add("has-stylist-capsule");
    }
    if (state.stylistCardOpen) {
      renderStylistCard();
    }
  }

  function hideStylistCapsuleAndCard() {
    state.stylistKey = "";
    state.stylistLoadingKey = "";
    state.stylistAnalysis = null;
    state.stylistTopId = "";
    state.stylistBottomId = "";
    state.stylistCardOpen = false;
    if (dom.stylistCapsule) {
      dom.stylistCapsule.hidden = true;
      dom.stylistCapsule.setAttribute("aria-expanded", "false");
    }
    if (dom.stylistCard) {
      dom.stylistCard.hidden = true;
    }
    if (dom.mannequinColumn && dom.mannequinColumn.classList) {
      dom.mannequinColumn.classList.remove("has-stylist-capsule");
    }
  }

  function renderStylistCard() {
    if (!dom.stylistCard || !dom.stylistCardBody) return;
    clearChildren(dom.stylistCardBody);
    var analysis = state.stylistAnalysis;
    if (!analysis) {
      dom.stylistCard.hidden = true;
      return;
    }
    var pricing = computeOutfitPricing(getEquippedOutfitPair());
    var items = Array.isArray(analysis.items) && analysis.items.length > 0 ? analysis.items : (pricing.items || []);
    var origUsd = roundUsd(analysis.origTotalUsd != null ? analysis.origTotalUsd : pricing.origTotalUsd);
    var promoUsd = roundUsd(analysis.promoTotalUsd != null ? analysis.promoTotalUsd : pricing.promoTotalUsd);
    var savedUsd = roundUsd(analysis.savedUsd != null ? analysis.savedUsd : Math.max(0, origUsd - promoUsd));

    var head = el("div", "stylist-card-head");
    head.appendChild(el("span", "stylist-card-emoji", analysis.emotionTag || "✨"));
    head.appendChild(el("h3", "stylist-card-title", analysis.styleTitle || "AI 造型师推荐"));
    dom.stylistCardBody.appendChild(head);

    if (analysis.hiddenSet) {
      var hiddenPanel = el("div", "stylist-hidden-panel");
      hiddenPanel.appendChild(el("div", "stylist-hidden-title", "✨ 隐藏限定 · " + (analysis.hiddenSet.setTitle || "隐藏限定套装")));
      var descParts = [];
      if (analysis.hiddenSet.hairDesc) descParts.push("发型：" + analysis.hiddenSet.hairDesc);
      if (analysis.hiddenSet.shoesDesc) descParts.push("鞋履：" + analysis.hiddenSet.shoesDesc);
      if (analysis.hiddenSet.poseDesc) descParts.push("Pose：" + analysis.hiddenSet.poseDesc);
      if (descParts.length > 0) {
        hiddenPanel.appendChild(el("p", "stylist-hidden-desc", descParts.join(" · ")));
      }
      dom.stylistCardBody.appendChild(hiddenPanel);
    }

    var highlightsList = el("ul", "stylist-highlights");
    var highlights = Array.isArray(analysis.highlights) ? analysis.highlights : [];
    for (var i = 0; i < highlights.length; i += 1) {
      highlightsList.appendChild(el("li", "stylist-highlight-item", highlights[i]));
    }
    dom.stylistCardBody.appendChild(highlightsList);

    var scoresList = el("div", "stylist-scores-list");
    var scoreRows = [
      { label: "显瘦", value: analysis.slimmingScore, cls: "slimming" },
      { label: "配色", value: analysis.colorScore, cls: "color" },
      { label: "场景", value: analysis.sceneScore, cls: "scene" }
    ];
    for (var s = 0; s < scoreRows.length; s += 1) {
      var row = el("div", "stylist-score-row stylist-score-row--" + scoreRows[s].cls);
      row.appendChild(el("span", null, scoreRows[s].label));
      var track = el("span", "stylist-score-track");
      var fill = el("span", "stylist-score-fill");
      fill.style.width = Math.max(0, Math.min(100, Number(scoreRows[s].value) || 0)) + "%";
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el("strong", null, String(scoreRows[s].value)));
      scoresList.appendChild(row);
    }
    dom.stylistCardBody.appendChild(scoresList);

    var pricePanel = el("div", "stylist-price-panel");
    for (var p = 0; p < items.length; p += 1) {
      var it = items[p];
      if (!it) continue;
      var itemRow = el("div", "stylist-price-row");
      itemRow.appendChild(el("span", null, it.nameZh || it.itemId || "单品"));
      itemRow.appendChild(el(
        "span",
        null,
        formatUsd(it.origPriceUsd) + " → " + formatUsd(it.priceUsd)
      ));
      pricePanel.appendChild(itemRow);
    }
    var totalRow = el("div", "stylist-price-row");
    totalRow.appendChild(el("span", null, "组合价"));
    totalRow.appendChild(el("strong", null, formatUsd(origUsd) + " → " + formatUsd(promoUsd)));
    pricePanel.appendChild(totalRow);
    var saveRow = el("div", "stylist-price-row");
    saveRow.appendChild(el("span", null, "组合立省"));
    saveRow.appendChild(el("strong", "stylist-price-save", formatUsd(savedUsd)));
    pricePanel.appendChild(saveRow);
    dom.stylistCardBody.appendChild(pricePanel);

    if (analysis.buyReason) {
      dom.stylistCardBody.appendChild(el("p", "stylist-buy-reason", analysis.buyReason));
    }

    var actionsRow = el("div", "stylist-card-actions");
    var buyBtn = el("button", "btn-primary stylist-buy-btn", "🛒 一键买同款");
    buyBtn.type = "button";
    buyBtn.id = "btn-stylist-buy";
    buyBtn.addEventListener("click", function () {
      var pairNow = getEquippedOutfitPair();
      if (!pairNow.ready) {
        showToast("请先完成一套上衣 + 下装搭配", "warn");
        return;
      }
      closeStylistCard(false);
      openCheckoutDrawer({ items: pairNow.items, source: "stylist" });
    });
    actionsRow.appendChild(buyBtn);
    dom.stylistCardBody.appendChild(actionsRow);
    dom.stylistCard.hidden = false;
  }

  function openStylistCard() {
    if (!state.stylistAnalysis || !dom.stylistCard) return;
    state.stylistCardOpen = true;
    renderStylistCard();
    if (dom.stylistCapsule) {
      dom.stylistCapsule.setAttribute("aria-expanded", "true");
    }
  }

  function closeStylistCard(restoreFocus) {
    state.stylistCardOpen = false;
    if (dom.stylistCard) {
      dom.stylistCard.hidden = true;
    }
    if (dom.stylistCapsule) {
      dom.stylistCapsule.setAttribute("aria-expanded", "false");
    }
    if (restoreFocus && dom.stylistCapsule && !dom.stylistCapsule.hidden) {
      restoreModalFocus(dom.stylistCapsule);
    }
  }

  function toggleStylistCard() {
    if (!state.stylistAnalysis) return;
    if (state.stylistCardOpen) {
      closeStylistCard(false);
    } else {
      openStylistCard();
    }
  }

  function refreshStylistAnalysisForCurrentOutfit() {
    var pair = getEquippedOutfitPair();
    if (!pair.top || !pair.bottom) {
      state.stylistSeq += 1;
      hideStylistCapsuleAndCard();
      return;
    }
    var gender = state.mannequinGender === "male" ? "male" : "female";
    var key = gender + "|" + pair.top.itemId + "|" + pair.bottom.itemId;
    if (state.stylistKey === key && state.stylistAnalysis) {
      return;
    }
    if (state.stylistLoadingKey === key) {
      return;
    }
    state.stylistSeq += 1;
    var seq = state.stylistSeq;
    if (state.stylistCardOpen) {
      closeStylistCard(false);
    }
    state.stylistLoadingKey = key;
    var local = buildLocalStylistAnalysis(pair, gender);
    if (!local) {
      hideStylistCapsuleAndCard();
      return;
    }
    var ds = root.DataService;
    if (ds && ds.mode === "api" && typeof ds.analyzeOutfit === "function") {
      showStylistLoading();
      Promise.resolve(ds.analyzeOutfit({
        gender: gender,
        topId: pair.top.itemId,
        bottomId: pair.bottom.itemId
      })).then(function (raw) {
        if (seq !== state.stylistSeq) return;
        var currentPair = getEquippedOutfitPair();
        if (!currentPair.top || !currentPair.bottom) return;
        var currentKey = gender + "|" + currentPair.top.itemId + "|" + currentPair.bottom.itemId;
        if (currentKey !== key) return;
        var fallbackForCurrent = (currentPair.top.itemId === pair.top.itemId && currentPair.bottom.itemId === pair.bottom.itemId)
          ? local
          : buildLocalStylistAnalysis(currentPair, gender);
        var finalAnalysis = normalizeAnalysisResult(raw, fallbackForCurrent || local);
        state.stylistTopId = currentPair.top.itemId;
        state.stylistBottomId = currentPair.bottom.itemId;
        applyStylistAnalysis(finalAnalysis, key);
      }).catch(function () {
        if (seq !== state.stylistSeq) return;
        state.stylistTopId = pair.top.itemId;
        state.stylistBottomId = pair.bottom.itemId;
        applyStylistAnalysis(local, key);
      });
      return;
    }
    state.stylistTopId = pair.top.itemId;
    state.stylistBottomId = pair.bottom.itemId;
    applyStylistAnalysis(local, key);
  }

  /* ==========================================================================
     Finals Extensions: Gift Result Deal, Referral Claim & Result Extras
     ========================================================================== */

  function buildWinOutfitDealText(tier, pricing) {
    if (!pricing) return "";
    var orig = roundUsd(pricing.origTotalUsd);
    var promo = roundUsd(pricing.promoTotalUsd);
    var reward = tier && tier.reward ? tier.reward : null;
    if (reward && String(reward.type || "").toLowerCase() === "coupon") {
      var value = Math.max(0, Number(reward.value) || 0);
      var minSpend = Math.max(0, Number(reward.min_spend) || 0);
      if (promo >= minSpend) {
        var couponSaved = Math.min(value, promo);
        var finalPay = roundUsd(Math.max(0, promo - couponSaved));
        return "本套原价 " + formatUsd(orig) + " → 大促折后 " + formatUsd(promo) + " → 叠券到手仅 " + formatUsd(finalPay) + "！";
      }
      return "券未达门槛，本套折后 " + formatUsd(promo) + "（原价 " + formatUsd(orig) + "）";
    }
    if (reward) {
      var typeLabel = String(reward.type || "").toLowerCase() === "free_shipping"
        ? "免邮权益"
        : (String(reward.type || "").toLowerCase() === "points" ? "积分权益" : "礼盒权益");
      return "本套原价 " + formatUsd(orig) + " → 大促折后 " + formatUsd(promo) + "（已获" + typeLabel + "）";
    }
    return "本套原价 " + formatUsd(orig) + " → 大促折后 " + formatUsd(promo);
  }

  function appendResultExtraActionButtons(actionsRow, cardEl, feedbackEl, snap) {
    if (!actionsRow) return;
    var posterBtn = el("button", "btn-secondary result-extra-btn", "📸 生成炫耀海报");
    posterBtn.type = "button";
    posterBtn.id = "btn-result-poster";
    posterBtn.addEventListener("click", function () {
      openPosterModal(snap);
    });
    actionsRow.appendChild(posterBtn);

    var inviteBtn = el("button", "btn-secondary result-extra-btn", "🔗 复制邀请链");
    inviteBtn.type = "button";
    inviteBtn.id = "btn-result-invite";
    inviteBtn.addEventListener("click", function () {
      copyInviteLinkWithFeedback(feedbackEl, cardEl);
    });
    actionsRow.appendChild(inviteBtn);

    var plazaBtn = el("button", "btn-secondary result-extra-btn", "🏆 投稿上穿搭榜");
    plazaBtn.type = "button";
    plazaBtn.id = "btn-result-plaza";
    plazaBtn.addEventListener("click", function () {
      navigateToPlaza(snap);
    });
    actionsRow.appendChild(plazaBtn);
  }

  function syncChancesFromRewards() {
    var ds = root.DataService;
    if (!ds || ds.mode !== "api" || typeof ds.refreshRewards !== "function" || !state.userId) {
      return Promise.resolve(null);
    }
    var uid = state.userId;
    return Promise.resolve(ds.refreshRewards(uid)).then(function (rewards) {
      if (!rewards || state.userId !== uid) return rewards;
      if (rewards.remainingChances !== undefined && rewards.remainingChances !== null) {
        var next = Number(rewards.remainingChances);
        if (Number.isFinite(next)) {
          state.remainingChances = Math.max(0, Math.floor(next));
          renderCornerMeta();
          if (dom.giftBoxModal && !dom.giftBoxModal.hidden) {
            renderGiftModal();
          }
          renderStatusBanners();
        }
      }
      return rewards;
    }).catch(function () {
      return null;
    });
  }

  function maybeClaimReferral() {
    if (!state.refInviter || !root.DataService || root.DataService.mode !== "api") return;
    if (state.referralClaimInFlight || state.referralClaimSettled) return;
    var inviter = String(state.refInviter).trim();
    var visitor = String(state.userId || "").trim();
    if (!inviter || !visitor || inviter === visitor) return;
    var pair = getEquippedOutfitPair();
    if (!pair.top && !pair.bottom) return;
    var storageKey = "ootd_ref_claimed_" + inviter + "_" + visitor;
    if (safeStorageGet(storageKey)) {
      state.referralClaimSettled = true;
      state.inviteBannerVisible = false;
      renderStatusBanners();
      return;
    }
    var ds = root.DataService;
    if (typeof ds.claimReferral !== "function") return;
    state.referralClaimInFlight = true;
    Promise.resolve(ds.claimReferral(inviter, visitor)).catch(function () {
      return null;
    }).then(function (res) {
      state.referralClaimInFlight = false;
      if (res && res.ok && res.granted) {
        state.referralClaimSettled = true;
        state.inviteBannerVisible = false;
        safeStorageSet(storageKey, "1");
        showToast("🎉 助力成功，好友获得 +1 次拆盒机会！", "ok", 3600);
        renderStatusBanners();
        syncChancesFromRewards();
        return;
      }
      if (res && res.ok && !res.granted) {
        // already_claimed / cap_reached: stay silent and avoid repeating
        state.referralClaimSettled = true;
        state.inviteBannerVisible = false;
        safeStorageSet(storageKey, "1");
        renderStatusBanners();
        return;
      }
      if (res && res.reason === "self_referral") {
        state.referralClaimSettled = true;
        state.inviteBannerVisible = false;
        renderStatusBanners();
        return;
      }
      // Transient failure / null: allow retrying on the next outfit mutation.
    });
  }

  /* ==========================================================================
     Finals Extensions: Cart Drawer, Easter Eggs & Imported Try-on
     ========================================================================== */

  function findLocalCatalogItemAnywhere(itemId) {
    if (!itemId) return null;
    var catalog = getActiveGenderCatalog();
    if (catalog.itemsById && catalog.itemsById[itemId]) {
      return catalog.itemsById[itemId];
    }
    var mock = root.MockData || {};
    var pools = [];
    if (Array.isArray(mock.CATALOG_ITEMS)) pools = pools.concat(mock.CATALOG_ITEMS);
    if (Array.isArray(mock.SUPPLEMENTAL_ITEMS)) pools = pools.concat(mock.SUPPLEMENTAL_ITEMS);
    for (var i = 0; i < pools.length; i += 1) {
      if (pools[i] && pools[i].itemId === itemId) {
        return pools[i];
      }
    }
    return null;
  }

  function buildLocalCartFallbackItems(gender) {
    var g = gender === "male" ? "male" : "female";
    var catalog = getActiveGenderCatalog();
    var items = [];
    var seen = {};
    var push = function (entry) {
      if (!entry || !entry.itemId || seen[entry.itemId]) return;
      seen[entry.itemId] = true;
      items.push(entry);
    };

    for (var e = 0; e < LOCAL_EGG_DEFS.length; e += 1) {
      var def = LOCAL_EGG_DEFS[e];
      if (def.gender !== g) continue;
      var baseId = def.slot === "top" ? def.equipTopId : def.equipBottomId;
      var base = findLocalCatalogItemAnywhere(baseId);
      var fallbackPrice = def.slot === "top" ? 22.99 : 19.99;
      var fallbackOrig = def.slot === "top" ? 29.99 : 27.99;
      var price = base && Number.isFinite(Number(base.priceUsd)) && Number(base.priceUsd) > 0
        ? Number(base.priceUsd)
        : fallbackPrice;
      var orig = base && Number.isFinite(Number(base.origPriceUsd)) && Number(base.origPriceUsd) > 0
        ? Number(base.origPriceUsd)
        : fallbackOrig;
      if (orig < price) orig = price;
      push({
        itemId: def.itemId,
        nameZh: def.nameZh,
        gender: def.gender,
        slot: def.slot,
        priceUsd: roundUsd(price),
        origPriceUsd: roundUsd(orig),
        colorHex: (base && base.colorHex) || "#8E9AAF",
        thumbUrl: def.thumbUrl,
        isEasterEgg: true,
        eggTag: def.eggTag,
        cropped: false,
        custom: false,
        source: "egg",
        equipTopId: def.equipTopId,
        equipBottomId: def.equipBottomId,
        cropMode: null,
        color: base ? base.color : "",
        silhouette: base ? base.silhouette : "",
        tags: base && Array.isArray(base.tags) ? base.tags : []
      });
    }

    var appendCatalog = function (list) {
      var arr = Array.isArray(list) ? list : [];
      for (var i = 0; i < arr.length; i += 1) {
        var it = arr[i];
        if (!it || !it.itemId) continue;
        if (it.slot !== "top" && it.slot !== "bottom") continue;
        push({
          itemId: it.itemId,
          nameZh: it.nameZh,
          gender: g,
          slot: it.slot,
          priceUsd: roundUsd(it.priceUsd),
          origPriceUsd: roundUsd(it.origPriceUsd),
          colorHex: it.colorHex || "",
          thumbUrl: it.thumbUrl || "",
          isEasterEgg: false,
          eggTag: null,
          cropped: false,
          custom: false,
          source: "builtin",
          equipTopId: null,
          equipBottomId: null,
          cropMode: null,
          color: it.color || "",
          silhouette: it.silhouette || "",
          tags: Array.isArray(it.tags) ? it.tags : []
        });
      }
    };
    appendCatalog(catalog.topItems);
    appendCatalog(catalog.bottomItems);
    return items;
  }

  function renderCartLoading() {
    if (!dom.cartList) return;
    clearChildren(dom.cartList);
    if (dom.cartOfflineNote) dom.cartOfflineNote.hidden = true;
    dom.cartList.appendChild(el("div", "cart-empty", "正在加载购物车单品..."));
  }

  function buildCartThumbFallback(item) {
    if (root.MannequinEngine && typeof root.MannequinEngine.buildGarmentThumbnailSvg === "function") {
      try {
        var svg = root.MannequinEngine.buildGarmentThumbnailSvg(item);
        if (svg) return svg;
      } catch (_err) {
        // Fall through to emoji placeholder
      }
    }
    return el("span", "cart-item-thumb-fallback", "👗");
  }

  function findCartItemById(itemId) {
    var list = Array.isArray(state.cartItems) ? state.cartItems : [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].itemId === itemId) return list[i];
    }
    return null;
  }

  function createCartItemElement(item) {
    var source = item.source || (item.isEasterEgg ? "egg" : (item.custom ? "import" : "builtin"));
    var isEgg = Boolean(item.isEasterEgg || source === "egg");
    var isImport = source === "import" || Boolean(item.custom);
    var card = el("div", "cart-item" + (isEgg ? " is-egg" : ""));

    var thumb = el("div", "cart-item-thumb");
    var thumbRaw = item.thumbUrl ? String(item.thumbUrl) : "";
    var resolvedThumb = thumbRaw && root.DataService && typeof root.DataService.resolveAssetUrl === "function"
      ? root.DataService.resolveAssetUrl(thumbRaw)
      : thumbRaw;
    if (resolvedThumb) {
      var img = document.createElement("img");
      img.alt = (item.nameZh || "购物车单品") + " 缩略图";
      img.decoding = "async";
      img.src = resolvedThumb;
      img.onerror = function () {
        img.onerror = null;
        if (!thumb) return;
        clearChildren(thumb);
        thumb.appendChild(buildCartThumbFallback(item));
      };
      thumb.appendChild(img);
    } else {
      thumb.appendChild(buildCartThumbFallback(item));
    }
    card.appendChild(thumb);

    var main = el("div", "cart-item-main");
    main.appendChild(el("div", "cart-item-name", item.nameZh || item.itemId || "未命名单品"));

    var badges = el("div", "cart-item-badges");
    if (isEgg) {
      badges.appendChild(el("span", "cart-egg-badge", "✨ 彩蛋限定"));
      if (item.eggTag) {
        badges.appendChild(el("span", "cart-egg-tag", item.eggTag));
      }
    }
    var sourceLabel = source === "egg" ? "彩蛋" : (isImport ? "我的导入" : "内置精选");
    var sourceBadge = el("span", "cart-source-badge" + (isImport ? " is-import" : ""), "来源：" + sourceLabel);
    badges.appendChild(sourceBadge);
    main.appendChild(badges);

    var priceRow = el("div", "cart-price-row");
    priceRow.appendChild(el("span", "cart-price-now", formatUsd(item.priceUsd)));
    if (Number(item.origPriceUsd) > Number(item.priceUsd)) {
      priceRow.appendChild(el("span", "cart-price-orig", formatUsd(item.origPriceUsd)));
    }
    main.appendChild(priceRow);

    if (isImport && item.cropMode === "java-fallback") {
      main.appendChild(el("div", "cart-crop-note", "轻量裁剪 · 引擎离线降级生成"));
    }

    card.appendChild(main);

    var actionBtn = el("button", "cart-item-action");
    actionBtn.type = "button";
    actionBtn.setAttribute("data-cart-item-id", item.itemId || "");
    if (isImport) {
      actionBtn.setAttribute("data-cart-action", "tryon");
      var busy = Boolean(state.cartTryon && state.cartTryon.itemId === item.itemId);
      actionBtn.textContent = busy ? (state.cartTryon.label || "生成中...") : "生成试穿图";
      actionBtn.disabled = Boolean(state.cartTryon);
      actionBtn.addEventListener("click", function () {
        startCartImportTryon(item);
      });
    } else {
      actionBtn.setAttribute("data-cart-action", "wear");
      actionBtn.textContent = "一键试穿";
      actionBtn.disabled = Boolean(state.cartTryon);
      actionBtn.addEventListener("click", function () {
        tryWearCartItem(item);
      });
    }
    card.appendChild(actionBtn);
    return card;
  }

  function renderCartList() {
    if (!dom.cartList) return;
    clearChildren(dom.cartList);
    if (dom.cartOfflineNote) {
      dom.cartOfflineNote.hidden = !state.cartOffline;
    }
    var items = Array.isArray(state.cartItems) ? state.cartItems : [];
    if (items.length === 0) {
      dom.cartList.appendChild(el("div", "cart-empty", "购物车暂时为空，试试下方导入一件你的单品图吧。"));
      return;
    }
    for (var i = 0; i < items.length; i += 1) {
      if (!items[i]) continue;
      dom.cartList.appendChild(createCartItemElement(items[i]));
    }
    updateCartActionButtons();
  }

  function updateCartActionButtons() {
    if (!dom.cartList) return;
    var buttons = dom.cartList.querySelectorAll("button[data-cart-action]");
    for (var i = 0; i < buttons.length; i += 1) {
      var btn = buttons[i];
      var action = btn.getAttribute("data-cart-action");
      var itemId = btn.getAttribute("data-cart-item-id") || "";
      if (action === "tryon") {
        var busy = Boolean(state.cartTryon && state.cartTryon.itemId === itemId);
        btn.disabled = Boolean(state.cartTryon);
        btn.classList.toggle("is-busy", busy);
        btn.textContent = busy ? (state.cartTryon.label || "生成中...") : "生成试穿图";
      } else {
        btn.disabled = Boolean(state.cartTryon);
      }
    }
  }

  function computeCartPinSignature(gender) {
    var list = Array.isArray(state.cartItems) ? state.cartItems : [];
    var parts = [gender || "", state.cartOffline ? "offline" : "online"];
    for (var i = 0; i < list.length; i += 1) {
      var it = list[i];
      if (!it) continue;
      parts.push([
        it.itemId || "",
        it.addedAt === undefined || it.addedAt === null ? "" : String(it.addedAt),
        it.equipTopId || "",
        it.equipBottomId || ""
      ].join(":"));
    }
    return parts.join("|");
  }

  function maybeShowEnterRecommendToast() {
    if (state.enterRecommendToastShown) return;
    state.enterRecommendToastShown = true;
    var ds = root.DataService;
    if (!ds || ds.mode !== "api") return;
    if (state.cartOffline) return;
    if (typeof state.cartCountAll !== "number" || state.cartCountAll >= RECOMMEND_MIN) return;
    showToast("检测到您的购物车中的服装较少，已根据您的喜好自动为您推荐", null, 3000, "top");
  }

  function loadCartListForCurrentGender() {
    var gender = state.mannequinGender === "male" ? "male" : "female";
    var prevSignature = computeCartPinSignature(gender);
    var prevCartCountAll = state.cartCountAll;
    state.cartSeq = (state.cartSeq || 0) + 1;
    var seq = state.cartSeq;
    state.cartLoading = true;
    var ds = root.DataService;
    var hasCartLoader = Boolean(ds && typeof ds.loadCartItems === "function");
    var request = hasCartLoader
      ? Promise.resolve(ds.loadCartItems(gender))
      : Promise.resolve(null);
    var allRequest = hasCartLoader
      ? Promise.resolve(ds.loadCartItems("all"))
      : Promise.resolve(null);
    var safeRequest = request.catch(function () {
      return null;
    });
    var safeAllRequest = allRequest.catch(function () {
      return null;
    });
    Promise.all([safeRequest, safeAllRequest]).then(function (results) {
      if (seq !== state.cartSeq) return;
      var res = results && results[0] ? results[0] : null;
      var allRes = results && results[1] ? results[1] : null;
      state.cartLoading = false;
      if (res && Array.isArray(res.items)) {
        state.cartItems = res.items;
        state.cartMaxItems = res.maxItems !== undefined && res.maxItems !== null ? res.maxItems : null;
        state.cartOffline = false;
      } else {
        state.cartItems = buildLocalCartFallbackItems(gender);
        state.cartMaxItems = null;
        state.cartOffline = true;
      }
      if (allRes && Array.isArray(allRes.items)) {
        state.cartCountAll = allRes.items.filter(function (i) {
          return i && (i.source === "mall" || i.source === "import");
        }).length;
      } else {
        state.cartCountAll = 0;
      }
      var recommendChanged = prevCartCountAll !== state.cartCountAll;
      var nextSignature = computeCartPinSignature(gender);
      var cartPinChanged = nextSignature !== prevSignature;
      if (cartPinChanged) {
        clearRackShuffleCache(gender);
      }
      if (state.cartOpen && dom.cartBackdrop && !dom.cartBackdrop.hidden) {
        renderCartList();
      }
      if ((cartPinChanged || recommendChanged) && state.h5Config && gender === (state.mannequinGender === "male" ? "male" : "female")) {
        renderRacks();
      }
      maybeShowEnterRecommendToast();
    });
  }

  function showCartImportError(message) {
    if (!dom.cartImportError) return;
    dom.cartImportError.textContent = message || "";
    dom.cartImportError.hidden = !message;
  }

  function updateCartImportButton(isBusy) {
    if (!dom.btnCartImport) return;
    dom.btnCartImport.disabled = Boolean(isBusy);
    dom.btnCartImport.textContent = isBusy ? "正在裁剪并导入..." : "🧺 智能裁剪并导入购物车";
  }

  function openCartDrawer() {
    cleanupDragState();
    if (!dom.cartBackdrop) return;
    if (dom.checkoutBackdrop && !dom.checkoutBackdrop.hidden) return;
    if (state.stylistCardOpen) closeStylistCard(false);
    lastFocusedBeforeCartDrawer = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;
    state.cartOpen = true;
    dom.cartBackdrop.hidden = false;
    if (dom.cartOfflineNote) dom.cartOfflineNote.hidden = true;
    if (dom.cartImportGender) {
      dom.cartImportGender.value = state.mannequinGender === "male" ? "male" : "female";
    }
    showCartImportError("");
    renderCartLoading();
    if (dom.btnCloseCart && typeof dom.btnCloseCart.focus === "function") {
      dom.btnCloseCart.focus();
    }
    loadCartListForCurrentGender();
  }

  function closeCartDrawer() {
    if (!dom.cartBackdrop) return;
    stopCartTryonPolling();
    state.cartOpen = false;
    state.cartSeq = (state.cartSeq || 0) + 1;
    dom.cartBackdrop.hidden = true;
    showCartImportError("");
    var returnTo = lastFocusedBeforeCartDrawer;
    lastFocusedBeforeCartDrawer = null;
    restoreModalFocus(returnTo);
  }

  function resolveWardrobeItemForCart(item) {
    var catalog = getActiveGenderCatalog();
    var map = catalog.itemsById || {};
    var found = item && item.itemId ? map[item.itemId] : null;
    if (found) return found;
    if (item && root.H5ConfigAdapter && typeof root.H5ConfigAdapter.normalizeItem === "function") {
      var norm = root.H5ConfigAdapter.normalizeItem(item);
      norm.wearable = norm.slot === "top" || norm.slot === "bottom";
      norm.gender = item.gender || state.mannequinGender;
      if (norm.wearable) return norm;
    }
    return null;
  }

  function tryWearCartItem(item) {
    if (!item || !root.MannequinEngine) return;
    cleanupDragState();
    var catalog = getActiveGenderCatalog();
    var itemsById = catalog.itemsById || {};
    var isEgg = Boolean(item.isEasterEgg || item.source === "egg" || item.equipTopId || item.equipBottomId);
    if (isEgg) {
      var topId = item.equipTopId;
      var bottomId = item.equipBottomId;
      var topObj = topId ? itemsById[topId] : null;
      var bottomObj = bottomId ? itemsById[bottomId] : null;
      if (!topObj || !bottomObj) {
        showToast("该彩蛋套装单品暂时不在当前衣橱中，请稍后再试", "warn", 3400);
        return;
      }
      root.MannequinEngine.equipSet({ slots: { top: topObj, bottom: bottomObj } }, itemsById);
      onOutfitMutated();
      closeCartDrawer();
      showToast("已为你换上「" + (item.eggTag || item.nameZh || "彩蛋限定") + "」套装！", "ok", 3200);
      return;
    }
    var wardrobeItem = resolveWardrobeItemForCart(item);
    if (!wardrobeItem || wardrobeItem.wearable !== true) {
      showToast("暂未找到这件单品的可试穿数据", "warn");
      return;
    }
    var res = root.MannequinEngine.equipItem(wardrobeItem);
    if (res && res.changed) {
      onOutfitMutated();
      closeCartDrawer();
      showToast("已为你试穿「" + (item.nameZh || wardrobeItem.nameZh || "单品") + "」", "ok", 2600);
    }
  }

  function stopCartTryonPolling() {
    state.cartTryonSeq = (state.cartTryonSeq || 0) + 1;
    if (state.cartTryonTimer !== null && state.cartTryonTimer !== undefined) {
      global.clearTimeout(state.cartTryonTimer);
      state.cartTryonTimer = null;
    }
    state.cartTryon = null;
    updateCartActionButtons();
  }

  function finishCartTryonError(seq, message, kind) {
    if (seq !== state.cartTryonSeq) return;
    if (state.cartTryonTimer !== null && state.cartTryonTimer !== undefined) {
      global.clearTimeout(state.cartTryonTimer);
      state.cartTryonTimer = null;
    }
    state.cartTryonSeq += 1;
    state.cartTryon = null;
    updateCartActionButtons();
    showToast(message || "操作未成功，请稍后再试", kind || "err", 3800);
  }

  function setCartTryonLabel(seq, label) {
    if (seq !== state.cartTryonSeq || !state.cartTryon) return;
    state.cartTryon.label = label;
    updateCartActionButtons();
  }

  function scheduleCartTryonPoll(seq, cartItem, taskId, uploadedItemId, attempt) {
    if (seq !== state.cartTryonSeq) return;
    if (attempt >= CART_TRYON_MAX_POLLS) {
      finishCartTryonError(seq, "生成时间较长，已停止等待，请稍后在衣橱查看", "warn");
      return;
    }
    state.cartTryonTimer = global.setTimeout(function () {
      state.cartTryonTimer = null;
      if (seq !== state.cartTryonSeq) return;
      apiFetchJson("/api/tryon/tasks/" + encodeURIComponent(taskId), { method: "GET" }, 5000).then(function (res) {
        if (seq !== state.cartTryonSeq) return;
        if (!res || !res.ok) {
          if (!res || res.status === 404) {
            finishCartTryonError(seq, "试穿任务不存在，请重新尝试", "warn");
            return;
          }
          var prior = (state.cartTryon && state.cartTryon.failures) ? state.cartTryon.failures : 0;
          var failures = prior + 1;
          if (state.cartTryon) state.cartTryon.failures = failures;
          if (failures >= 5) {
            finishCartTryonError(seq, "查询试穿进度失败，请稍后重试", "warn");
            return;
          }
          scheduleCartTryonPoll(seq, cartItem, taskId, uploadedItemId, attempt + 1);
          return;
        }
        var data = res.data && typeof res.data === "object" ? res.data : {};
        var status = String(data.status || "");
        var done = Number(data.progressDone || 0);
        var total = Number(data.progressTotal || 0);
        if (status === "BASE_READY" || status === "COMPLETED") {
          completeCartTryon(seq, cartItem, taskId, uploadedItemId);
          return;
        }
        if (status === "FAILED" || status === "CANCELLED") {
          var errText = data.error ? ("试穿图生成未成功：" + String(data.error)) : "试穿图生成失败，请稍后重试";
          finishCartTryonError(seq, errText, "err");
          return;
        }
        var progressText = "生成中";
        if (total > 0 && done > 0) {
          progressText += " " + done + "/" + total;
        }
        if (state.cartTryon) {
          state.cartTryon.failures = 0;
          state.cartTryon.label = progressText + "...";
        }
        updateCartActionButtons();
        scheduleCartTryonPoll(seq, cartItem, taskId, uploadedItemId, attempt + 1);
      });
    }, CART_TRYON_POLL_MS);
  }

  function completeCartTryon(seq, cartItem, taskId, uploadedItemId) {
    if (seq !== state.cartTryonSeq) return;
    if (state.cartTryonTimer !== null && state.cartTryonTimer !== undefined) {
      global.clearTimeout(state.cartTryonTimer);
      state.cartTryonTimer = null;
    }
    var gender = cartItem && (cartItem.gender === "male" || cartItem.gender === "female")
      ? cartItem.gender
      : (state.mannequinGender === "male" ? "male" : "female");
    setCartTryonLabel(seq, "同步衣橱中...");
    loadAndApplyWardrobe(gender).then(function () {
      if (seq !== state.cartTryonSeq) return;
      var cfg = state.h5Config || {};
      var map = {};
      if (gender === "male") {
        map = cfg.maleItemsById || cfg.itemsById || {};
      } else {
        map = cfg.femaleItemsById || cfg.itemsById || {};
      }
      var target = map[uploadedItemId] || (getActiveGenderCatalog().itemsById || {})[uploadedItemId] || null;
      if (!target) {
        finishCartTryonError(seq, "试穿图已生成，但衣橱同步未完成，请稍后重试", "warn");
        return;
      }
      if (gender !== state.mannequinGender) {
        setMannequinGender(gender);
      }
      var equipRes = root.MannequinEngine ? root.MannequinEngine.equipItem(target) : null;
      state.cartTryonSeq += 1;
      state.cartTryon = null;
      if (equipRes && equipRes.changed) {
        onOutfitMutated();
      }
      closeCartDrawer();
      showToast("试穿图生成成功，已为你自动试穿！", "ok", 3600);
    }).catch(function () {
      if (seq !== state.cartTryonSeq) return;
      finishCartTryonError(seq, "衣橱同步失败，请稍后重试", "warn");
    });
  }

  function startCartImportTryon(item) {
    if (state.cartTryon) return;
    if (!item || !item.itemId) return;
    if (!root.DataService || root.DataService.mode !== "api") {
      showToast("离线演示模式暂不支持生成试穿图，请连接服务后重试", "warn", 3600);
      return;
    }
    var thumbUrl = item.thumbUrl
      ? (root.DataService && typeof root.DataService.resolveAssetUrl === "function"
        ? root.DataService.resolveAssetUrl(item.thumbUrl)
        : item.thumbUrl)
      : "";
    if (!thumbUrl) {
      showToast("缺少商品图片，无法生成试穿图", "warn");
      return;
    }
    if (typeof global.FormData !== "function" || typeof global.fetch !== "function") {
      showToast("当前环境不支持上传试穿图", "warn");
      return;
    }
    state.cartTryonSeq = (state.cartTryonSeq || 0) + 1;
    var seq = state.cartTryonSeq;
    state.cartTryon = {
      itemId: item.itemId,
      taskId: null,
      uploadedItemId: null,
      failures: 0,
      label: "读取图片中...",
      seq: seq
    };
    updateCartActionButtons();

    fetchImageBlob(thumbUrl).then(function (blob) {
      if (seq !== state.cartTryonSeq) return null;
      if (!blob) {
        finishCartTryonError(seq, "读取商品图片失败，请稍后重试", "warn");
        return null;
      }
      var mime = blob.type ? String(blob.type) : "image/png";
      var ext = mime.indexOf("jpeg") !== -1 || mime.indexOf("jpg") !== -1
        ? ".jpg"
        : (mime.indexOf("webp") !== -1 ? ".webp" : ".png");
      var filename = String(item.itemId || "cart-item") + ext;
      var fileObj = blob;
      if (typeof global.File === "function") {
        try {
          fileObj = new global.File([blob], filename, { type: mime });
        } catch (_err) {
          fileObj = blob;
        }
      }
      var formData = new global.FormData();
      formData.append("file", fileObj, filename);
      formData.append("name", item.nameZh || item.itemId || "我的单品");
      formData.append("gender", item.gender || state.mannequinGender || "female");
      formData.append("slot", item.slot || "top");
      if (item.colorHex && /^#[0-9A-Fa-f]{6}$/.test(String(item.colorHex))) {
        formData.append("colorHex", String(item.colorHex));
      }
      if (Number(item.origPriceUsd) > 0) {
        formData.append("origPriceUsd", Number(item.origPriceUsd).toFixed(2));
      }
      if (Number(item.priceUsd) > 0) {
        formData.append("priceUsd", Number(item.priceUsd).toFixed(2));
      }
      setCartTryonLabel(seq, "上传中...");
      return apiFetchJson("/api/tryon/items", { method: "POST", body: formData }, 15000);
    }).then(function (res) {
      if (!res || seq !== state.cartTryonSeq) return;
      if (!res.ok || !res.data || !res.data.taskId) {
        var status = Number(res.status);
        var msg;
        if (res.aborted) {
          msg = "上传请求超时，请稍后重试";
        } else if (status === 409) {
          msg = extractErrorMessage(res, "试穿生成名额已满，请先清理衣橱后再试");
        } else if (status === 503) {
          msg = "试穿引擎暂时离线，请稍后重试";
        } else if (status === 400) {
          msg = extractErrorMessage(res, "图片或参数不符合试穿要求，请检查后重试");
        } else {
          msg = extractErrorMessage(res, "上传试穿图失败，请稍后重试");
        }
        finishCartTryonError(seq, msg, status === 409 || status === 503 ? "warn" : "err");
        return;
      }
      var taskId = String(res.data.taskId);
      var uploadItemId = res.data.itemId ? String(res.data.itemId) : item.itemId;
      var taskStatus = String(res.data.status || "");
      if (state.cartTryon) {
        state.cartTryon.taskId = taskId;
        state.cartTryon.uploadedItemId = uploadItemId;
        state.cartTryon.label = "排队生成中...";
      }
      updateCartActionButtons();
      if (taskStatus === "BASE_READY" || taskStatus === "COMPLETED") {
        completeCartTryon(seq, item, taskId, uploadItemId);
        return;
      }
      if (taskStatus === "FAILED" || taskStatus === "CANCELLED") {
        finishCartTryonError(seq, "试穿图生成失败，请稍后重试", "err");
        return;
      }
      scheduleCartTryonPoll(seq, item, taskId, uploadItemId, 0);
    }).catch(function () {
      if (seq !== state.cartTryonSeq) return;
      finishCartTryonError(seq, "生成试穿图失败，请稍后重试", "err");
    });
  }

  function handleCartImport() {
    if (state.cartImporting) return;
    showCartImportError("");
    var ds = root.DataService;
    if (!ds || ds.mode !== "api") {
      showCartImportError("离线演示模式暂不支持导入，请连接服务后重试。");
      return;
    }
    var file = dom.cartImportFile && dom.cartImportFile.files && dom.cartImportFile.files.length > 0
      ? dom.cartImportFile.files[0]
      : null;
    var name = dom.cartImportName ? String(dom.cartImportName.value || "").trim() : "";
    if (!file) {
      showCartImportError("请选择要导入的商品图片（JPG / PNG / WebP）。");
      return;
    }
    var mime = String(file.type || "").toLowerCase();
    var fileName = String(file.name || "");
    var allowedMime = mime === "image/jpeg" || mime === "image/png" || mime === "image/webp";
    var allowedExt = /\.(jpe?g|png|webp)$/i.test(fileName);
    if (!allowedMime && !allowedExt) {
      showCartImportError("仅支持 JPG、PNG、WebP 格式图片。");
      return;
    }
    if (!(file.size > 0 && file.size <= CART_IMPORT_MAX_BYTES)) {
      showCartImportError("图片大小须大于 0 且不超过 5MB。");
      return;
    }
    if (name.length < 1 || name.length > 60) {
      showCartImportError("商品名称需为 1-60 个字符。");
      return;
    }
    var gender = dom.cartImportGender && dom.cartImportGender.value === "male" ? "male" : "female";
    var slot = dom.cartImportSlot && dom.cartImportSlot.value === "bottom" ? "bottom" : "top";
    var origRaw = dom.cartImportOrigPrice ? String(dom.cartImportOrigPrice.value || "").trim() : "";
    var priceRaw = dom.cartImportPrice ? String(dom.cartImportPrice.value || "").trim() : "";
    var origNum = origRaw === "" ? null : Number(origRaw);
    var priceNum = priceRaw === "" ? null : Number(priceRaw);
    if (origRaw !== "" && (!Number.isFinite(origNum) || origNum <= 0)) {
      showCartImportError("原价需为大于 0 的数字，或留空使用默认价。");
      return;
    }
    if (priceRaw !== "" && (!Number.isFinite(priceNum) || priceNum <= 0)) {
      showCartImportError("现价需为大于 0 的数字，或留空使用默认价。");
      return;
    }
    if (origNum !== null && priceNum !== null && origNum < priceNum) {
      showCartImportError("原价不能低于现价，请检查价格。");
      return;
    }
    if (typeof ds.importCartItem !== "function") {
      showCartImportError("当前环境暂不支持导入，请稍后重试。");
      return;
    }
    state.cartImporting = true;
    updateCartImportButton(true);
    Promise.resolve(ds.importCartItem({
      file: file,
      nameZh: name,
      gender: gender,
      slot: slot,
      priceUsd: priceNum !== null ? priceNum : undefined,
      origPriceUsd: origNum !== null ? origNum : undefined
    })).catch(function () {
      return null;
    }).then(function (res) {
      state.cartImporting = false;
      updateCartImportButton(false);
      if (!res) {
        showCartImportError("离线演示模式或网络异常，导入未完成，请稍后重试。");
        return;
      }
      if (!res.ok) {
        var status = Number(res.status);
        var msg = res.message || "导入失败，请稍后重试";
        if (status === 409) {
          msg = res.message || "购物车导入商品已达上限";
        }
        showCartImportError(msg);
        return;
      }
      var imported = res.item || {};
      if (dom.cartImportFile) dom.cartImportFile.value = "";
      if (dom.cartImportName) dom.cartImportName.value = "";
      if (dom.cartImportOrigPrice) dom.cartImportOrigPrice.value = "";
      if (dom.cartImportPrice) dom.cartImportPrice.value = "";
      showToast(
        imported.cropMode === "java-fallback"
          ? "导入成功（引擎离线，已用轻量裁剪）"
          : "导入成功，已加入购物车！",
        "ok",
        3600
      );
      loadCartListForCurrentGender();
    });
  }

  /* ==========================================================================
     Finals Extensions: Mock Checkout Drawer & Receipt
     ========================================================================== */

  function resolveAutoCoupon(opts) {
    var couponId = opts && opts.couponId ? String(opts.couponId).trim() : "";
    var couponName = opts && opts.couponName ? String(opts.couponName).trim() : "";
    if (!couponId && state.lastDrawResult && state.lastDrawResult.result && state.lastDrawResult.result.won) {
      var lastRes = state.lastDrawResult.result;
      var lastTier = findTierByPrizeId(lastRes.prize_id);
      if (lastTier && lastTier.reward && String(lastTier.reward.type || "").toLowerCase() === "coupon") {
        couponId = lastRes.prize_id ? String(lastRes.prize_id) : "";
        if (!couponName) {
          couponName = lastRes.prize_name
            ? String(lastRes.prize_name).trim()
            : (root.H5ConfigAdapter ? root.H5ConfigAdapter.resolveTierName(lastTier, state.activity ? state.activity.default_locale : "zh") : "大促优惠券");
        }
      }
    }
    if (!couponId) return null;
    var tier = findTierByPrizeId(couponId);
    var reward = tier && tier.reward ? tier.reward : null;
    if (!reward || String(reward.type || "").toLowerCase() !== "coupon") {
      return null;
    }
    if (!couponName) {
      couponName = root.H5ConfigAdapter
        ? root.H5ConfigAdapter.resolveTierName(tier, state.activity ? state.activity.default_locale : "zh")
        : "大促优惠券";
    }
    return {
      id: couponId,
      name: couponName,
      reward: reward,
      rewardInfo: formatCouponRewardDisplay(tier, couponName)
    };
  }

  function computeCouponPreview(promoTotal, coupon) {
    if (!coupon || !coupon.reward) {
      return { saved: 0, note: "", eligible: false, value: 0, minSpend: 0 };
    }
    if (String(coupon.reward.type || "").toLowerCase() !== "coupon") {
      return { saved: 0, note: "", eligible: false, value: 0, minSpend: 0 };
    }
    var value = Math.max(0, Number(coupon.reward.value) || 0);
    var minSpend = Math.max(0, Number(coupon.reward.min_spend) || 0);
    var promo = roundUsd(promoTotal);
    var eligible = promo >= minSpend;
    var saved = eligible ? roundUsd(Math.min(value, promo)) : 0;
    var note = eligible
      ? (minSpend <= 0 ? "无门槛已抵扣 " + formatUsd(saved) : "满 " + formatUsd(minSpend) + " 可用，已抵扣 " + formatUsd(saved))
      : "未达门槛（满 " + formatUsd(minSpend) + " 可用）";
    return {
      saved: saved,
      note: note,
      eligible: eligible,
      value: value,
      minSpend: minSpend
    };
  }

  function showCheckoutError(message) {
    if (!dom.checkoutError) return;
    dom.checkoutError.textContent = message || "";
    dom.checkoutError.hidden = !message;
  }

  function renderCheckoutBody() {
    if (!dom.checkoutBody) return;
    clearChildren(dom.checkoutBody);
    var ctx = state.checkoutContext;
    if (!ctx) return;
    if (!ctx.items || ctx.items.length === 0) {
      dom.checkoutBody.appendChild(el(
        "div",
        "checkout-hint",
        "请先在舞台完成一套上衣 + 下装搭配，或从购物车一键试穿后再来结算。"
      ));
      return;
    }
    var pricing = ctx.pricing || computeOutfitPricing({ items: ctx.items });
    ctx.pricing = pricing;

    var listEl = el("ul", "checkout-item-list");
    for (var i = 0; i < ctx.items.length; i += 1) {
      var it = ctx.items[i];
      if (!it) continue;
      var row = el("li", "checkout-item-row");
      row.appendChild(el("span", "checkout-item-name", it.nameZh || it.itemId || "单品"));
      row.appendChild(el("span", "checkout-item-price", formatUsd(it.origPriceUsd) + " → " + formatUsd(it.priceUsd)));
      listEl.appendChild(row);
    }
    dom.checkoutBody.appendChild(listEl);

    var couponPreview = computeCouponPreview(pricing.promoTotalUsd, ctx.coupon);
    var finalPay = roundUsd(Math.max(0, pricing.promoTotalUsd - couponPreview.saved));
    var summary = el("div", "checkout-summary");
    var addSummaryRow = function (label, value, extraClass) {
      var r = el("div", "checkout-summary-row" + (extraClass ? " " + extraClass : ""));
      r.appendChild(el("span", null, label));
      r.appendChild(el("strong", null, value));
      summary.appendChild(r);
    };
    addSummaryRow("商品件数", String(ctx.items.length) + " 件");
    addSummaryRow("原价合计", formatUsd(pricing.origTotalUsd));
    addSummaryRow("大促折后", formatUsd(pricing.promoTotalUsd));
    addSummaryRow("优惠券抵扣", ctx.coupon ? "-" + formatUsd(couponPreview.saved) : "暂无可用券");
    addSummaryRow("预计到手", formatUsd(finalPay), "is-final");
    dom.checkoutBody.appendChild(summary);

    if (ctx.coupon) {
      var couponBox = el("div", "checkout-coupon-box");
      couponBox.appendChild(el("div", "checkout-coupon-title", "已自动选用刚获得的优惠券"));
      couponBox.appendChild(el(
        "div",
        null,
        ctx.coupon.name + " · " + ctx.coupon.rewardInfo.faceValue + " · " + ctx.coupon.rewardInfo.ruleText
      ));
      couponBox.appendChild(el(
        "div",
        null,
        couponPreview.eligible
          ? ("本单预计立减 " + formatUsd(couponPreview.saved) + "，到手仅 " + formatUsd(finalPay))
          : "本单暂未达门槛，将按大促折后价 " + formatUsd(pricing.promoTotalUsd) + " 结算"
      ));
      dom.checkoutBody.appendChild(couponBox);
    } else {
      dom.checkoutBody.appendChild(el(
        "div",
        "checkout-sim-note",
        "当前没有可叠加的优惠券，可直接体验模拟下单流程。"
      ));
    }

    dom.checkoutBody.appendChild(el(
      "div",
      "checkout-sim-note",
      "模拟权益演示：本流程仅用于体验叠加优惠券与结算，不产生真实订单与支付。"
    ));
  }

  function buildLocalCheckoutReceipt(ctx) {
    var pricing = ctx.pricing || computeOutfitPricing({ items: ctx.items || [] });
    var origTotal = roundUsd(pricing.origTotalUsd);
    var promoTotal = roundUsd(pricing.promoTotalUsd);
    var preview = computeCouponPreview(promoTotal, ctx.coupon);
    var couponSaved = preview.saved;
    var finalPay = roundUsd(Math.max(0, promoTotal - couponSaved));
    var savedPct = origTotal > 0 ? Math.round(((origTotal - finalPay) / origTotal) * 1000) / 10 : 0;
    var orderNo = "MOCKLOCAL" + String(Date.now()).slice(-10) + String(Math.floor(Math.random() * 9000) + 1000);
    return {
      orderNo: orderNo,
      origTotalUsd: origTotal,
      promoTotalUsd: promoTotal,
      couponSavedUsd: couponSaved,
      finalPayUsd: finalPay,
      savedPct: savedPct,
      couponNote: ctx.coupon ? preview.note : null,
      itemCount: ctx.items ? ctx.items.length : 0
    };
  }

  function renderCheckoutReceipt(ctx) {
    if (!dom.checkoutReceipt) return;
    clearChildren(dom.checkoutReceipt);
    var receipt = ctx && ctx.receipt ? ctx.receipt : null;
    if (!receipt) return;
    var card = el("div", "receipt-card");
    card.appendChild(el(
      "span",
      "receipt-sim-badge",
      ctx.localFallback ? "离线兜底 · 模拟权益演示" : "模拟权益演示"
    ));
    card.appendChild(el("h3", "receipt-title", "🎉 模拟下单成功"));
    card.appendChild(el("div", "receipt-order-no", "订单号：" + (receipt.orderNo || "--")));

    var addRow = function (label, value, extraClass) {
      var row = el("div", "receipt-row" + (extraClass ? " " + extraClass : ""));
      row.appendChild(el("span", null, label));
      row.appendChild(el("strong", null, value));
      card.appendChild(row);
    };
    addRow("商品件数", String(receipt.itemCount != null ? receipt.itemCount : (ctx.items ? ctx.items.length : 0)) + " 件");
    addRow("原价合计", formatUsd(receipt.origTotalUsd));
    addRow("大促折后", formatUsd(receipt.promoTotalUsd));
    addRow("优惠券抵扣", "-" + formatUsd(receipt.couponSavedUsd));
    addRow("到手价", formatUsd(receipt.finalPayUsd), "is-final");
    addRow("共省比例", (Number(receipt.savedPct) || 0) + "%");
    if (receipt.couponNote) {
      card.appendChild(el("div", "receipt-coupon-note", "优惠券说明：" + receipt.couponNote));
    }
    card.appendChild(el(
      "div",
      "receipt-coupon-note",
      "模拟权益演示：未产生真实交易与支付，仅用于体验领券直减与结算流程。"
    ));
    dom.checkoutReceipt.appendChild(card);
    dom.checkoutReceipt.hidden = false;
    if (dom.checkoutBody) dom.checkoutBody.hidden = true;
    if (dom.btnCheckoutSubmit) dom.btnCheckoutSubmit.hidden = true;
    if (dom.btnCheckoutContinue) {
      dom.btnCheckoutContinue.hidden = false;
      if (typeof dom.btnCheckoutContinue.focus === "function") {
        dom.btnCheckoutContinue.focus();
      }
    }
  }

  function openCheckoutDrawer(options) {
    cleanupDragState();
    if (!dom.checkoutBackdrop) return;
    if (dom.cartBackdrop && !dom.cartBackdrop.hidden) {
      closeCartDrawer();
    }
    if (state.stylistCardOpen) {
      closeStylistCard(false);
    }
    var opts = options && typeof options === "object" ? options : {};
    var pair = getEquippedOutfitPair();
    var items = Array.isArray(opts.items) && opts.items.length > 0
      ? opts.items.filter(Boolean)
      : (pair.ready ? pair.items.filter(Boolean) : []);
    var pricing = items.length > 0 ? computeOutfitPricing({ items: items }) : null;
    var coupon = resolveAutoCoupon(opts);
    state.checkoutContext = {
      items: items,
      pricing: pricing,
      coupon: coupon,
      source: opts.source || "",
      receipt: null,
      localFallback: false
    };
    state.checkoutSubmitting = false;
    state.checkoutOpen = true;
    lastFocusedBeforeCheckoutDrawer = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;
    showCheckoutError("");
    if (dom.checkoutReceipt) {
      clearChildren(dom.checkoutReceipt);
      dom.checkoutReceipt.hidden = true;
    }
    if (dom.checkoutBody) dom.checkoutBody.hidden = false;
    if (dom.btnCheckoutSubmit) {
      dom.btnCheckoutSubmit.hidden = false;
      dom.btnCheckoutSubmit.disabled = items.length === 0;
      dom.btnCheckoutSubmit.textContent = "✅ 模拟下单";
    }
    if (dom.btnCheckoutContinue) dom.btnCheckoutContinue.hidden = true;
    if (dom.btnCloseCheckout) dom.btnCloseCheckout.disabled = false;
    renderCheckoutBody();
    dom.checkoutBackdrop.hidden = false;
    if (dom.btnCloseCheckout && typeof dom.btnCloseCheckout.focus === "function") {
      dom.btnCloseCheckout.focus();
    }
  }

  function closeCheckoutDrawer() {
    if (!dom.checkoutBackdrop) return;
    if (state.checkoutSubmitting) return;
    state.checkoutOpen = false;
    dom.checkoutBackdrop.hidden = true;
    showCheckoutError("");
    if (dom.checkoutReceipt) {
      clearChildren(dom.checkoutReceipt);
      dom.checkoutReceipt.hidden = true;
    }
    if (dom.checkoutBody) dom.checkoutBody.hidden = false;
    if (dom.btnCheckoutSubmit) {
      dom.btnCheckoutSubmit.hidden = false;
      dom.btnCheckoutSubmit.disabled = false;
      dom.btnCheckoutSubmit.textContent = "✅ 模拟下单";
    }
    if (dom.btnCheckoutContinue) dom.btnCheckoutContinue.hidden = true;
    if (dom.btnCloseCheckout) dom.btnCloseCheckout.disabled = false;
    var returnTo = lastFocusedBeforeCheckoutDrawer;
    lastFocusedBeforeCheckoutDrawer = null;
    restoreModalFocus(returnTo);
  }

  function handleCheckoutSubmit() {
    if (state.checkoutSubmitting) return;
    var ctx = state.checkoutContext;
    if (!ctx || !ctx.items || ctx.items.length === 0) {
      showCheckoutError("请先完成一套穿搭后再模拟下单。");
      return;
    }
    state.checkoutSubmitting = true;
    state.checkoutOpen = true;
    showCheckoutError("");
    if (dom.btnCheckoutSubmit) {
      dom.btnCheckoutSubmit.disabled = true;
      dom.btnCheckoutSubmit.textContent = "正在模拟下单...";
    }
    if (dom.btnCloseCheckout) dom.btnCloseCheckout.disabled = true;

    var payloadItems = [];
    for (var i = 0; i < ctx.items.length; i += 1) {
      var it = ctx.items[i];
      if (it && it.itemId) {
        payloadItems.push({ itemId: it.itemId, qty: 1 });
      }
    }
    var appliedCouponId = ctx.coupon ? ctx.coupon.id : null;
    var ds = root.DataService;
    var request = (ds && typeof ds.checkoutMock === "function")
      ? Promise.resolve(ds.checkoutMock({
        userId: state.userId,
        items: payloadItems,
        appliedCouponId: appliedCouponId
      }))
      : Promise.resolve(null);

    request.catch(function () {
      return null;
    }).then(function (res) {
      state.checkoutSubmitting = false;
      if (dom.btnCloseCheckout) dom.btnCloseCheckout.disabled = false;
      if (dom.btnCheckoutSubmit) {
        dom.btnCheckoutSubmit.disabled = false;
        dom.btnCheckoutSubmit.textContent = "✅ 模拟下单";
      }
      if (!state.checkoutOpen) return;
      if (res && res.ok && res.receipt) {
        ctx.receipt = res.receipt;
        ctx.localFallback = false;
        renderCheckoutReceipt(ctx);
        return;
      }
      if (res === null || res === undefined) {
        ctx.receipt = buildLocalCheckoutReceipt(ctx);
        ctx.localFallback = true;
        renderCheckoutReceipt(ctx);
        return;
      }
      if (res && res.ok && !res.receipt) {
        ctx.receipt = buildLocalCheckoutReceipt(ctx);
        ctx.localFallback = true;
        renderCheckoutReceipt(ctx);
        return;
      }
      showCheckoutError((res && res.message) || "结算失败，请稍后再试");
    });
  }

  /* ==========================================================================
     Finals Extensions: Outfit Snapshot, Plaza Jump & OOTD Poster
     ========================================================================== */

  function getSnapshotOutfitInfo(snap) {
    var pricing = snap && snap.pricing ? snap.pricing : state.revealedPricing;
    if (!pricing) {
      var pairNow = getEquippedOutfitPair();
      if (pairNow.items && pairNow.items.length > 0) {
        pricing = computeOutfitPricing(pairNow);
      }
    }
    var evalRes = snap && snap.evaluation ? snap.evaluation : state.guessEvaluation;
    var items = pricing && Array.isArray(pricing.items) ? pricing.items : [];
    var top = null;
    var bottom = null;
    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      if (!it) continue;
      if (!top && it.slot === "top") top = it;
      if (!bottom && it.slot === "bottom") bottom = it;
    }
    if ((!top || !bottom) && items.length >= 2) {
      if (!top) top = items[0];
      if (!bottom) {
        for (var j = 0; j < items.length; j += 1) {
          if (items[j] && items[j] !== top) {
            bottom = items[j];
            break;
          }
        }
      }
    }
    var gender = state.mannequinGender === "male" ? "male" : "female";
    var analysis = null;
    if (snap && snap.analysis && typeof snap.analysis === "object") {
      analysis = snap.analysis;
    }
    if (
      state.stylistAnalysis &&
      top &&
      bottom &&
      state.stylistTopId === top.itemId &&
      state.stylistBottomId === bottom.itemId
    ) {
      analysis = state.stylistAnalysis;
    }
    var hiddenSet = null;
    if (analysis && analysis.hiddenSet) {
      hiddenSet = analysis.hiddenSet;
    } else if (top && bottom) {
      var rule = findHiddenSetRule(gender, top.itemId, bottom.itemId);
      if (rule) hiddenSet = hiddenRuleToView(rule);
    }
    return {
      pricing: pricing,
      evaluation: evalRes,
      items: items,
      top: top,
      bottom: bottom,
      gender: gender,
      hiddenSet: hiddenSet,
      analysis: analysis
    };
  }

  function resolvePlazaPreview(info, top, bottom) {
    var src = "";
    if (root.MannequinEngine && typeof root.MannequinEngine.getCurrentPhotoSrc === "function") {
      try {
        src = root.MannequinEngine.getCurrentPhotoSrc() || "";
      } catch (_err) {
        src = "";
      }
    }
    if (src) {
      src = String(src).trim();
      var loc = global.location;
      if (loc && loc.origin && loc.origin !== "null" && src.indexOf(loc.origin + "/") === 0) {
        src = src.slice(loc.origin.length);
      } else if (/^https?:\/\//i.test(src)) {
        try {
          var parsedSrc = new URL(src);
          if (parsedSrc.pathname.indexOf("/assets/") === 0 || parsedSrc.pathname.indexOf("/runtime-assets/") === 0) {
            src = parsedSrc.pathname + parsedSrc.search;
          }
        } catch (_parseErr) {
          // Keep original src; plaza page will validate and fall back gracefully
        }
      }
      if (/^(blob:|data:)/i.test(src)) {
        src = "";
      }
      if (src) return src;
    }
    if (top || bottom) {
      var topKey = top && top.itemId ? top.itemId : "NONE";
      var bottomKey = bottom && bottom.itemId ? bottom.itemId : "NONE";
      if (topKey !== "NONE" || bottomKey !== "NONE") {
        var genderDir = info && info.gender === "male" ? "assets/tryon-male/" : "assets/tryon/";
        return genderDir + topKey + "_" + bottomKey + ".webp";
      }
    }
    return "";
  }

  function buildPlazaUrlForSnapshot(snap) {
    var info = getSnapshotOutfitInfo(snap);
    var pricing = info.pricing;
    var top = info.top;
    var bottom = info.bottom;
    if (!top && !bottom) {
      var pairNow = getEquippedOutfitPair();
      if (pairNow.top && pairNow.bottom) {
        top = pairNow.top;
        bottom = pairNow.bottom;
        if (!pricing) pricing = computeOutfitPricing(pairNow);
      }
    }
    var params = [];
    var add = function (key, value) {
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        params.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(value).trim()));
      }
    };
    if (top || bottom) {
      add("topId", top ? top.itemId : "NONE");
      add("bottomId", bottom ? bottom.itemId : "NONE");
      add("gender", info.gender || state.mannequinGender);
      var analysis = info.analysis;
      var styleTitle = (analysis && analysis.styleTitle)
        || (info.evaluation && info.evaluation.title)
        || (pricing && pricing.title)
        || "OOTD 精选穿搭";
      add("styleTitle", String(styleTitle).slice(0, 40));
      var comment = "";
      if (analysis && Array.isArray(analysis.highlights) && analysis.highlights.length > 0) {
        comment = String(analysis.highlights[0]);
      } else if (analysis && analysis.buyReason) {
        comment = String(analysis.buyReason);
      } else if (pricing) {
        comment = "「" + (pricing.title || "OOTD") + "」原价 " + formatUsd(pricing.origTotalUsd)
          + "，折后仅 " + formatUsd(pricing.promoTotalUsd) + "。";
      }
      add("comment", comment.slice(0, 120));
      add("preview", resolvePlazaPreview(info, top, bottom));
      if (pricing) {
        add("orig", roundUsd(pricing.origTotalUsd).toFixed(2));
        add("promo", roundUsd(pricing.promoTotalUsd).toFixed(2));
      } else if (info.evaluation) {
        add("orig", roundUsd(info.evaluation.origTotalUsd).toFixed(2));
        add("promo", roundUsd(info.evaluation.promoTotalUsd).toFixed(2));
      }
      if (info.evaluation && info.evaluation.grade) {
        add("grade", info.evaluation.grade);
      }
      if (info.hiddenSet && info.hiddenSet.setId) {
        add("hiddenSetId", info.hiddenSet.setId);
      }
    }
    if (root.DataService && root.DataService.mode === "api") {
      add("mode", "api");
    }
    if (state.userId) {
      add("userId", state.userId);
    }
    return "plaza.html" + (params.length > 0 ? "?" + params.join("&") : "");
  }

  function navigateToPlaza(snap) {
    var url = buildPlazaUrlForSnapshot(snap);
    var loc = global.location;
    if (!loc) return;
    try {
      if (typeof loc.assign === "function") {
        loc.assign(url);
      } else {
        loc.href = url;
      }
    } catch (_err) {
      loc.href = url;
    }
  }

  function buildPageUrlWithMode(pageName) {
    var params = [];
    if (root.DataService && root.DataService.mode === "api") {
      params.push("mode=api");
    }
    return pageName + (params.length > 0 ? "?" + params.join("&") : "");
  }

  function navigateToUrl(url) {
    var loc = global.location;
    if (!loc) return;
    try {
      if (typeof loc.assign === "function") {
        loc.assign(url);
      } else {
        loc.href = url;
      }
    } catch (_err) {
      loc.href = url;
    }
  }

  function navigateToAppPage(pageName) {
    navigateToUrl(buildPageUrlWithMode(pageName));
  }

  function buildGuessPayUrl(snap, res) {
    var pricing = snap && snap.pricing ? snap.pricing : state.revealedPricing;
    if (!pricing) {
      var pairNow = getEquippedOutfitPair();
      if (pairNow.items && pairNow.items.length > 0) {
        pricing = computeOutfitPricing(pairNow);
      }
    }
    var items = pricing && Array.isArray(pricing.items) ? pricing.items : [];
    var ids = [];
    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      if (!it || !it.itemId) continue;
      var id = String(it.itemId);
      if (ids.indexOf(id) === -1) ids.push(id);
    }
    ids = ids.slice(0, 2);
    var params = [];
    var add = function (key, value) {
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        params.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(value).trim()));
      }
    };
    if (ids.length > 0) add("items", ids.join(","));
    add("from", "guess");
    if (res && res.won && res.prize_id) {
      var tier = findTierByPrizeId(res.prize_id);
      var rewardType = tier && tier.reward ? String(tier.reward.type || "").toLowerCase() : "coupon";
      if (rewardType === "coupon") {
        add("coupon", res.prize_id);
      }
    }
    if (root.DataService && root.DataService.mode === "api") {
      add("mode", "api");
    }
    return "pay.html" + (params.length > 0 ? "?" + params.join("&") : "");
  }

  function navigateToGuessPay(snap, res) {
    navigateToUrl(buildGuessPayUrl(snap, res));
  }

  var POSTER_FONT_FAMILY = '"PingFang SC", "Microsoft YaHei", "Segoe UI", Arial, sans-serif';

  function posterFont(weight, size) {
    return String(weight) + " " + size + "px " + POSTER_FONT_FAMILY;
  }

  function posterRoundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawPosterBackdrop(ctx) {
    var gradient = ctx.createLinearGradient(0, 0, 720, 1280);
    gradient.addColorStop(0, "#121426");
    gradient.addColorStop(0.45, "#1E1B3A");
    gradient.addColorStop(0.78, "#3B1C46");
    gradient.addColorStop(1, "#7A1F47");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 720, 1280);

    var glow = ctx.createRadialGradient(360, 610, 40, 360, 610, 430);
    glow.addColorStop(0, "rgba(255, 96, 150, 0.34)");
    glow.addColorStop(0.55, "rgba(245, 196, 81, 0.12)");
    glow.addColorStop(1, "rgba(18, 20, 38, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 720, 1280);

    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    ctx.fillRect(0, 0, 720, 8);

    var stars = [
      [70, 120, 3], [640, 160, 2.5], [110, 330, 2], [610, 380, 3],
      [80, 760, 2.5], [650, 820, 2], [160, 980, 2], [560, 1040, 2.5]
    ];
    for (var i = 0; i < stars.length; i += 1) {
      ctx.beginPath();
      ctx.arc(stars[i][0], stars[i][1], stars[i][2], 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? "rgba(245, 196, 81, 0.8)" : "rgba(255, 255, 255, 0.72)";
      ctx.fill();
    }
  }

  function drawPosterModelPlaceholder(ctx) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
    posterRoundRect(ctx, 170, 280, 380, 640, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 2;
    posterRoundRect(ctx, 170, 280, 380, 640, 28);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "160px 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif";
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.fillText("👗", 360, 560);
    ctx.font = posterFont(800, 30);
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.fillText("OOTD", 360, 740);
    ctx.restore();
  }

  function drawPosterModelImage(ctx, img) {
    var box = { x: 170, y: 280, w: 380, h: 640 };
    var iw = Number(img.naturalWidth || img.width) || 1;
    var ih = Number(img.naturalHeight || img.height) || 1;
    var scale = Math.min(box.w / iw, box.h / ih);
    var dw = iw * scale;
    var dh = ih * scale;
    var dx = box.x + (box.w - dw) / 2;
    var dy = box.y + (box.h - dh) / 2;
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.ellipse(360, 922, 130, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function drawWrappedCenteredText(ctx, text, centerX, startY, maxWidth, lineHeight, maxLines) {
    var str = String(text || "");
    if (!str) return;
    var lines = [];
    var line = "";
    var chars = typeof Array.from === "function" ? Array.from(str) : str.split("");
    for (var i = 0; i < chars.length; i += 1) {
      var ch = chars[i];
      if (ch === "\n") {
        lines.push(line);
        line = "";
        continue;
      }
      var test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + "…").width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = last + "…";
    }
    for (var j = 0; j < lines.length; j += 1) {
      ctx.fillText(lines[j], centerX, startY + j * lineHeight);
    }
  }

  function drawPosterTextOverlay(ctx, info) {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.font = posterFont(600, 24);
    ctx.fillText("OOTD 穿搭战绩海报", 360, 66);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = posterFont(900, 44);
    drawWrappedCenteredText(ctx, info.styleTitle, 360, 132, 620, 52, 2);

    var gradeLabel = info.gradeText || "时尚穿搭玩家";
    var gradeSize = 26;
    ctx.font = posterFont(800, gradeSize);
    while (gradeSize > 18 && ctx.measureText(gradeLabel).width > 560) {
      gradeSize -= 2;
      ctx.font = posterFont(800, gradeSize);
    }
    var gradeWidth = Math.min(620, ctx.measureText(gradeLabel).width + 56);
    var gradeX = (720 - gradeWidth) / 2;
    var gradeY = 206;
    ctx.fillStyle = "rgba(255, 45, 111, 0.88)";
    posterRoundRect(ctx, gradeX, gradeY, gradeWidth, 52, 26);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textBaseline = "middle";
    ctx.fillText(gradeLabel, 360, gradeY + 27);
    ctx.textBaseline = "alphabetic";

    if (info.hiddenSet) {
      var hiddenBadgeText = "✨ 隐藏限定";
      ctx.font = posterFont(900, 22);
      var hbWidth = ctx.measureText(hiddenBadgeText).width + 34;
      var hbX = 720 - hbWidth - 28;
      var hbY = 22;
      ctx.fillStyle = "rgba(245, 196, 81, 0.96)";
      posterRoundRect(ctx, hbX, hbY, hbWidth, 40, 20);
      ctx.fill();
      ctx.fillStyle = "#4A2600";
      ctx.textBaseline = "middle";
      ctx.fillText(hiddenBadgeText, hbX + hbWidth / 2, hbY + 21);
      ctx.textBaseline = "alphabetic";
    }

    var panelY = 942;
    ctx.fillStyle = "rgba(10, 12, 26, 0.6)";
    posterRoundRect(ctx, 44, panelY, 632, 228, 28);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 2;
    posterRoundRect(ctx, 44, panelY, 632, 228, 28);
    ctx.stroke();

    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.font = posterFont(700, 26);
    ctx.fillText("本套直省", 360, panelY + 44);

    ctx.fillStyle = "#F5C451";
    ctx.font = posterFont(900, 64);
    ctx.fillText(formatUsd(info.savedUsd), 360, panelY + 112);

    ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
    ctx.font = posterFont(600, 23);
    ctx.fillText(
      "原价 " + formatUsd(info.origTotalUsd) + " → 折后 " + formatUsd(info.promoTotalUsd),
      360,
      panelY + 154
    );

    if (info.hiddenSet) {
      ctx.fillStyle = "#FFE08A";
      ctx.font = posterFont(700, 20);
      drawWrappedCenteredText(
        ctx,
        "✨ 隐藏限定 · " + (info.hiddenSet.setTitle || "隐藏限定套装"),
        360,
        panelY + 190,
        570,
        24,
        1
      );
    }

    var codeText = "推荐码：" + (info.userId || "guest");
    ctx.font = posterFont(700, 22);
    if (ctx.measureText(codeText).width > 640) {
      while (codeText.length > 8 && ctx.measureText(codeText + "…").width > 640) {
        codeText = codeText.slice(0, -1);
      }
      codeText += "…";
    }
    ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
    ctx.fillText(codeText, 360, 1208);

    ctx.fillStyle = "rgba(255, 255, 255, 0.66)";
    ctx.font = posterFont(600, 21);
    ctx.fillText("瞬游工坊 · OOTD 穿搭猜价拆礼盒", 360, 1254);
    ctx.restore();
  }

  function buildPosterData(snap) {
    var info = getSnapshotOutfitInfo(snap);
    var pricing = info.pricing;
    var evalRes = info.evaluation;
    var analysis = info.analysis;
    var styleTitle = (analysis && analysis.styleTitle)
      || (evalRes && evalRes.title)
      || (pricing && pricing.title)
      || "OOTD 精选穿搭";
    var gradeText = "时尚穿搭玩家";
    if (evalRes) {
      gradeText = (evalRes.emotionTag ? evalRes.emotionTag + " " : "")
        + evalRes.grade + " 级 · " + evalRes.title;
    }
    var orig = pricing ? roundUsd(pricing.origTotalUsd) : (evalRes ? roundUsd(evalRes.origTotalUsd) : 0);
    var promo = pricing ? roundUsd(pricing.promoTotalUsd) : (evalRes ? roundUsd(evalRes.promoTotalUsd) : 0);
    var saved = (evalRes && evalRes.savingsUsd !== undefined && evalRes.savingsUsd !== null)
      ? roundUsd(evalRes.savingsUsd)
      : roundUsd(Math.max(0, orig - promo));
    var photoSrc = "";
    if (root.MannequinEngine && typeof root.MannequinEngine.getCurrentPhotoSrc === "function") {
      try {
        photoSrc = root.MannequinEngine.getCurrentPhotoSrc() || "";
      } catch (_err) {
        photoSrc = "";
      }
    }
    if (photoSrc && root.DataService && typeof root.DataService.resolveAssetUrl === "function") {
      photoSrc = root.DataService.resolveAssetUrl(photoSrc) || photoSrc;
    }
    return {
      styleTitle: styleTitle,
      gradeText: gradeText,
      origTotalUsd: orig,
      promoTotalUsd: promo,
      savedUsd: saved,
      hiddenSet: info.hiddenSet || (analysis && analysis.hiddenSet) || null,
      photoSrc: photoSrc,
      userId: state.userId || "guest"
    };
  }

  function renderPosterCanvas(info, seq) {
    var canvas = dom.posterCanvas;
    if (!canvas || typeof canvas.getContext !== "function") return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = 720;
    canvas.height = 1280;
    drawPosterBackdrop(ctx);

    var finish = function (img) {
      if (seq !== state.posterDrawSeq) return;
      drawPosterBackdrop(ctx);
      if (img) {
        drawPosterModelImage(ctx, img);
      } else {
        drawPosterModelPlaceholder(ctx);
      }
      drawPosterTextOverlay(ctx, info);
    };

    if (!info.photoSrc || typeof global.Image !== "function") {
      finish(null);
      return;
    }
    var img = new global.Image();
    var settled = false;
    var timer = global.setTimeout(function () {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      finish(null);
    }, 2600);
    img.onload = function () {
      if (settled) return;
      settled = true;
      global.clearTimeout(timer);
      finish(img);
    };
    img.onerror = function () {
      if (settled) return;
      settled = true;
      global.clearTimeout(timer);
      finish(null);
    };
    img.decoding = "async";
    img.src = info.photoSrc;
  }

  function openPosterModal(snap) {
    cleanupDragState();
    if (!dom.posterModal || !dom.posterCanvas) return;
    var info = buildPosterData(snap);
    state.posterData = info;
    state.posterOpen = true;
    state.posterDrawSeq += 1;
    var seq = state.posterDrawSeq;
    lastFocusedBeforePosterModal = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;
    if (dom.posterFeedbackNote) {
      dom.posterFeedbackNote.hidden = true;
      dom.posterFeedbackNote.textContent = "";
    }
    if (dom.posterDialog) {
      var oldBox = dom.posterDialog.querySelector(".share-fallback-box");
      if (oldBox && oldBox.parentNode) {
        oldBox.parentNode.removeChild(oldBox);
      }
    }
    dom.posterModal.hidden = false;
    if (dom.btnClosePoster && typeof dom.btnClosePoster.focus === "function") {
      dom.btnClosePoster.focus();
    }
    renderPosterCanvas(info, seq);
  }

  function closePosterModal() {
    if (!dom.posterModal) return;
    state.posterDrawSeq += 1;
    state.posterOpen = false;
    state.posterData = null;
    dom.posterModal.hidden = true;
    var returnTo = lastFocusedBeforePosterModal;
    lastFocusedBeforePosterModal = null;
    restoreModalFocus(returnTo);
  }

  function handlePosterDownload() {
    if (!dom.posterCanvas) return;
    try {
      var dataUrl = dom.posterCanvas.toDataURL("image/png");
      if (!dataUrl || dataUrl.indexOf("data:image") !== 0) {
        throw new Error("empty_data_url");
      }
      var link = document.createElement("a");
      link.href = dataUrl;
      link.download = "ootd-poster.png";
      document.body.appendChild(link);
      link.click();
      if (link.parentNode) {
        link.parentNode.removeChild(link);
      }
      showToast("海报已生成，已开始下载！", "ok", 2800);
    } catch (_err) {
      showToast("当前图片受跨域限制无法直接下载，请长按或截图保存海报", "warn", 3800);
    }
  }

  function bindExtendedEvents() {
    if (dom.btnOpenCart) {
      dom.btnOpenCart.addEventListener("click", openCartDrawer);
    }
    if (dom.btnOpenPlaza) {
      dom.btnOpenPlaza.addEventListener("click", function () {
        navigateToPlaza(null);
      });
    }
    if (dom.btnOpenMall) {
      dom.btnOpenMall.addEventListener("click", function () {
        navigateToAppPage("mall.html");
      });
    }
    if (dom.btnOpenCartPage) {
      dom.btnOpenCartPage.addEventListener("click", function () {
        navigateToAppPage("cart.html");
      });
    }
    if (typeof global.addEventListener === "function") {
      global.addEventListener("focus", function () {
        loadCartListForCurrentGender();
      });
    }

    if (dom.stylistCapsule) {
      dom.stylistCapsule.addEventListener("click", toggleStylistCard);
    }
    if (dom.btnCloseStylistCard) {
      dom.btnCloseStylistCard.addEventListener("click", function () {
        closeStylistCard(true);
      });
    }

    if (dom.btnCloseCart) {
      dom.btnCloseCart.addEventListener("click", closeCartDrawer);
    }
    if (dom.cartBackdrop) {
      dom.cartBackdrop.addEventListener("click", function (e) {
        if (e.target === dom.cartBackdrop) {
          closeCartDrawer();
        }
      });
    }
    if (dom.btnCartImport) {
      dom.btnCartImport.addEventListener("click", handleCartImport);
    }
    if (dom.cartImportFile) {
      dom.cartImportFile.addEventListener("change", function () {
        showCartImportError("");
      });
    }
    if (dom.cartImportName) {
      dom.cartImportName.addEventListener("input", function () {
        showCartImportError("");
      });
    }
    if (dom.btnCartCheckout) {
      dom.btnCartCheckout.addEventListener("click", function () {
        openCheckoutDrawer({ source: "cart" });
      });
    }

    if (dom.btnCloseCheckout) {
      dom.btnCloseCheckout.addEventListener("click", closeCheckoutDrawer);
    }
    if (dom.checkoutBackdrop) {
      dom.checkoutBackdrop.addEventListener("click", function (e) {
        if (e.target === dom.checkoutBackdrop && !state.checkoutSubmitting) {
          closeCheckoutDrawer();
        }
      });
    }
    if (dom.btnCheckoutSubmit) {
      dom.btnCheckoutSubmit.addEventListener("click", handleCheckoutSubmit);
    }
    if (dom.btnCheckoutContinue) {
      dom.btnCheckoutContinue.addEventListener("click", closeCheckoutDrawer);
    }

    if (dom.btnClosePoster) {
      dom.btnClosePoster.addEventListener("click", closePosterModal);
    }
    if (dom.posterModal) {
      dom.posterModal.addEventListener("click", function (e) {
        if (e.target === dom.posterModal) {
          closePosterModal();
        }
      });
    }
    if (dom.btnPosterDownload) {
      dom.btnPosterDownload.addEventListener("click", handlePosterDownload);
    }
    if (dom.btnPosterInvite) {
      dom.btnPosterInvite.addEventListener("click", function () {
        copyInviteLinkWithFeedback(dom.posterFeedbackNote, dom.posterDialog);
      });
    }
  }

  /* ==========================================================================
     Status Banners (Floating Layer 1 Top Overlay & Modal Reconciliation)
     ========================================================================== */

  function createActionStatusBanner(opts) {
    var banner = el("div", "status-banner " + (opts.variant || "is-info"));
    banner.appendChild(el("div", null, opts.message));

    if (Array.isArray(opts.actions) && opts.actions.length > 0) {
      var actionsRow = el("div", "banner-actions");
      for (var i = 0; i < opts.actions.length; i += 1) {
        actionsRow.appendChild(opts.actions[i]);
      }
      banner.appendChild(actionsRow);
    }

    if (opts.dismissible && typeof opts.onDismiss === "function") {
      var dismissBtn = el("button", "status-banner-dismiss", "×");
      dismissBtn.type = "button";
      dismissBtn.setAttribute("aria-label", "关闭提示");
      dismissBtn.addEventListener("click", opts.onDismiss);
      banner.appendChild(dismissBtn);
    }

    return banner;
  }

  function buildTimeWindowNoticeText() {
    var win = state.activity && state.activity.time_window ? state.activity.time_window : {};
    var tz = win.timezone || "UTC";
    var startTxt = formatDateTime(win.start, tz);
    var endTxt = formatDateTime(win.end, tz);
    var msg = state.timeWindowStatus === "before_start"
      ? "活动未开始，暂不可拆礼盒（可先试穿穿搭与体验猜价）。"
      : "活动已结束，当前仅供试穿穿搭与猜价体验，不可拆礼盒。";
    if (startTxt && endTxt) {
      msg += " 活动时间：" + startTxt + " ~ " + endTxt + "（" + tz + "）";
    }
    return msg;
  }

  function renderStatusBanners() {
    var host = dom.statusBannerRegion;
    if (!host) return;
    clearChildren(host);

    if (state.bannerDismissed) {
      if (state.hiddenUnlockNotice) {
        host.appendChild(createActionStatusBanner({
          variant: "is-info",
          message: state.hiddenUnlockNotice.message
        }));
        host.hidden = false;
      } else {
        host.hidden = true;
      }
      return;
    }

    var banners = [];
    var dismissFn = function () {
      state.bannerDismissed = true;
      renderStatusBanners();
    };

    if (state.inviteBannerVisible && !state.inviteBannerDismissed) {
      banners.push(createActionStatusBanner({
        variant: "is-info",
        message: "🎉 好友邀请你一起来试衣猜价！",
        dismissible: true,
        onDismiss: function () {
          state.inviteBannerDismissed = true;
          renderStatusBanners();
        }
      }));
    }

    if (state.startupError) {
      var retryLoadBtn = el("button", "btn-secondary", "重试加载");
      retryLoadBtn.type = "button";
      retryLoadBtn.addEventListener("click", function () {
        state.bannerDismissed = false;
        loadActivityAndSync(false);
      });
      banners.push(createActionStatusBanner({
        variant: "is-error",
        message: "活动配置加载异常：" + state.startupError,
        actions: [retryLoadBtn],
        dismissible: true,
        onDismiss: dismissFn
      }));
    }

    if (state.timeWindowStatus === "before_start" || state.timeWindowStatus === "ended") {
      banners.push(createActionStatusBanner({
        variant: "is-warning",
        message: buildTimeWindowNoticeText(),
        dismissible: true,
        onDismiss: dismissFn
      }));
    }

    if (state.drawError && (!dom.giftBoxModal || dom.giftBoxModal.hidden)) {
      var retryDrawBtn = el("button", "btn-primary", "重新拆礼盒");
      retryDrawBtn.type = "button";
      retryDrawBtn.addEventListener("click", handleDrawClick);

      var refreshBtn = el("button", "btn-secondary", state.isRefreshing ? "正在同步..." : "刷新状态");
      refreshBtn.type = "button";
      refreshBtn.disabled = state.isRefreshing;
      refreshBtn.addEventListener("click", handleRefreshState);

      banners.push(createActionStatusBanner({
        variant: "is-error",
        message: state.drawError,
        actions: [retryDrawBtn, refreshBtn],
        dismissible: true,
        onDismiss: dismissFn
      }));
    }

    if (state.reconcileMessage && (!dom.giftBoxModal || dom.giftBoxModal.hidden)) {
      banners.push(createActionStatusBanner({
        variant: "is-info",
        message: state.reconcileMessage,
        dismissible: true,
        onDismiss: dismissFn
      }));
    }

    if (
      state.timeWindowStatus === "active" &&
      state.remainingChances <= 0 &&
      !state.lastDrawResult &&
      !state.drawError &&
      (!dom.giftBoxModal || dom.giftBoxModal.hidden)
    ) {
      banners.push(createActionStatusBanner({
        variant: "is-warning",
        message: "本场参与机会已用完（剩余 0 次），你可以继续试穿穿搭或查看奖池！",
        dismissible: true,
        onDismiss: dismissFn
      }));
    }

    if (state.hiddenUnlockNotice) {
      banners.push(createActionStatusBanner({
        variant: "is-info",
        message: state.hiddenUnlockNotice.message
      }));
    }

    if (banners.length === 0) {
      host.hidden = true;
    } else {
      for (var i = 0; i < banners.length; i += 1) {
        host.appendChild(banners[i]);
      }
      host.hidden = false;
    }
  }

  /* ==========================================================================
     Gift Box Modal -> Coupon Card (CX-E04) / Consolation Card (CX-E05)
     ========================================================================== */

  function findTierByPrizeId(prizeId) {
    if (!prizeId || !state.activity || !Array.isArray(state.activity.tiers)) return null;
    for (var i = 0; i < state.activity.tiers.length; i += 1) {
      if (state.activity.tiers[i] && state.activity.tiers[i].prize_id === prizeId) {
        return state.activity.tiers[i];
      }
    }
    return null;
  }

  function formatCouponRewardDisplay(tier, prizeName) {
    var reward = tier && tier.reward ? tier.reward : null;
    if (!reward) {
      return {
        faceValue: prizeName || "大促优惠权益",
        ruleText: "大促限时礼遇权益"
      };
    }

    var type = reward.type || "coupon";
    var currency = reward.currency || "USD";

    if (type === "points") {
      var pts = Number(reward.value || 0);
      return {
        faceValue: pts + " 积分",
        ruleText: "大促积分奖励，可在账户权益中心兑换"
      };
    }

    if (type === "free_shipping") {
      return {
        faceValue: "免邮权益 1 次",
        ruleText: "单笔订单免运费抵扣一次"
      };
    }

    // "coupon" or default monetary coupon
    var val = reward.value != null ? reward.value : "";
    var face = val !== "" ? (currency + " " + val) : (prizeName || "大促优惠券");
    var minSpend = Number(reward.min_spend || 0);
    var rule = minSpend > 0
      ? ("订单满 " + currency + " " + minSpend + " 立减 " + currency + " " + val)
      : "无门槛立减优惠券";
    return {
      faceValue: face,
      ruleText: rule
    };
  }

  function renderGiftErrorRegion() {
    var host = dom.giftErrorRegion;
    if (!host) return;
    clearChildren(host);

    var blocks = [];

    if (state.timeWindowStatus !== "active") {
      blocks.push(createActionStatusBanner({
        variant: "is-warning",
        message: buildTimeWindowNoticeText()
      }));
    } else if (state.remainingChances <= 0 && !state.lastDrawResult && !state.drawError) {
      blocks.push(createActionStatusBanner({
        variant: "is-warning",
        message: "本场参与机会已用完（剩余 0 次），暂不可继续拆礼盒。"
      }));
    }

    if (state.drawError) {
      var retryBtn = el("button", "btn-primary", "重新拆礼盒");
      retryBtn.type = "button";
      retryBtn.addEventListener("click", handleDrawClick);

      var refreshBtn = el("button", "btn-secondary", state.isRefreshing ? "正在同步..." : "刷新状态");
      refreshBtn.type = "button";
      refreshBtn.disabled = state.isRefreshing;
      refreshBtn.addEventListener("click", handleRefreshState);

      blocks.push(createActionStatusBanner({
        variant: "is-error",
        message: state.drawError,
        actions: [retryBtn, refreshBtn]
      }));
    }

    if (state.reconcileMessage) {
      blocks.push(createActionStatusBanner({
        variant: "is-info",
        message: state.reconcileMessage
      }));
    }

    if (blocks.length === 0) {
      host.hidden = true;
    } else {
      for (var i = 0; i < blocks.length; i += 1) {
        host.appendChild(blocks[i]);
      }
      host.hidden = false;
    }
  }

  function buildShareSummaryText(snap, prizeName) {
    var pricing = snap && snap.pricing ? snap.pricing : state.revealedPricing;
    var evalRes = snap && snap.evaluation ? snap.evaluation : state.guessEvaluation;
    var res = snap && snap.result ? snap.result : {};
    var items = pricing && Array.isArray(pricing.items) ? pricing.items : [];
    var itemNames = [];
    for (var i = 0; i < items.length; i += 1) {
      if (items[i] && items[i].nameZh) {
        itemNames.push(items[i].nameZh);
      }
    }
    var outfitText = itemNames.length > 0 ? itemNames.join(" + ") : "OOTD 精选穿搭";
    var origUsd = pricing ? pricing.origTotalUsd : (evalRes ? evalRes.origTotalUsd : 0);
    var promoUsd = pricing ? pricing.promoTotalUsd : (evalRes ? evalRes.promoTotalUsd : 0);
    var savingsUsd = evalRes ? evalRes.savingsUsd : roundUsd(Math.max(0, origUsd - promoUsd));
    var gradeText = evalRes ? (evalRes.grade + " 级 · " + evalRes.title) : "时尚穿搭玩家";
    var outcomeText = res.won
      ? ("礼盒收获：" + (prizeName || "大促优惠券"))
      : "解锁省钱穿搭攻略（公平开盒未中奖，下次继续冲！）";

    return [
      "OOTD 穿搭战绩：" + outfitText,
      "原价 " + formatUsd(origUsd) + " → 折后 " + formatUsd(promoUsd) + "（直省 " + formatUsd(savingsUsd) + "）",
      "猜价评级：" + gradeText,
      outcomeText
    ].join("\n");
  }

  function execCommandCopyFallback(text) {
    if (typeof document === "undefined" || !document.body || typeof document.execCommand !== "function") {
      return false;
    }
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    var copied = false;
    try {
      ta.focus();
      ta.select();
      if (typeof ta.setSelectionRange === "function") {
        ta.setSelectionRange(0, text.length);
      }
      copied = Boolean(document.execCommand("copy"));
    } catch (_err) {
      copied = false;
    } finally {
      if (ta.parentNode) {
        ta.parentNode.removeChild(ta);
      }
    }
    return copied;
  }

  function showShareResultFeedback(feedbackEl, cardEl, shareText, copied) {
    if (feedbackEl) {
      feedbackEl.textContent = copied
        ? "已复制穿搭战绩，快去分享给好友！"
        : "当前浏览器限制自动剪贴板，请复制下方战绩内容分享给好友：";
      feedbackEl.hidden = false;
    }
    if (!copied && cardEl) {
      var existingBox = cardEl.querySelector(".share-fallback-box");
      if (!existingBox) {
        existingBox = document.createElement("textarea");
        existingBox.className = "share-fallback-box";
        existingBox.readOnly = true;
        existingBox.rows = 5;
        existingBox.setAttribute("aria-label", "可手动复制的穿搭战绩文本");
        cardEl.appendChild(existingBox);
      }
      existingBox.value = shareText;
      existingBox.style.height = "auto";
      existingBox.style.height = Math.max(existingBox.scrollHeight + 2, 104) + "px";
      existingBox.scrollTop = 0;
      try {
        existingBox.focus();
        existingBox.select();
        existingBox.scrollTop = 0;
        existingBox.scrollIntoView({ block: "nearest" });
      } catch (_err) {
        // Ignore selection failures
      }
    }
  }

  function copyShareSummary(shareText, feedbackEl, cardEl) {
    var nav = typeof navigator !== "undefined" ? navigator : null;
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
      try {
        Promise.resolve(nav.clipboard.writeText(shareText)).then(function () {
          showShareResultFeedback(feedbackEl, cardEl, shareText, true);
        }).catch(function () {
          var ok = execCommandCopyFallback(shareText);
          showShareResultFeedback(feedbackEl, cardEl, shareText, ok);
        });
        return;
      } catch (_err) {
        // Fall through to execCommand fallback
      }
    }
    var fallbackOk = execCommandCopyFallback(shareText);
    showShareResultFeedback(feedbackEl, cardEl, shareText, fallbackOk);
  }

  function createShareButtonAndFeedback(cardEl, shareText) {
    var shareBtn = el("button", "btn-secondary", "复制/分享穿搭战绩");
    shareBtn.id = "btn-share-result";
    shareBtn.type = "button";

    var feedbackEl = el("div", "share-feedback-note");
    feedbackEl.id = "share-feedback-note";
    feedbackEl.hidden = true;

    shareBtn.addEventListener("click", function () {
      copyShareSummary(shareText, feedbackEl, cardEl);
    });

    return {
      button: shareBtn,
      feedback: feedbackEl
    };
  }

  function createGotoPayButton(snap, res) {
    var btn = el("button", "btn-primary result-goto-pay-btn", "💳 去付款（演示商城）");
    btn.type = "button";
    btn.id = "btn-result-goto-pay";
    btn.addEventListener("click", function () {
      navigateToGuessPay(snap, res);
    });
    return btn;
  }

  function renderGiftModalResultCard() {
    var host = dom.drawResultContainer;
    if (!host) return;
    clearChildren(host);

    if (!state.lastDrawResult) {
      host.hidden = true;
      return;
    }

    var snap = state.lastDrawResult;
    var res = snap.result;
    var pricing = snap.pricing || state.revealedPricing;
    if (!pricing) {
      var fallbackPair = getEquippedOutfitPair();
      if (fallbackPair.items && fallbackPair.items.length > 0) {
        pricing = computeOutfitPricing(fallbackPair);
      }
    }
    var evalRes = snap.evaluation || state.guessEvaluation;
    var savingsUsd = evalRes
      ? evalRes.savingsUsd
      : (pricing ? roundUsd(Math.max(0, pricing.origTotalUsd - pricing.promoTotalUsd)) : 0);

    var isExhaustedAfterDraw = Number(state.remainingChances) <= 0;

    if (res.won) {
      var tier = findTierByPrizeId(res.prize_id);
      var locale = state.activity ? state.activity.default_locale : "zh";
      var prizeName = (res.prize_name && String(res.prize_name).trim())
        ? String(res.prize_name).trim()
        : (root.H5ConfigAdapter ? root.H5ConfigAdapter.resolveTierName(tier, locale) : "大促优惠券");

      var rewardInfo = formatCouponRewardDisplay(tier, prizeName);
      var couponCard = el("div", "coupon-card draw-result-card is-win");

      couponCard.appendChild(el("span", "coupon-badge", "礼盒开启 · 恭喜获得"));
      couponCard.appendChild(el("div", "modal-title", prizeName));
      couponCard.appendChild(el("div", "coupon-face-value", rewardInfo.faceValue));
      couponCard.appendChild(el("div", "coupon-rule", rewardInfo.ruleText));
      couponCard.appendChild(el(
        "div",
        "coupon-usage",
        "使用规则：可用于刚搭配的穿搭单品（本套大促直省 " + formatUsd(savingsUsd) + "）"
      ));

      var dealText = buildWinOutfitDealText(tier, pricing);
      if (dealText) {
        couponCard.appendChild(el("div", "win-deal-banner", dealText));
      }

      var buyNowBtn = el("button", "btn-primary", "💳 立即用券入手整套同款");
      buyNowBtn.type = "button";
      buyNowBtn.id = "btn-win-buy-now";
      buyNowBtn.addEventListener("click", function () {
        var pairNow = getEquippedOutfitPair();
        var checkoutItems = pricing && Array.isArray(pricing.items) && pricing.items.length > 0
          ? pricing.items
          : (pairNow.items || []);
        openCheckoutDrawer({
          items: checkoutItems,
          couponId: res.prize_id,
          couponName: prizeName,
          source: "gift-win"
        });
      });

      var winBtn = el("button", "btn-secondary", "收下并再搭一套");
      winBtn.type = "button";
      winBtn.addEventListener("click", function () {
        closeGiftModal(true);
      });

      var winShare = createShareButtonAndFeedback(couponCard, buildShareSummaryText(snap, prizeName));
      var winActionsRow = el("div", "result-actions-row");
      winActionsRow.appendChild(buyNowBtn);
      winActionsRow.appendChild(createGotoPayButton(snap, res));
      winActionsRow.appendChild(winBtn);
      winActionsRow.appendChild(winShare.button);
      appendResultExtraActionButtons(winActionsRow, couponCard, winShare.feedback, snap);
      couponCard.appendChild(winActionsRow);
      couponCard.appendChild(winShare.feedback);

      if (isExhaustedAfterDraw) {
        couponCard.appendChild(el(
          "div",
          "inline-e06-note",
          "本场参与机会已用完（剩余 0 次），你可以继续浏览与搭配更多 OOTD！"
        ));
      }

      host.appendChild(couponCard);
      host.hidden = false;
      return;
    }

    // Consolation card (CX-E05)
    var consCard = el("div", "consolation-card draw-result-card is-miss");
    consCard.appendChild(el("span", "coupon-badge", "礼盒开启 · 穿搭省钱攻略"));
    consCard.appendChild(el(
      "div",
      "coupon-rule",
      "这次礼盒虽未开出额外加码券，但你的搭配眼光超棒，刚锁定的穿搭单品大促直省 " + formatUsd(savingsUsd) + "："
    ));

    var items = pricing && Array.isArray(pricing.items) ? pricing.items : [];
    if (items.length > 0) {
      var listEl = el("ul", "consolation-items-list");
      for (var i = 0; i < items.length; i += 1) {
        var it = items[i];
        var itemSaving = roundUsd(Math.max(0, Number(it.origPriceUsd || 0) - Number(it.priceUsd || 0)));
        var row = el("li", "consolation-item-row");
        row.appendChild(el("span", null, it.nameZh));
        row.appendChild(el(
          "span",
          null,
          "原价 " + formatUsd(it.origPriceUsd) + " → 折后 " + formatUsd(it.priceUsd) + "（省 " + formatUsd(itemSaving) + "）"
        ));
        listEl.appendChild(row);
      }
      consCard.appendChild(listEl);
    }

    var retryBtn = el("button", "btn-primary", "再搭一套试试");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", function () {
      closeGiftModal(true);
    });

    var missShare = createShareButtonAndFeedback(consCard, buildShareSummaryText(snap, null));
    var missActionsRow = el("div", "result-actions-row");
    missActionsRow.appendChild(retryBtn);
    missActionsRow.appendChild(createGotoPayButton(snap, res));
    missActionsRow.appendChild(missShare.button);
    appendResultExtraActionButtons(missActionsRow, consCard, missShare.feedback, snap);
    consCard.appendChild(missActionsRow);
    consCard.appendChild(missShare.feedback);

    var missHint = el("div", "miss-plaza-hint");
    missHint.appendChild(el("div", null, "投稿到穿搭广场集赞满 3 次可再解锁 1 次开盒机会"));
    var missGotoBtn = el("button", "btn-secondary", "🏆 去投稿");
    missGotoBtn.type = "button";
    missGotoBtn.id = "btn-miss-goto-plaza";
    missGotoBtn.addEventListener("click", function () {
      navigateToPlaza(snap);
    });
    missHint.appendChild(missGotoBtn);
    consCard.appendChild(missHint);

    if (isExhaustedAfterDraw) {
      consCard.appendChild(el(
        "div",
        "inline-e06-note",
        "本场参与机会已用完（剩余 0 次），你可以继续在舞台自由试穿搭配。"
      ));
    }

    host.appendChild(consCard);
    host.hidden = false;
  }

  function renderGiftModal() {
    if (state.guessEvaluation) {
      var ev = state.guessEvaluation;
      if (dom.giftPriceSummary) {
        dom.giftPriceSummary.textContent =
          "真实折后价 " + formatUsd(ev.promoTotalUsd) +
          "（省 " + formatUsd(ev.savingsUsd) + "）· 你的猜价 " + formatUsd(ev.guessPrice);
      }
      if (dom.giftGradeBadge) {
        var gradeKey = String(ev.grade || "B").toLowerCase();
        dom.giftGradeBadge.textContent = ev.grade + " 级 · " + (ev.emotionTag ? ev.emotionTag + " " : "") + ev.title;
        dom.giftGradeBadge.className = "gift-grade-badge grade-" + gradeKey;
        dom.giftGradeBadge.hidden = false;
      }
      if (dom.giftEvalComment) {
        dom.giftEvalComment.textContent = ev.comment || "";
        dom.giftEvalComment.hidden = !ev.comment;
      }
    } else {
      if (dom.giftGradeBadge) {
        dom.giftGradeBadge.hidden = true;
      }
      if (dom.giftEvalComment) {
        dom.giftEvalComment.textContent = "";
        dom.giftEvalComment.hidden = true;
      }
    }

    var hasResult = Boolean(state.lastDrawResult);
    if (dom.giftBoxStage) {
      dom.giftBoxStage.hidden = hasResult;
    }

    if (dom.giftBoxBtn && dom.giftBoxEmblemBtn) {
      if (state.isDrawing) {
        dom.giftBoxBtn.disabled = true;
        dom.giftBoxEmblemBtn.disabled = true;
        dom.giftBoxBtn.classList.add("is-loading");
        dom.giftBoxEmblemBtn.classList.add("is-loading");
        dom.giftBoxBtn.textContent = "正在开启礼盒...";
        if (dom.giftBoxSubtitle) {
          dom.giftBoxSubtitle.textContent = "礼盒开启中，祝你好运...";
        }
      } else {
        dom.giftBoxBtn.classList.remove("is-loading");
        dom.giftBoxEmblemBtn.classList.remove("is-loading");

        if (state.timeWindowStatus !== "active") {
          dom.giftBoxBtn.disabled = true;
          dom.giftBoxEmblemBtn.disabled = true;
          dom.giftBoxBtn.textContent = state.timeWindowStatus === "before_start"
            ? "活动未开始，暂不可开"
            : "活动已结束，暂不可开";
          if (dom.giftBoxSubtitle) {
            dom.giftBoxSubtitle.textContent = "当前不在活动开放时间内";
          }
        } else if (state.remainingChances <= 0) {
          dom.giftBoxBtn.disabled = true;
          dom.giftBoxEmblemBtn.disabled = true;
          dom.giftBoxBtn.textContent = "本场机会已用完";
          if (dom.giftBoxSubtitle) {
            dom.giftBoxSubtitle.textContent = "本场机会已全部使用";
          }
        } else {
          dom.giftBoxBtn.disabled = false;
          dom.giftBoxEmblemBtn.disabled = false;
          dom.giftBoxBtn.textContent = "打开礼盒";
          if (dom.giftBoxSubtitle) {
            dom.giftBoxSubtitle.textContent = "点击礼盒拆开，有机会赢取大促优惠券（剩 " + state.remainingChances + " 次）";
          }
        }
      }
    }

    renderGiftErrorRegion();
    renderGiftModalResultCard();
  }

  function restoreModalFocus(targetEl) {
    if (
      targetEl &&
      typeof targetEl.focus === "function" &&
      (!targetEl.disabled) &&
      (typeof document === "undefined" || !document.contains || document.contains(targetEl))
    ) {
      try {
        targetEl.focus();
      } catch (_err) {
        // Ignore focus restoration errors on detached/hidden elements
      }
    }
  }

  function openGiftBoxModal() {
    if (state.isDrawing || (dom.giftBoxModal && !dom.giftBoxModal.hidden)) {
      return;
    }
    cleanupDragState();

    var pair = getEquippedOutfitPair();
    if (!isGuessOutfitReady(pair) || !dom.giftBoxModal) return;

    lastFocusedBeforeGiftModal = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;

    var pricing = computeOutfitPricing(pair);
    var guessVal = dom.guessSlider ? Number(dom.guessSlider.value) : pricing.origTotalUsd * 0.7;
    var evalRes = root.H5ConfigAdapter.evaluateGuess(guessVal, pricing.origTotalUsd, pricing.promoTotalUsd);
    var outfitItems = Array.isArray(pricing.items) ? pricing.items : [];
    if (outfitItems.length === 1) {
      evalRes = buildLocalSingleEvaluation(evalRes, pricing, outfitItems[0], state.mannequinGender);
    }

    state.guessRevealed = true;
    state.guessEvaluation = evalRes;
    state.revealedPricing = pricing;
    state.lastDrawResult = null;
    state.drawError = null;
    state.reconcileMessage = null;
    state.bannerDismissed = false;

    dom.giftBoxModal.hidden = false;
    renderGiftModal();
    renderStatusBanners();

    if (dom.giftBoxBtn && !dom.giftBoxBtn.disabled && typeof dom.giftBoxBtn.focus === "function") {
      dom.giftBoxBtn.focus();
    } else if (dom.btnCloseGiftModal && typeof dom.btnCloseGiftModal.focus === "function") {
      dom.btnCloseGiftModal.focus();
    }
  }

  function closeGiftModal(clearResult) {
    if (!dom.giftBoxModal || state.isDrawing) return;
    dom.giftBoxModal.hidden = true;
    if (clearResult) {
      state.lastDrawResult = null;
    }
    state.drawError = null;
    state.reconcileMessage = null;
    renderStatusBanners();
    var returnTo = lastFocusedBeforeGiftModal;
    lastFocusedBeforeGiftModal = null;
    restoreModalFocus(returnTo);
  }

  function handleDrawClick() {
    if (state.isDrawing) return;
    if (state.timeWindowStatus !== "active" || state.remainingChances <= 0) {
      renderGiftModal();
      renderStatusBanners();
      return;
    }

    state.isDrawing = true;
    state.drawError = null;
    state.reconcileMessage = null;
    state.bannerDismissed = false;
    renderGiftModal();
    renderStatusBanners();

    Promise.all([
      root.DataService.draw(state.userId),
      delayMs(280)
    ]).then(function (results) {
      var res = results[0];
      state.isDrawing = false;

      if (res && res.ok) {
        state.remainingChances = Math.max(0, Number(res.remaining_chances || 0));

        if (res.won && res.prize_id && state.activity && Array.isArray(state.activity.tiers)) {
          for (var i = 0; i < state.activity.tiers.length; i += 1) {
            var tier = state.activity.tiers[i];
            if (tier && tier.prize_id === res.prize_id) {
              tier.issued = Number(tier.issued || 0) + 1;
              tier.remaining = Math.max(0, Number(tier.stock_total || 0) - tier.issued);
              break;
            }
          }
        }

        state.lastDrawResult = {
          result: res,
          pricing: state.revealedPricing,
          evaluation: state.guessEvaluation,
          analysis: state.stylistAnalysis || (state.guessEvaluation && state.guessEvaluation.styleTitle ? state.guessEvaluation : null)
        };

        renderCornerMeta();
        renderGiftModal();
        renderStatusBanners();
        if (dom.poolModal && !dom.poolModal.hidden) {
          renderPoolModal();
        }
        return;
      }

      if (res && res.status === 403) {
        var msg403 = res.message ? String(res.message) : "";
        var twStatus = (root.DataService && typeof root.DataService.getTimeWindowStatus === "function" && state.activity && state.activity.time_window)
          ? root.DataService.getTimeWindowStatus(state.activity.time_window)
          : "";
        var isBeforeStart = msg403.indexOf("尚未开始") !== -1 ||
          msg403.indexOf("未开始") !== -1 ||
          twStatus === "before_start";
        state.timeWindowStatus = isBeforeStart ? "before_start" : "ended";
        renderCornerMeta();
        renderGiftModal();
        renderStatusBanners();
        return;
      }

      if (res && res.status === 429) {
        state.remainingChances = 0;
        renderCornerMeta();
        renderGiftModal();
        renderStatusBanners();
        return;
      }

      state.drawError = (res && res.message) || "网络开小差了，请点击重试（不会误扣次数或虚报中奖）";
      renderGiftModal();
      renderStatusBanners();
    }).catch(function () {
      state.isDrawing = false;
      state.drawError = "网络开小差了，请点击重试（不会误扣次数或虚报中奖）";
      renderGiftModal();
      renderStatusBanners();
    });
  }

  function handleRefreshState() {
    if (state.isRefreshing) return;
    state.isRefreshing = true;
    state.bannerDismissed = false;
    renderGiftModal();
    renderStatusBanners();

    var actId = state.activity && state.activity.activity_id ? state.activity.activity_id : undefined;
    root.DataService.refreshState(actId).then(function (res) {
      state.isRefreshing = false;
      if (res && res.activity) {
        state.activity = res.activity;
      }
      if (res && res.timeWindowStatus) {
        state.timeWindowStatus = res.timeWindowStatus;
      }
      if (res && res.userState && res.userState.remainingChances != null) {
        state.remainingChances = Math.max(0, Number(res.userState.remainingChances));
      } else {
        state.remainingChances = root.DataService.getCurrentRemainingChances(state.userId);
      }

      if (res && res.ok) {
        state.drawError = null;
        state.startupError = null;
        var totalDraws = res.stats && res.stats.total_draws != null ? res.stats.total_draws : "--";
        state.reconcileMessage = "已同步最新状态：剩余 " + state.remainingChances + " 次，总参与 " + totalDraws + " 次";
      } else {
        state.drawError = (res && res.message) || "刷新状态失败，请稍后重试";
      }

      renderCornerMeta();
      renderGiftModal();
      renderStatusBanners();
      if (dom.poolModal && !dom.poolModal.hidden) {
        renderPoolModal();
      }
      loadAndApplyWardrobe(state.mannequinGender);
    }).catch(function () {
      state.isRefreshing = false;
      state.drawError = "刷新状态失败，请检查网络连接后重试";
      renderGiftModal();
      renderStatusBanners();
    });
  }

  /* ==========================================================================
     Prize Pool Modal (CX-E02, CX-E08)
     ========================================================================== */

  function renderPoolModal() {
    if (!dom.poolTierList || !state.activity) return;
    var act = state.activity;
    var tiers = Array.isArray(act.tiers) ? act.tiers : [];
    var locale = act.default_locale || "zh";

    if (dom.poolRuleSummary) {
      dom.poolRuleSummary.textContent = act.ruleSummary || "公平随机开盒，各档名额抢完即止、不回落。";
    }

    clearChildren(dom.poolTierList);
    for (var i = 0; i < tiers.length; i += 1) {
      var tier = tiers[i];
      if (!tier) continue;
      var remaining = Math.max(0, Number(tier.remaining != null ? tier.remaining : 0));
      var stockTotal = Math.max(0, Number(tier.stock_total || 0));
      var pct = roundUsd(Number(tier.probability || 0) * 100);
      var soldOut = remaining <= 0;

      var li = el("li", "pool-tier-item" + (soldOut ? " is-sold-out" : ""));
      var topRow = el("div", "pool-tier-top");
      topRow.appendChild(el("strong", null, root.H5ConfigAdapter.resolveTierName(tier, locale)));
      if (soldOut) {
        topRow.appendChild(el("span", "badge-sold-out", "已抢光"));
      }
      li.appendChild(topRow);

      var metaRow = el("div", "pool-tier-meta");
      metaRow.appendChild(el("span", null, "中奖概率：" + pct + "%"));
      metaRow.appendChild(el("span", null, "总名额：" + stockTotal));
      metaRow.appendChild(el("span", null, "实时剩余：" + remaining));
      li.appendChild(metaRow);

      dom.poolTierList.appendChild(li);
    }

    if (dom.poolNoPrizeNote) {
      var noPrizePct = root.H5ConfigAdapter.getNoPrizePct(tiers);
      var noteParts = [];
      if (noPrizePct > 0) {
        noteParts.push("未中奖概率：" + noPrizePct + "%");
      }
      noteParts.push("各档名额抢完即止、不回落；猜价结果仅影响称号与省钱清单，不改变开盒概率。");
      dom.poolNoPrizeNote.textContent = noteParts.join("。");
    }
  }

  function openPoolModal() {
    cleanupDragState();
    if (!dom.poolModal) return;
    lastFocusedBeforePoolModal = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;
    renderPoolModal();
    dom.poolModal.hidden = false;
    if (dom.btnClosePool && typeof dom.btnClosePool.focus === "function") {
      dom.btnClosePool.focus();
    }
  }

  function closePoolModal() {
    if (!dom.poolModal) return;
    dom.poolModal.hidden = true;
    var returnTo = lastFocusedBeforePoolModal;
    lastFocusedBeforePoolModal = null;
    restoreModalFocus(returnTo);
  }

  /* ==========================================================================
     Win History Modal (🎁中奖记录)
     ========================================================================== */

  function renderHistoryModal() {
    if (!dom.historyList || !dom.historyEmpty) return;
    clearChildren(dom.historyList);

    var userState = root.DataService && typeof root.DataService.getUserState === "function"
      ? root.DataService.getUserState(state.userId)
      : null;
    var history = userState && Array.isArray(userState.winHistory) ? userState.winHistory : [];

    if (history.length === 0) {
      dom.historyEmpty.hidden = false;
      dom.historyList.hidden = true;
      return;
    }

    dom.historyEmpty.hidden = true;
    dom.historyList.hidden = false;

    var locale = state.activity ? state.activity.default_locale : "zh";
    var tz = state.activity && state.activity.time_window ? state.activity.time_window.timezone : undefined;

    for (var i = history.length - 1; i >= 0; i -= 1) {
      var entry = history[i];
      if (!entry) continue;
      var tier = findTierByPrizeId(entry.prize_id);
      var prizeName = (entry.prize_name && String(entry.prize_name).trim())
        ? String(entry.prize_name).trim()
        : (root.H5ConfigAdapter ? root.H5ConfigAdapter.resolveTierName(tier, locale) : (entry.prize_id || "大促优惠券"));
      var rewardInfo = formatCouponRewardDisplay(tier, prizeName);
      var timeText = entry.won_at ? formatDateTime(entry.won_at, tz) : "";

      var li = el("li", "win-history-item");
      var topRow = el("div", "win-history-top");
      topRow.appendChild(el("span", null, prizeName));
      topRow.appendChild(el("span", "win-history-value", rewardInfo.faceValue));
      li.appendChild(topRow);

      var metaRow = el("div", "win-history-meta");
      metaRow.appendChild(el("span", null, rewardInfo.ruleText));
      if (timeText) {
        metaRow.appendChild(el("span", null, timeText));
      }
      li.appendChild(metaRow);
      dom.historyList.appendChild(li);
    }
  }

  function openHistoryModal() {
    cleanupDragState();
    if (!dom.historyModal) return;
    lastFocusedBeforeHistoryModal = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;
    renderHistoryModal();
    dom.historyModal.hidden = false;
    if (dom.btnCloseHistory && typeof dom.btnCloseHistory.focus === "function") {
      dom.btnCloseHistory.focus();
    }
  }

  function closeHistoryModal() {
    if (!dom.historyModal) return;
    dom.historyModal.hidden = true;
    var returnTo = lastFocusedBeforeHistoryModal;
    lastFocusedBeforeHistoryModal = null;
    restoreModalFocus(returnTo);
  }

  /* ==========================================================================
     Activity Loading & Hidden Debug Gate (?debug=1 in mock mode ONLY)
     ========================================================================== */

  function applyLoadedActivity(activity, timeWindowStatus) {
    state.activity = activity;
    state.timeWindowStatus = timeWindowStatus || root.DataService.getTimeWindowStatus(activity.time_window);
    var fallbackCatalog = root.MockData ? root.MockData.CATALOG_ITEMS : [];
    state.h5Config = root.H5ConfigAdapter.adaptH5Config(activity.h5_config, fallbackCatalog);
    state.remainingChances = root.DataService.getCurrentRemainingChances(state.userId);
  }

  function loadActivityAndSync(preserveResult) {
    return root.DataService.loadActivity().then(function (res) {
      if (res && res.ok && res.activity) {
        state.startupError = null;
        applyLoadedActivity(res.activity, res.timeWindowStatus);
      } else {
        state.startupError = (res && res.message) || "活动加载失败，请点击重试";
        if (!state.activity) {
          var fallbackAct = {
            activity_id: "offline_fallback",
            default_locale: "zh",
            tiers: [],
            time_window: null,
            ruleSummary: "当前未能连接活动服务，仅展示离线穿搭试穿预览。"
          };
          applyLoadedActivity(fallbackAct, "active");
        }
      }

      if (!preserveResult) {
        state.lastDrawResult = null;
      }

      renderRacks();
      renderCornerMeta();
      syncBottomGuessBar();
      renderStatusBanners();
      loadCartListForCurrentGender();
      if (dom.giftBoxModal && !dom.giftBoxModal.hidden) {
        renderGiftModal();
      }
      if (dom.poolModal && !dom.poolModal.hidden) {
        renderPoolModal();
      }
      if (dom.historyModal && !dom.historyModal.hidden) {
        renderHistoryModal();
      }
      loadAndApplyWardrobe(state.mannequinGender);
      syncChancesFromRewards();
    });
  }

  function setupDebugGate() {
    var ds = root.DataService;
    var allowDebug = Boolean(ds && ds.mode === "mock" && ds.debugExpanded);

    if (!allowDebug) {
      if (dom.btnToggleDebug) dom.btnToggleDebug.hidden = true;
      if (dom.debugPopover) dom.debugPopover.hidden = true;
      return;
    }

    if (dom.btnToggleDebug) {
      dom.btnToggleDebug.hidden = false;
      dom.btnToggleDebug.setAttribute("aria-expanded", "false");
      dom.btnToggleDebug.addEventListener("click", function () {
        if (!dom.debugPopover) return;
        var nextOpen = dom.debugPopover.hidden;
        dom.debugPopover.hidden = !nextOpen;
        dom.btnToggleDebug.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      });
    }

    if (dom.debugPopover) {
      dom.debugPopover.hidden = true;
      var scenarioBtns = dom.debugPopover.querySelectorAll("[data-scenario]");
      for (var i = 0; i < scenarioBtns.length; i += 1) {
        scenarioBtns[i].addEventListener("click", function (e) {
          var scenario = e.currentTarget.getAttribute("data-scenario");
          var res = ds.setMockScenario(scenario);
          if (dom.debugStatusNote) {
            dom.debugStatusNote.textContent = SCENARIO_LABELS[scenario] || ("当前模拟：" + scenario);
          }
          state.drawError = null;
          state.bannerDismissed = false;
          state.reconcileMessage = scenario === "next_draw_error"
            ? "已模拟下次拆盒断网/500：请确认猜价后点击礼盒验证异常保护"
            : null;
          if (scenario === "normal") {
            state.lastDrawResult = null;
          }
          if (res && res.remainingChances != null) {
            state.remainingChances = res.remainingChances;
          }
          if (res && res.timeWindowStatus) {
            state.timeWindowStatus = res.timeWindowStatus;
          }
          renderCornerMeta();
          renderStatusBanners();
          loadActivityAndSync(scenario !== "normal");
        });
      }
    }
  }

  /* ==========================================================================
     Event Wiring & Initialization
     ========================================================================== */

  function bindRackScrollControls() {
    var bindHintScroll = function (listEl, prevBtn, nextBtn) {
      if (!listEl) return;
      listEl.addEventListener("scroll", function () {
        updateRackHintsForList(listEl, prevBtn, nextBtn);
      }, { passive: true });

      if (prevBtn) {
        prevBtn.addEventListener("click", function () {
          try {
            listEl.scrollBy({ top: -110, behavior: "smooth" });
          } catch (_err) {
            listEl.scrollTop = Math.max(0, listEl.scrollTop - 110);
          }
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener("click", function () {
          try {
            listEl.scrollBy({ top: 110, behavior: "smooth" });
          } catch (_err) {
            listEl.scrollTop += 110;
          }
        });
      }
    };

    bindHintScroll(dom.rackTopList, dom.leftRackPrev, dom.leftRackNext);
    bindHintScroll(dom.rackBottomList, dom.rightRackPrev, dom.rightRackNext);

    global.addEventListener("resize", updateAllRackHints, { passive: true });
  }

  function bindEvents() {
    bindGlobalPointerDragListeners();
    bindRackScrollControls();
    bindMannequinInteractions();

    if (dom.btnGenderMale) {
      dom.btnGenderMale.addEventListener("click", function () {
        setMannequinGender("male");
      });
    }
    if (dom.btnGenderFemale) {
      dom.btnGenderFemale.addEventListener("click", function () {
        setMannequinGender("female");
      });
    }

    if (dom.guessSlider) {
      dom.guessSlider.addEventListener("input", updateGuessReadout);
      dom.guessSlider.addEventListener("change", updateGuessReadout);
    }

    if (dom.btnConfirmGuess) {
      dom.btnConfirmGuess.addEventListener("click", openGiftBoxModal);
    }

    if (dom.btnCloseGiftModal) {
      dom.btnCloseGiftModal.addEventListener("click", function () {
        closeGiftModal(false);
      });
    }

    if (dom.giftBoxModal) {
      dom.giftBoxModal.addEventListener("click", function (e) {
        if (e.target === dom.giftBoxModal) {
          closeGiftModal(false);
        }
      });
    }

    if (dom.giftBoxBtn) {
      dom.giftBoxBtn.addEventListener("click", handleDrawClick);
    }
    if (dom.giftBoxEmblemBtn) {
      dom.giftBoxEmblemBtn.addEventListener("click", handleDrawClick);
    }

    if (dom.btnQuickOutfit) {
      dom.btnQuickOutfit.addEventListener("click", equipQuickOutfit);
    }
    if (dom.btnOpenHistory) {
      dom.btnOpenHistory.addEventListener("click", openHistoryModal);
    }
    if (dom.btnCloseHistory) {
      dom.btnCloseHistory.addEventListener("click", closeHistoryModal);
    }
    if (dom.historyModal) {
      dom.historyModal.addEventListener("click", function (e) {
        if (e.target === dom.historyModal) {
          closeHistoryModal();
        }
      });
    }

    if (dom.btnOpenPool) {
      dom.btnOpenPool.addEventListener("click", openPoolModal);
    }
    if (dom.btnClosePool) {
      dom.btnClosePool.addEventListener("click", closePoolModal);
    }
    if (dom.poolModal) {
      dom.poolModal.addEventListener("click", function (e) {
        if (e.target === dom.poolModal) {
          closePoolModal();
        }
      });
    }

    bindExtendedEvents();

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (gesture) {
          cleanupDragState();
        }
        if (dom.posterModal && !dom.posterModal.hidden) {
          closePosterModal();
        } else if (dom.checkoutBackdrop && !dom.checkoutBackdrop.hidden) {
          if (!state.checkoutSubmitting) {
            closeCheckoutDrawer();
          }
        } else if (dom.cartBackdrop && !dom.cartBackdrop.hidden) {
          closeCartDrawer();
        } else if (state.stylistCardOpen) {
          closeStylistCard(true);
        } else if (dom.historyModal && !dom.historyModal.hidden) {
          closeHistoryModal();
        } else if (dom.poolModal && !dom.poolModal.hidden) {
          closePoolModal();
        } else if (dom.giftBoxModal && !dom.giftBoxModal.hidden) {
          closeGiftModal(false);
        } else if (dom.debugPopover && !dom.debugPopover.hidden) {
          dom.debugPopover.hidden = true;
          if (dom.btnToggleDebug) {
            dom.btnToggleDebug.setAttribute("aria-expanded", "false");
          }
        }
      }
    });
  }

  function init() {
    if (shouldRedirectEntryToMall()) {
      redirectEntryToMall();
      return;
    }
    cacheDom();
    renderLayer0Feed();

    if (root.MannequinEngine && dom.mannequinStage) {
      root.MannequinEngine.mount(dom.mannequinStage);
      root.MannequinEngine.setAngle(0);
      root.MannequinEngine.clearAll();

      if (typeof state.unsubscribePendingCombo === "function") {
        state.unsubscribePendingCombo();
        state.unsubscribePendingCombo = null;
      }
      if (typeof root.MannequinEngine.onPendingComboChange === "function") {
        state.unsubscribePendingCombo = root.MannequinEngine.onPendingComboChange(function (info) {
          state.pendingTryonInfo = (info && info.pending) ? info : null;
          if (state.pendingTryonInfo) {
            scheduleWardrobePoll();
          } else {
            stopWardrobePoll();
          }
        });
      }

      if (typeof state.unsubscribeHiddenUnlock === "function") {
        state.unsubscribeHiddenUnlock();
        state.unsubscribeHiddenUnlock = null;
      }
      if (typeof root.MannequinEngine.onHiddenSetUnlock === "function") {
        state.unsubscribeHiddenUnlock = root.MannequinEngine.onHiddenSetUnlock(function (payload) {
          handleHiddenSetUnlock(payload);
        });
      }

      // 初始固定女档：不记忆上次性别，每次进入默认女模
      state.mannequinGender = "female";
      root.MannequinEngine.setGender(state.mannequinGender);
      syncGenderSwitchUI();
      syncFeedCategoryTab(state.mannequinGender);
    }

    if (root.DataService) {
      state.userId = root.DataService.getOrCreateUserId();
      state.refInviter = root.DataService.refInviter || null;
      if (
        state.refInviter &&
        root.DataService.mode === "api" &&
        String(state.refInviter).trim() !== String(state.userId).trim()
      ) {
        state.inviteBannerVisible = true;
      }
    }

    bindEvents();
    if (typeof global.addEventListener === "function") {
      global.addEventListener("beforeunload", function () {
        stopWardrobePoll();
        stopCartTryonPolling();
        if (state.hiddenUnlockTimer) {
          clearTimeout(state.hiddenUnlockTimer);
          state.hiddenUnlockTimer = null;
        }
      });
    }
    setupDebugGate();
    syncBottomGuessBar();
    renderCornerMeta();
    renderHiddenCollectionBadge();
    loadActivityAndSync(false);
  }

  root.PlayApp = {
    init: init,
    getState: function () {
      return state;
    },
    equipQuickOutfit: equipQuickOutfit,
    openHistoryModal: openHistoryModal,
    closeHistoryModal: closeHistoryModal,
    openPoolModal: openPoolModal,
    closePoolModal: closePoolModal,
    closeGiftModal: closeGiftModal,
    openCartDrawer: openCartDrawer,
    closeCartDrawer: closeCartDrawer,
    openCheckoutDrawer: openCheckoutDrawer,
    closeCheckoutDrawer: closeCheckoutDrawer,
    openPosterModal: openPosterModal,
    closePosterModal: closePosterModal,
    refreshStylistAnalysis: refreshStylistAnalysisForCurrentOutfit
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = root.PlayApp;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);

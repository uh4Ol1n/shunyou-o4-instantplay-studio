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

  var FEED_BADGES = ["2件装", "加绒可选", "大促特惠", "人气热卖", "限时直降"];
  var LAYER0_CARD_LIMIT = 12;
  var DROP_HITBOX_EXPAND_PX = 18;
  var MOUSE_DRAG_THRESHOLD_PX = 6;
  var TOUCH_SWIPE_THRESHOLD_PX = 8;
  var LONG_PRESS_MS = 220;
  var CLICK_SUPPRESS_MS = 350;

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
    pendingTryonInfo: null,
    wardrobePollTimer: null,
    unsubscribePendingCombo: null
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
    dom.feedGrid = qs("feed-grid");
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
  }

  /* ==========================================================================
     Layer 0: Non-Interactive E-Commerce Apparel Feed
     ========================================================================== */

  function buildFeedPromoBadge(item, idx) {
    var tags = Array.isArray(item.tags) ? item.tags : [];
    for (var i = 0; i < tags.length; i += 1) {
      if (tags[i] === "限时低价") return "大促特惠";
      if (tags[i] === "秋冬" || tags[i] === "保暖") return "加绒可选";
      if (tags[i] === "百搭") return "2件装";
    }
    return FEED_BADGES[idx % FEED_BADGES.length];
  }

  function buildFeedSalesText(item, idx) {
    var rating = Number(item.rating || 4.2);
    var vol = (1.1 + ((idx * 7 + Math.round(rating * 10)) % 36) * 0.2).toFixed(1);
    return "已拼 " + vol + "万件";
  }

  function renderLayer0Feed() {
    var host = dom.feedGrid;
    if (!host || !root.MockData || !root.H5ConfigAdapter) return;
    clearChildren(host);

    var rawPool = [];
    if (Array.isArray(root.MockData.CATALOG_ITEMS)) {
      rawPool = rawPool.concat(root.MockData.CATALOG_ITEMS);
    }
    if (Array.isArray(root.MockData.SUPPLEMENTAL_ITEMS)) {
      rawPool = rawPool.concat(root.MockData.SUPPLEMENTAL_ITEMS);
    }

    var wearables = root.H5ConfigAdapter.filterWearableItems(rawPool);
    var feedItems = wearables.slice(0, LAYER0_CARD_LIMIT);

    for (var i = 0; i < feedItems.length; i += 1) {
      var item = feedItems[i];
      var card = el("div", "feed-card");

      var thumb = el("div", "feed-card-thumb");
      var badge = el("span", "feed-card-badge", buildFeedPromoBadge(item, i));
      thumb.appendChild(badge);

      if (root.MannequinEngine && typeof root.MannequinEngine.buildGarmentThumbnailSvg === "function") {
        var svg = root.MannequinEngine.buildGarmentThumbnailSvg(item);
        if (svg) {
          thumb.appendChild(svg);
        }
      }

      var title = el("div", "feed-card-title", item.nameZh);
      var meta = el("div", "feed-card-meta");

      var priceWrap = el("span", "feed-card-price");
      priceWrap.appendChild(document.createTextNode(formatUsd(item.priceUsd)));
      if (item.origPriceUsd > item.priceUsd) {
        var origSpan = el("span", null, " " + formatUsd(item.origPriceUsd));
        origSpan.style.fontSize = "10px";
        origSpan.style.fontWeight = "500";
        origSpan.style.color = "#9CA3AF";
        origSpan.style.textDecoration = "line-through";
        origSpan.style.marginLeft = "3px";
        priceWrap.appendChild(origSpan);
      }

      var sales = el("span", "feed-card-sales", buildFeedSalesText(item, i));
      meta.appendChild(priceWrap);
      meta.appendChild(sales);

      card.appendChild(thumb);
      card.appendChild(title);
      card.appendChild(meta);
      host.appendChild(card);
    }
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

    return root.DataService.loadTryonWardrobe(g).then(function (wardrobeData) {
      if (!wardrobeData) {
        return null;
      }
      if (reqSeq !== state.wardrobeSeqByGender[g]) {
        return null;
      }
      if (state.h5Config && root.H5ConfigAdapter && typeof root.H5ConfigAdapter.mergeTryonWardrobe === "function") {
        state.h5Config = root.H5ConfigAdapter.mergeTryonWardrobe(state.h5Config, g, wardrobeData);
      }
      if (g === state.mannequinGender) {
        reconcileEquippedForGender(g);
      }
      if (root.MannequinEngine && typeof root.MannequinEngine.setTryonWardrobe === "function") {
        root.MannequinEngine.setTryonWardrobe(g, wardrobeData);
      }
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
    renderRacks();
    renderCornerMeta();
    onOutfitMutated();
    loadAndApplyWardrobe(gender);
  }

  function syncBottomGuessBar() {
    var pair = getEquippedOutfitPair();
    if (!pair.ready) {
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
      nextBtn.classList.toggle("is-hidden-hint", !canScrollDown);
      nextBtn.setAttribute("aria-hidden", canScrollDown ? "false" : "true");
      nextBtn.tabIndex = canScrollDown ? 0 : -1;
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

  function createRackCardElement(item) {
    var card = el("button", "rack-card");
    card.type = "button";
    card.setAttribute("role", "listitem");
    card.setAttribute("data-item-id", item.itemId);
    card.setAttribute("data-slot", item.slot);
    card.setAttribute("aria-pressed", "false");
    card.setAttribute("aria-label", item.nameZh + " 吊牌原价 " + formatUsd(item.origPriceUsd));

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

    bindRackCardEvents(card, item);
    return card;
  }

  function renderRackList(listEl, items) {
    if (!listEl) return;
    clearChildren(listEl);
    var safeItems = Array.isArray(items) ? items : [];
    for (var i = 0; i < safeItems.length; i += 1) {
      if (!safeItems[i]) continue;
      listEl.appendChild(createRackCardElement(safeItems[i]));
    }
  }

  function renderRacks() {
    if (!state.h5Config) return;
    var catalog = getActiveGenderCatalog();
    renderRackList(dom.rackTopList, catalog.topItems);
    renderRackList(dom.rackBottomList, catalog.bottomItems);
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
          var altIdx = (tops.indexOf(topPick) + 1) % tops.length;
          if (tops.length > 1) {
            topPick = tops[altIdx];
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
      host.hidden = true;
      return;
    }

    var banners = [];
    var dismissFn = function () {
      state.bannerDismissed = true;
      renderStatusBanners();
    };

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

      var winBtn = el("button", "btn-primary", "收下并再搭一套");
      winBtn.type = "button";
      winBtn.addEventListener("click", function () {
        closeGiftModal(true);
      });

      var winShare = createShareButtonAndFeedback(couponCard, buildShareSummaryText(snap, prizeName));
      var winActionsRow = el("div", "result-actions-row");
      winActionsRow.appendChild(winBtn);
      winActionsRow.appendChild(winShare.button);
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
      "这次优惠券差一点就到你手中啦！但你的搭配眼光超棒，刚锁定的穿搭单品大促直省 " + formatUsd(savingsUsd) + "："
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
    missActionsRow.appendChild(missShare.button);
    consCard.appendChild(missActionsRow);
    consCard.appendChild(missShare.feedback);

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
        dom.giftGradeBadge.textContent = ev.grade + " 级 · " + ev.title;
        dom.giftGradeBadge.className = "gift-grade-badge grade-" + gradeKey;
        dom.giftGradeBadge.hidden = false;
      }
    } else if (dom.giftGradeBadge) {
      dom.giftGradeBadge.hidden = true;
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
    if (!pair.ready || !dom.giftBoxModal) return;

    lastFocusedBeforeGiftModal = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;

    var pricing = computeOutfitPricing(pair);
    var guessVal = dom.guessSlider ? Number(dom.guessSlider.value) : pricing.origTotalUsd * 0.7;
    var evalRes = root.H5ConfigAdapter.evaluateGuess(guessVal, pricing.origTotalUsd, pricing.promoTotalUsd);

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
          evaluation: state.guessEvaluation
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

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (gesture) {
          cleanupDragState();
        }
        if (dom.historyModal && !dom.historyModal.hidden) {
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

      // 初始固定女档：不记忆上次性别，每次进入默认女模
      state.mannequinGender = "female";
      root.MannequinEngine.setGender(state.mannequinGender);
      syncGenderSwitchUI();
      syncFeedCategoryTab(state.mannequinGender);
    }

    if (root.DataService) {
      state.userId = root.DataService.getOrCreateUserId();
    }

    bindEvents();
    if (typeof global.addEventListener === "function") {
      global.addEventListener("beforeunload", stopWardrobePoll);
    }
    setupDebugGate();
    syncBottomGuessBar();
    renderCornerMeta();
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
    closeGiftModal: closeGiftModal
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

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
  var RECOMMEND_MIN = 5;
  var RACK_DISPLAY_MAX = 5;
  var ENTRY_MALL_SEEN_KEY = "ootd_entry_mall_seen";
  var entryMallSeenMemory = false;
  var OUTFIT_SESSION_KEY = "ootd_session_outfit_v1";

  var LOCAL_EGG_DEFS = [
    {
      itemId: "EGG_F_COS_TOP",
      nameZh: "雾蓝珍珠蕾丝胸衣",
      gender: "female",
      slot: "top",
      equipTopId: "C091",
      equipBottomId: "C101",
      thumbUrl: "assets/tryon/thumbs/C091.webp",
      eggTag: "雾蓝瓷偶 · 珍珠茶会"
    },
    {
      itemId: "EGG_F_COS_BOTTOM",
      nameZh: "雾蓝蕾丝六层蓬蓬裙",
      gender: "female",
      slot: "bottom",
      equipTopId: "C091",
      equipBottomId: "C101",
      thumbUrl: "assets/tryon/thumbs/C101.webp",
      eggTag: "雾蓝瓷偶 · 珍珠茶会"
    },
    {
      itemId: "EGG_F_HERON_TOP",
      nameZh: "月白交领冰蓝披帛上衣",
      gender: "female",
      slot: "top",
      equipTopId: "C111",
      equipBottomId: "C121",
      thumbUrl: "assets/tryon/thumbs/C111.webp",
      eggTag: "霜雪白鹭 · 绯樱雅舞"
    },
    {
      itemId: "EGG_F_HERON_BOTTOM",
      nameZh: "藏青樱粉流苏百褶长裙",
      gender: "female",
      slot: "bottom",
      equipTopId: "C111",
      equipBottomId: "C121",
      thumbUrl: "assets/tryon/thumbs/C121.webp",
      eggTag: "霜雪白鹭 · 绯樱雅舞"
    },
    {
      itemId: "EGG_F_LETTER_TOP",
      nameZh: "冰蓝金边樱粉结马甲衬衫",
      gender: "female",
      slot: "top",
      equipTopId: "C112",
      equipBottomId: "C122",
      thumbUrl: "assets/tryon/thumbs/C112.webp",
      eggTag: "花时来信 · 晴樱漫旅"
    },
    {
      itemId: "EGG_F_LETTER_BOTTOM",
      nameZh: "冰蓝云纹金边荷叶半裙",
      gender: "female",
      slot: "bottom",
      equipTopId: "C112",
      equipBottomId: "C122",
      thumbUrl: "assets/tryon/thumbs/C122.webp",
      eggTag: "花时来信 · 晴樱漫旅"
    },
    {
      itemId: "EGG_M_STAGE_TOP",
      nameZh: "黑色圆领卫衣",
      gender: "male",
      slot: "top",
      equipTopId: "T007",
      equipBottomId: "K008",
      thumbUrl: "assets/tryon-male/thumbs/T007.webp",
      eggTag: "隐藏限定 · 偶像练习生"
    },
    {
      itemId: "EGG_M_STAGE_BOTTOM",
      nameZh: "烟灰白背带西裤",
      gender: "male",
      slot: "bottom",
      equipTopId: "T007",
      equipBottomId: "K008",
      thumbUrl: "assets/tryon-male/thumbs/K008.webp",
      eggTag: "隐藏限定 · 偶像练习生"
    },
    {
      itemId: "EGG_M_SUIT_TOP",
      nameZh: "黑色单排扣西装外套",
      gender: "male",
      slot: "top",
      equipTopId: "T005",
      equipBottomId: "K005",
      thumbUrl: "assets/tryon-male/thumbs/T005.webp",
      eggTag: "午夜流金 · 摩登绅士"
    },
    {
      itemId: "EGG_M_SUIT_BOTTOM",
      nameZh: "炭黑高腰阔腿西裤",
      gender: "male",
      slot: "bottom",
      equipTopId: "T005",
      equipBottomId: "K005",
      thumbUrl: "assets/tryon-male/thumbs/K005.webp",
      eggTag: "午夜流金 · 摩登绅士"
    },
    {
      itemId: "EGG_M_CAMPUS_TOP",
      nameZh: "蓝白拼色立领运动夹克",
      gender: "male",
      slot: "top",
      equipTopId: "T002",
      equipBottomId: "K007",
      thumbUrl: "assets/tryon-male/thumbs/T002.webp",
      eggTag: "盛夏晴空 · 青春返场"
    },
    {
      itemId: "EGG_M_CAMPUS_BOTTOM",
      nameZh: "宝蓝色运动卫裤",
      gender: "male",
      slot: "bottom",
      equipTopId: "T002",
      equipBottomId: "K007",
      thumbUrl: "assets/tryon-male/thumbs/K007.webp",
      eggTag: "盛夏晴空 · 青春返场"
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
    hiddenFxTimer: null,
    hiddenFxRafId: null,
    unsubscribeHiddenUnlock: null,
    stylistSeq: 0,
    stylistAnalysis: null,
    stylistKey: "",
    stylistTopId: "",
    stylistBottomId: "",
    stylistLoadingKey: "",
    stylistCardOpen: false,
    cartItems: [],
    cartLoading: false,
    cartOffline: false,
    cartSeq: 0,
    cartMaxItems: null,
    cartCountAll: null,
    cartUserCountBySlot: null,
    allowLowCartCardFromEntry: false,
    enterRecommendToastShown: false,
    checkoutOpen: false,
    checkoutContext: null,
    checkoutSubmitting: false,
    posterOpen: false,
    posterDrawSeq: 0,
    posterData: null,
    soundMuted: false,
    giftPhase: "idle",
    giftSelectedIdx: -1,
    giftPendingRoutineIdx: -1,
    giftRoutineBag: [],
    lastShellRoutineIdx: -1,
    giftShellRafId: null,
    giftOpenTimer: null,
    giftConfettiRafId: null,
    giftAnimSeq: 0,
    giftDealLockExpiresAt: 0,
    giftDealTimerId: null,
    giftDealOutfitKey: "",
    pendingSessionRestore: null,
    pendingRecommendEquip: null,
    suppressHiddenUnlockFx: false,
    suppressRestoreWardrobeFx: false,
    titleCollection: null,
    titleWallOpen: false,
    titleAwardTimer: null,
    titleAwardVisible: false,
    titleMilestoneInFlight: false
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
  var lastFocusedBeforeCheckoutDrawer = null;
  var lastFocusedBeforePosterModal = null;
  var lastFocusedBeforeLowCart = null;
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
    dom.giftConfettiCanvas = qs("gift-confetti-canvas");
    dom.btnCloseGiftModal = qs("btn-close-gift-modal");
    dom.giftPriceSummary = qs("gift-price-summary");
    dom.giftGradeBadge = qs("gift-grade-badge");
    dom.giftBoxStage = qs("gift-box-stage");
    dom.giftShellArena = qs("gift-shell-arena");
    dom.giftBurstGlow = qs("gift-burst-glow");
    dom.giftMysteryOrb = qs("gift-mystery-orb");
    dom.giftShellBoxes = typeof document !== "undefined" && typeof document.querySelectorAll === "function"
      ? Array.prototype.slice.call(document.querySelectorAll(".gift-shell-box"))
      : [];
    dom.giftBoxEmblemBtn = qs("gift-box-emblem-btn");
    dom.giftBoxSubtitle = qs("gift-box-subtitle");
    dom.giftShuffleCtaWrap = qs("gift-shuffle-cta-wrap");
    dom.btnStartShellShuffle = qs("btn-start-shell-shuffle");
    dom.giftBoxBtn = qs("gift-box-btn");
    dom.giftZeroChancesCta = qs("gift-zero-chances-cta");
    dom.btnGiftZeroPay = qs("btn-gift-zero-pay");
    dom.btnGiftZeroInvite = qs("btn-gift-zero-invite");
    dom.btnGiftZeroPlaza = qs("btn-gift-zero-plaza");
    dom.giftZeroFeedback = qs("gift-zero-feedback");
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
    dom.btnTitleWall = qs("btn-title-wall");
    dom.titleWallModal = qs("title-wall-modal");
    dom.btnCloseTitleWall = qs("btn-close-title-wall");
    dom.titleWallMilestone = qs("title-wall-milestone");
    dom.titleWallGrid = qs("title-wall-grid");
    dom.giftTitleShowcase = qs("gift-title-showcase");
    dom.giftTitleRarity = qs("gift-title-rarity");
    dom.giftTitleNew = qs("gift-title-new");
    dom.giftTitleStreak = qs("gift-title-streak");
    dom.btnGiftEquipTitle = qs("btn-gift-equip-title");
    dom.guessRulerBand = qs("guess-ruler-band");
    dom.guessRulerTarget = qs("guess-ruler-target");
    dom.guessRulerGuess = qs("guess-ruler-guess");
    dom.guessRulerStats = qs("guess-ruler-stats");
    dom.guessRulerMax = qs("guess-ruler-max");
    dom.titleAwardOverlay = qs("title-award-overlay");
    dom.titleAwardRarity = qs("title-award-rarity");
    dom.titleAwardEmoji = qs("title-award-emoji");
    dom.titleAwardName = qs("title-award-name");
    dom.titleAwardSub = qs("title-award-sub");
    dom.titleAwardMeta = qs("title-award-meta");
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

    dom.lowCartOverlay = qs("low-cart-overlay");
    dom.lowCartCard = qs("low-cart-card");
    dom.lowCartText = qs("low-cart-text");
    dom.btnLowCartConfirm = qs("btn-low-cart-confirm");

    dom.hiddenUnlockFx = qs("hidden-unlock-fx");
    dom.hiddenUnlockCanvas = qs("hidden-unlock-canvas");
    dom.hiddenUnlockBanner = qs("hidden-unlock-banner");
    dom.hiddenFxArtSvg = qs("hidden-fx-art-svg");
    dom.hiddenFxTitleTransform = qs("hidden-fx-title-transform");
    dom.hiddenFxTitleMaskText = qs("hidden-fx-title-mask-text");
    dom.hiddenFxSrText = qs("hidden-fx-sr-text");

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
      var shouldSuppressForRestore = g === state.mannequinGender && Boolean(state.suppressRestoreWardrobeFx);
      if (root.MannequinEngine && typeof root.MannequinEngine.setTryonWardrobe === "function") {
        root.MannequinEngine.setTryonWardrobe(g, wardrobeData, {
          silentHiddenUnlock: shouldSuppressForRestore
        });
      }
      renderHiddenCollectionBadge();
      if (g !== state.mannequinGender) {
        return wardrobeData;
      }
      renderRacks();
      tryApplyPendingRecommendOutfit(true);
      tryRestoreSessionOutfit(true);
      if (shouldSuppressForRestore) {
        state.suppressRestoreWardrobeFx = false;
      }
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
    state.pendingSessionRestore = null;
    state.pendingRecommendEquip = null;
    state.suppressRestoreWardrobeFx = false;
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
    if (prevBtn) {
      prevBtn.classList.toggle("is-hidden-hint", !canScrollUp);
      prevBtn.setAttribute("aria-hidden", canScrollUp ? "false" : "true");
      prevBtn.tabIndex = canScrollUp ? 0 : -1;
    }
    if (nextBtn) {
      // 每侧恒 5 件（>3 可见），▼ 恒可用；滑到第 5 件由列表自身行程封顶
      nextBtn.classList.remove("is-hidden-hint");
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
        if (slotItems[i].custom || /^U\d+$/.test(String(slotItems[i].itemId))) {
          pinMap[slotItems[i].itemId] = Number.MAX_SAFE_INTEGER;
        }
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

  function parseUrlGenderParam() {
    var raw = "";
    var search = getLocationSearch();
    if (!search) return "";
    try {
      if (typeof global.URLSearchParams === "function") {
        var params = new global.URLSearchParams(search);
        raw = params.get("gender") || "";
      } else {
        var matched = /[?&]gender=([^&]*)/.exec(search);
        raw = matched ? decodeURIComponent(matched[1].replace(/\+/g, " ")) : "";
      }
    } catch (_err) {
      raw = "";
    }
    var g = String(raw).trim().toLowerCase();
    return (g === "male" || g === "female") ? g : "";
  }

  function inferGenderForRecommendIds(ids) {
    var explicit = parseUrlGenderParam();
    if (explicit) return explicit;
    var list = Array.isArray(ids) ? ids : [];
    var maleBuiltins = { C013: true, C014: true, C018: true, M002: true, C012: true, C016: true };
    for (var i = 0; i < list.length; i += 1) {
      var id = String(list[i] || "").trim().toUpperCase();
      if (maleBuiltins[id] || /^[TK]\d+$/.test(id)) {
        return "male";
      }
    }
    return "female";
  }

  function tryApplyPendingRecommendOutfit(wardrobeLoaded) {
    var pending = state.pendingRecommendEquip;
    if (!pending || !Array.isArray(pending.ids) || pending.ids.length === 0) {
      return false;
    }
    if (!state.h5Config || !root.MannequinEngine || typeof root.MannequinEngine.equipSet !== "function") {
      return false;
    }
    if ((pending.gender === "male" ? "male" : "female") !== state.mannequinGender) {
      return false;
    }
    var catalog = getActiveGenderCatalog();
    var itemsById = (catalog && catalog.itemsById) ? catalog.itemsById : {};
    var slots = {};
    var missing = false;
    for (var i = 0; i < pending.ids.length; i += 1) {
      var id = pending.ids[i];
      var item = itemsById[id];
      if (!item) {
        missing = true;
        continue;
      }
      if (item.slot === "top" && !slots.top) slots.top = item;
      else if (item.slot === "bottom" && !slots.bottom) slots.bottom = item;
      else if (item.slot === "dress" && !slots.dress) slots.dress = item;
      else if (item.slot === "outerwear" && !slots.outerwear) slots.outerwear = item;
    }
    if (missing && !wardrobeLoaded) {
      return false;
    }
    if (Object.keys(slots).length === 0) {
      if (wardrobeLoaded) {
        state.pendingRecommendEquip = null;
      }
      return false;
    }
    state.pendingRecommendEquip = null;
    state.pendingSessionRestore = null;
    state.suppressRestoreWardrobeFx = false;
    root.MannequinEngine.equipSet({ slots: slots }, itemsById);
    onOutfitMutated();
    return true;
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
    var used = {};
    var urlIds = parseRecommendInputIds();
    if (urlIds.length > 0) {
      var validUrlCount = 0;
      for (var u = 0; u < urlIds.length; u += 1) {
        var uid = urlIds[u];
        var item = byId[uid];
        if (!item || used[uid]) continue;
        used[uid] = true;
        plan[item.slot].push(item);
        validUrlCount += 1;
      }
      if (validUrlCount > 0) return plan;
    }
    // 随机补满统一在显示构建处收口（sortPinnedRackItems），此处仅供 ?recommend= 指定款置前补席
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
      if (Object.prototype.hasOwnProperty.call(recommendById, item.itemId)) {
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(pinMap, item.itemId)) {
        pinned.push({ item: item, addedAt: pinMap[item.itemId], index: i });
      } else {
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
    // 每侧恒 RACK_DISPLAY_MAX 件：URL ?recommend= 指定同款优先置顶 → 购物车置顶（addedAt 倒序） → 随机补位
    var ordered = [];
    for (var q = 0; q < recommendIds.length && ordered.length < RACK_DISPLAY_MAX; q += 1) {
      ordered.push(recommendById[recommendIds[q]]);
    }
    for (var p = 0; p < pinned.length && ordered.length < RACK_DISPLAY_MAX; p += 1) {
      ordered.push(pinned[p].item);
    }
    for (var s = 0; s < shuffledRest.length && ordered.length < RACK_DISPLAY_MAX; s += 1) {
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
    saveSessionOutfitSnapshot();
    maybeClaimReferral();
    refreshStylistAnalysisForCurrentOutfit();
  }

  function equipGarment(item) {
    if (!item || !root.MannequinEngine) return;
    state.pendingSessionRestore = null;
    state.pendingRecommendEquip = null;
    state.suppressRestoreWardrobeFx = false;
    var res = root.MannequinEngine.equipItem(item);
    if (res && res.changed) {
      onOutfitMutated();
    }
  }

  function toggleOrEquipGarment(item) {
    if (!item || !root.MannequinEngine) return;
    state.pendingSessionRestore = null;
    state.pendingRecommendEquip = null;
    state.suppressRestoreWardrobeFx = false;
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
    state.pendingSessionRestore = null;
    state.pendingRecommendEquip = null;
    state.suppressRestoreWardrobeFx = false;
    var res = root.MannequinEngine.unequipSlot(slotName);
    if (res && res.changed) {
      onOutfitMutated();
    }
  }

  function equipQuickOutfit() {
    if (!root.MannequinEngine || typeof root.MannequinEngine.equipSet !== "function") {
      return null;
    }
    state.pendingSessionRestore = null;
    state.pendingRecommendEquip = null;
    state.suppressRestoreWardrobeFx = false;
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
        if (value === null || value === undefined || value === "") {
          global.sessionStorage.removeItem(key);
        } else {
          global.sessionStorage.setItem(key, String(value));
        }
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
    return false;
  }

  function saveSessionOutfitSnapshot() {
    if (!root.MannequinEngine || typeof root.MannequinEngine.getEquippedState !== "function") {
      return;
    }
    var eq = root.MannequinEngine.getEquippedState() || {};
    var topId = eq.top && eq.top.itemId ? String(eq.top.itemId) : "";
    var bottomId = eq.bottom && eq.bottom.itemId ? String(eq.bottom.itemId) : "";
    var dressId = eq.dress && eq.dress.itemId ? String(eq.dress.itemId) : "";
    var outerwearId = eq.outerwear && eq.outerwear.itemId ? String(eq.outerwear.itemId) : "";
    if (!topId && !bottomId && !dressId && !outerwearId) {
      safeSessionSet(OUTFIT_SESSION_KEY, null);
      return;
    }
    try {
      safeSessionSet(OUTFIT_SESSION_KEY, JSON.stringify({
        gender: state.mannequinGender === "male" ? "male" : "female",
        topId: topId,
        bottomId: bottomId,
        dressId: dressId,
        outerwearId: outerwearId
      }));
    } catch (_err) {
      // Ignore JSON serialization failures
    }
  }

  function readSessionOutfitSnapshot() {
    var raw = safeSessionGet(OUTFIT_SESSION_KEY);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      var gender = parsed.gender === "male" ? "male" : "female";
      var snap = {
        gender: gender,
        topId: parsed.topId ? String(parsed.topId).trim() : "",
        bottomId: parsed.bottomId ? String(parsed.bottomId).trim() : "",
        dressId: parsed.dressId ? String(parsed.dressId).trim() : "",
        outerwearId: parsed.outerwearId ? String(parsed.outerwearId).trim() : ""
      };
      if (!snap.topId && !snap.bottomId && !snap.dressId && !snap.outerwearId) {
        return null;
      }
      return snap;
    } catch (_err) {
      return null;
    }
  }

  function tryRestoreSessionOutfit(wardrobeLoaded) {
    var snap = state.pendingSessionRestore;
    if (!snap || !state.h5Config || !root.MannequinEngine || typeof root.MannequinEngine.equipSet !== "function") {
      return false;
    }
    if ((snap.gender === "male" ? "male" : "female") !== state.mannequinGender) {
      return false;
    }
    var catalog = getActiveGenderCatalog();
    var itemsById = (catalog && catalog.itemsById) ? catalog.itemsById : {};
    var missing =
      (snap.topId && !itemsById[snap.topId]) ||
      (snap.bottomId && !itemsById[snap.bottomId]) ||
      (snap.dressId && !itemsById[snap.dressId]) ||
      (snap.outerwearId && !itemsById[snap.outerwearId]);
    if (missing && !wardrobeLoaded) {
      return false;
    }
    state.pendingSessionRestore = null;
    var slots = {};
    if (snap.topId && itemsById[snap.topId]) slots.top = snap.topId;
    if (snap.bottomId && itemsById[snap.bottomId]) slots.bottom = snap.bottomId;
    if (snap.dressId && itemsById[snap.dressId]) slots.dress = snap.dressId;
    if (snap.outerwearId && itemsById[snap.outerwearId]) {
      slots.outerwear = snap.outerwearId;
    }
    if (Object.keys(slots).length === 0) {
      return false;
    }
    root.MannequinEngine.equipSet({ slots: slots }, itemsById, { silentHiddenUnlock: true });
    syncAllRackSelections();
    syncBottomGuessBar();
    refreshStylistAnalysisForCurrentOutfit();
    renderHiddenCollectionBadge();
    return true;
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
      "已复制邀请链接，正在同步分享奖励...",
      "当前浏览器限制自动剪贴板，请复制下方邀请链接分享给好友：",
      "可手动复制的邀请链接"
    );
    var ds = root.DataService;
    if (!ds || typeof ds.claimShareBonus !== "function" || !state.userId) {
      return;
    }
    var uid = state.userId;
    Promise.resolve(ds.claimShareBonus(uid)).then(function (res) {
      if (state.userId !== uid) return;
      if (res && res.ok && res.granted) {
        var nextRemaining = (res.remainingChances !== undefined && res.remainingChances !== null && Number.isFinite(Number(res.remainingChances)))
          ? Math.max(0, Math.floor(Number(res.remainingChances)))
          : Math.max(0, Number(state.remainingChances || 0) + 1);
        state.remainingChances = nextRemaining;
        renderCornerMeta();
        renderStatusBanners();
        var bonusMsg = "🎉 首次分享成功，立即获得 +1 次拆盒机会！（剩 " + state.remainingChances + " 次）";
        if (feedbackEl) {
          feedbackEl.textContent = bonusMsg;
          feedbackEl.hidden = false;
        }
        showToast(bonusMsg, "ok", 3800);
        if (dom.giftBoxModal && !dom.giftBoxModal.hidden) {
          if (!state.lastDrawResult && state.giftPhase === "idle") {
            prepareGiftShellShowcase();
          } else {
            renderGiftModal();
          }
        }
        return;
      }
      if (res && res.ok && !res.granted && res.reason === "already_claimed") {
        if (feedbackEl) {
          feedbackEl.textContent = "已复制邀请链接（首次分享 +1 次已领，好友打开并试穿可再得 +1 次）";
          feedbackEl.hidden = false;
        }
      }
    }).catch(function () {
      // Keep copied link usable even when bonus endpoint is unavailable
    });
  }

  /* ==========================================================================
     Finals Extensions: Hidden Set Collection & Unlock Banner
     ========================================================================== */

  function getHiddenSetsForGender(gender) {
    var cfg = state.h5Config || {};
    var map = cfg.hiddenSetsByGender || {};
    var key = gender === "male" ? "male" : "female";
    var list = map[key];
    if (Array.isArray(list) && list.length > 0) {
      return list;
    }
    if (root.MannequinEngine && typeof root.MannequinEngine.getHiddenSetsForGender === "function") {
      var fallbackList = root.MannequinEngine.getHiddenSetsForGender(key);
      if (Array.isArray(fallbackList) && fallbackList.length > 0) {
        return fallbackList;
      }
    }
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

  /* ==========================================================================
     Guess Title Collection: Persistence, Capsule, Wall, Ruler & Award Splash
     —— 猜价称号只影响称号/里程碑加赠，绝不改写礼盒真实中奖概率
     ========================================================================== */

  var TITLE_STORAGE_PREFIX = "o4_title_collection_v1_";
  var TITLE_MILESTONE_REQUIRED = 3;
  var TITLE_AWARD_DURATION_MS = 3000;
  var TITLE_RARITY_RANK = { R: 1, SR: 2, SSR: 3 };

  function getTitleCatalog() {
    var adapter = root.H5ConfigAdapter;
    if (adapter && Array.isArray(adapter.GUESS_TITLE_CATALOG)) {
      return adapter.GUESS_TITLE_CATALOG;
    }
    return [];
  }

  function getTitleMeta(idOrTitle) {
    var adapter = root.H5ConfigAdapter;
    if (adapter && typeof adapter.getGuessTitleMeta === "function") {
      return adapter.getGuessTitleMeta(idOrTitle);
    }
    return null;
  }

  function getTitleShortLabel(idOrTitle) {
    var adapter = root.H5ConfigAdapter;
    if (adapter && typeof adapter.getGuessTitleShortLabel === "function") {
      return adapter.getGuessTitleShortLabel(idOrTitle);
    }
    return String(idOrTitle || "");
  }

  function titleRarityClass(rarity) {
    var key = String(rarity || "R").trim().toUpperCase();
    if (key === "SSR") return "rarity-ssr";
    if (key === "SR") return "rarity-sr";
    return "rarity-r";
  }

  function titleRarityRank(rarity) {
    return TITLE_RARITY_RANK[String(rarity || "").trim().toUpperCase()] || 0;
  }

  function getTitleStorageKey() {
    var uid = state.userId ? String(state.userId).trim() : "";
    return TITLE_STORAGE_PREFIX + (uid || "guest");
  }

  function normalizeTitleCollection(raw) {
    var catalog = getTitleCatalog();
    var validIds = {};
    for (var i = 0; i < catalog.length; i += 1) {
      if (catalog[i] && catalog[i].id) validIds[catalog[i].id] = true;
    }
    var out = { unlocked: [], equippedId: "", goodStreak: 0, milestoneClaimed: false };
    if (raw && typeof raw === "object") {
      var unlocked = Array.isArray(raw.unlocked) ? raw.unlocked : [];
      for (var j = 0; j < unlocked.length; j += 1) {
        var id = String(unlocked[j] || "").trim();
        if (id && validIds[id] && out.unlocked.indexOf(id) === -1) {
          out.unlocked.push(id);
        }
      }
      var eq = String(raw.equippedId || "").trim();
      if (eq && out.unlocked.indexOf(eq) !== -1) {
        out.equippedId = eq;
      }
      var streak = Math.floor(Number(raw.goodStreak));
      out.goodStreak = (Number.isFinite(streak) && streak > 0) ? streak : 0;
      out.milestoneClaimed = Boolean(raw.milestoneClaimed);
    }
    if (!out.equippedId && out.unlocked.length > 0) {
      var best = out.unlocked[0];
      for (var k = 1; k < out.unlocked.length; k += 1) {
        var curMeta = getTitleMeta(out.unlocked[k]);
        var bestMeta = getTitleMeta(best);
        if (titleRarityRank(curMeta && curMeta.rarity) > titleRarityRank(bestMeta && bestMeta.rarity)) {
          best = out.unlocked[k];
        }
      }
      out.equippedId = best;
    }
    return out;
  }

  function readTitleCollection() {
    var text = safeStorageGet(getTitleStorageKey());
    if (!text) return normalizeTitleCollection(null);
    try {
      return normalizeTitleCollection(JSON.parse(text));
    } catch (_err) {
      return normalizeTitleCollection(null);
    }
  }

  function writeTitleCollection() {
    if (!state.titleCollection) return;
    try {
      safeStorageSet(getTitleStorageKey(), JSON.stringify(state.titleCollection));
    } catch (_err) {
      // Ignore serialization / quota failures
    }
  }

  function ensureTitleCollection() {
    if (!state.titleCollection) {
      state.titleCollection = readTitleCollection();
    }
    return state.titleCollection;
  }

  function reloadTitleCollectionForUser() {
    state.titleCollection = readTitleCollection();
    return state.titleCollection;
  }

  function getEquippedTitleMeta() {
    var coll = ensureTitleCollection();
    return coll.equippedId ? getTitleMeta(coll.equippedId) : null;
  }

  function equipGuessTitle(titleId) {
    var coll = ensureTitleCollection();
    var meta = getTitleMeta(titleId);
    if (!meta || coll.unlocked.indexOf(meta.id) === -1) return false;
    coll.equippedId = meta.id;
    writeTitleCollection();
    return true;
  }

  /* 记录一次猜价结果：解锁、连击、默认佩戴（稀有度更高时自动换戴） */
  function recordGuessTitleOutcome(ev) {
    var coll = ensureTitleCollection();
    var meta = ev ? getTitleMeta(ev.titleId || ev.title) : null;
    var prevStreak = Math.max(0, Number(coll.goodStreak || 0));
    if (!meta) {
      return { isNew: false, meta: null, prevStreak: prevStreak, streak: prevStreak };
    }
    var isNew = coll.unlocked.indexOf(meta.id) === -1;
    if (isNew) {
      coll.unlocked.push(meta.id);
    }
    var grade = String((ev && ev.grade) || "").toUpperCase();
    var nextStreak = (grade === "S" || grade === "A") ? prevStreak + 1 : 0;
    coll.goodStreak = nextStreak;

    if (isNew) {
      var curMeta = coll.equippedId ? getTitleMeta(coll.equippedId) : null;
      if (!curMeta || titleRarityRank(meta.rarity) > titleRarityRank(curMeta.rarity)) {
        coll.equippedId = meta.id;
      }
    }
    writeTitleCollection();
    return { isNew: isNew, meta: meta, prevStreak: prevStreak, streak: nextStreak };
  }

  function renderTitleCapsule() {
    var btn = dom.btnTitleWall;
    if (!btn) return;
    var catalog = getTitleCatalog();
    var total = catalog.length;
    var coll = ensureTitleCollection();
    var count = Math.min(coll.unlocked.length, total);
    var meta = coll.equippedId ? getTitleMeta(coll.equippedId) : null;
    if (meta) {
      btn.textContent = getTitleShortLabel(meta.id) + " " + count + "/" + total;
      btn.className = "title-collection-btn " + titleRarityClass(meta.rarity);
      btn.setAttribute("title", meta.rarityLabel + " · " + meta.title + "（点击查看称号墙）");
    } else {
      btn.textContent = "🏅 称号 " + count + "/" + total;
      btn.className = "title-collection-btn";
      btn.setAttribute("title", "查看我的猜价称号墙");
    }
    btn.setAttribute(
      "aria-label",
      "我的猜价称号墙，已解锁 " + count + " / " + total + (meta ? "，当前佩戴 " + meta.title : "")
    );
  }

  function renderTitleWall() {
    if (!dom.titleWallGrid) return;
    clearChildren(dom.titleWallGrid);
    var catalog = getTitleCatalog();
    var coll = ensureTitleCollection();
    var unlockedMap = {};
    for (var i = 0; i < coll.unlocked.length; i += 1) {
      unlockedMap[coll.unlocked[i]] = true;
    }
    var count = Math.min(coll.unlocked.length, catalog.length);

    if (dom.titleWallMilestone) {
      var text;
      if (coll.milestoneClaimed) {
        text = "已解锁 " + count + "/" + catalog.length + " · 集齐 3 枚加赠已到账（拆盒机会 +1）";
        dom.titleWallMilestone.classList.add("is-done");
      } else if (count >= TITLE_MILESTONE_REQUIRED) {
        text = "已解锁 " + count + "/" + catalog.length + " · 已达标，拆盒机会 +1 领取中…";
        dom.titleWallMilestone.classList.remove("is-done");
      } else {
        text = "已解锁 " + count + "/" + catalog.length + " · 再解锁 " + (TITLE_MILESTONE_REQUIRED - count) + " 枚即送 +1 次拆盒机会";
        dom.titleWallMilestone.classList.remove("is-done");
      }
      dom.titleWallMilestone.textContent = text;
    }

    for (var j = 0; j < catalog.length; j += 1) {
      var meta = catalog[j];
      if (!meta || !meta.id) continue;
      var unlocked = Boolean(unlockedMap[meta.id]);
      var equipped = unlocked && coll.equippedId === meta.id;
      var card = el(
        "button",
        "title-wall-card " + titleRarityClass(meta.rarity) +
          (unlocked ? " is-unlocked" : " is-locked") +
          (equipped ? " is-equipped" : "")
      );
      card.type = "button";
      card.setAttribute("data-title-id", meta.id);
      if (unlocked) {
        card.setAttribute("aria-pressed", equipped ? "true" : "false");
        card.setAttribute("aria-label", meta.rarityLabel + " · " + meta.title + (equipped ? "，佩戴中" : "，点击佩戴"));
      } else {
        card.disabled = true;
        card.setAttribute("aria-label", "未解锁 · " + meta.rarityLabel + " · " + meta.title + "，解锁线索：" + meta.hint);
      }
      var head = el("div", "tw-card-head");
      head.appendChild(el("span", "tw-card-rarity", meta.rarityLabel));
      head.appendChild(el("span", "tw-card-status", equipped ? "佩戴中" : (unlocked ? "已解锁" : "未解锁")));
      card.appendChild(head);
      card.appendChild(el("div", "tw-card-title", (unlocked ? meta.emoji + " " : "🔒 ") + meta.title));
      card.appendChild(el("div", "tw-card-hint", unlocked ? ("达成条件：" + meta.hint) : ("解锁线索：" + meta.hint)));
      dom.titleWallGrid.appendChild(card);
    }
  }

  function openTitleWallModal() {
    if (!dom.titleWallModal || state.titleWallOpen) return;
    state.titleWallOpen = true;
    renderTitleWall();
    dom.titleWallModal.hidden = false;
    if (dom.btnCloseTitleWall && typeof dom.btnCloseTitleWall.focus === "function") {
      dom.btnCloseTitleWall.focus();
    }
  }

  function closeTitleWallModal() {
    if (!dom.titleWallModal || !state.titleWallOpen) return;
    state.titleWallOpen = false;
    dom.titleWallModal.hidden = true;
    if (dom.btnTitleWall && typeof dom.btnTitleWall.focus === "function") {
      dom.btnTitleWall.focus();
    }
  }

  function handleTitleWallClick(e) {
    var grid = dom.titleWallGrid;
    if (!grid) return;
    var target = e && e.target ? e.target : null;
    while (target && target !== grid && !(target.getAttribute && target.getAttribute("data-title-id"))) {
      target = target.parentNode;
    }
    if (!target || target === grid) return;
    var titleId = target.getAttribute("data-title-id");
    if (!titleId) return;
    if (!equipGuessTitle(titleId)) return;
    var meta = getTitleMeta(titleId);
    renderTitleWall();
    renderTitleCapsule();
    syncGiftEquipButton();
    showToast("已佩戴「" + (meta ? meta.emoji + " " + meta.title : titleId) + "」", "success", 2200, "top");
  }

  function syncGiftEquipButton(meta) {
    var btn = dom.btnGiftEquipTitle;
    if (!btn) return;
    var coll = ensureTitleCollection();
    var target = meta || getEquippedTitleMeta();
    if (!target || coll.unlocked.indexOf(target.id) === -1) {
      btn.hidden = true;
      btn.removeAttribute("data-title-id");
      return;
    }
    var equipped = coll.equippedId === target.id;
    btn.hidden = false;
    btn.classList.toggle("is-equipped", equipped);
    btn.textContent = equipped ? "佩戴中" : "佩戴此称号";
    btn.setAttribute("data-title-id", target.id);
    btn.setAttribute("aria-pressed", equipped ? "true" : "false");
  }

  function handleGiftEquipTitleClick() {
    var btn = dom.btnGiftEquipTitle;
    if (!btn) return;
    var titleId = btn.getAttribute("data-title-id");
    if (!titleId) return;
    var coll = ensureTitleCollection();
    if (coll.equippedId === titleId) return;
    if (!equipGuessTitle(titleId)) return;
    var meta = getTitleMeta(titleId);
    syncGiftEquipButton(meta);
    renderTitleCapsule();
    if (state.titleWallOpen) renderTitleWall();
    showToast("已佩戴「" + (meta ? meta.emoji + " " + meta.title : titleId) + "」", "success", 2200, "top");
  }

  /* 揭晓音效：Web Audio 合成，音量温和（master 0.16，低于礼盒音效 0.24），无外部素材 */
  function playTitleRevealSound(rarity, isNewUnlock) {
    if (state.soundMuted) {
      return false;
    }
    var ctx = getHiddenAudioContext();
    if (!ctx || typeof ctx.createGain !== "function" || typeof ctx.createOscillator !== "function") {
      return false;
    }
    try {
      var key = String(rarity || "R").trim().toUpperCase();
      var now = (typeof ctx.currentTime === "number" ? ctx.currentTime : 0) + 0.01;
      var master = ctx.createGain();
      master.gain.setValueAtTime(0.16, now);
      var out = master;
      if (typeof ctx.createDynamicsCompressor === "function") {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-18, now);
        comp.knee.setValueAtTime(14, now);
        comp.ratio.setValueAtTime(4, now);
        comp.attack.setValueAtTime(0.005, now);
        comp.release.setValueAtTime(0.16, now);
        master.connect(comp);
        out = comp;
      }
      out.connect(ctx.destination);

      var tone = function (freq, offset, dur, type, peak) {
        var t0 = now + offset;
        var t1 = t0 + dur;
        var osc = ctx.createOscillator();
        var env = ctx.createGain();
        osc.type = type || "sine";
        osc.frequency.setValueAtTime(Math.max(20, freq), t0);
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peak, t0 + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0006, t1);
        osc.connect(env);
        env.connect(master);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      };

      if (key === "SSR") {
        tone(659.25, 0.00, 0.34, "triangle", 0.11);
        tone(783.99, 0.08, 0.34, "triangle", 0.11);
        tone(987.77, 0.16, 0.36, "triangle", 0.12);
        tone(1318.51, 0.24, 0.52, "sine", 0.12);
      } else if (key === "SR") {
        tone(659.25, 0.00, 0.32, "triangle", 0.11);
        tone(880.00, 0.09, 0.42, "sine", 0.11);
      } else {
        tone(587.33, 0.00, 0.36, "sine", 0.10);
      }
      if (isNewUnlock) {
        tone(1567.98, 0.32, 0.30, "sine", 0.07);
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  /* 价格标尺：把「你的猜价」与「真实折后」映射到同一 $0~$max 轨道 */
  function renderGiftPriceRuler(ev) {
    if (!ev) return;
    var guess = Math.max(0, Number(ev.guessPrice) || 0);
    var promo = Math.max(0, Number(ev.promoTotalUsd) || 0);
    var orig = Math.max(0, Number(ev.origTotalUsd) || 0);
    var peak = Math.max(guess, promo, orig);
    var max = peak > 0 ? Math.ceil(peak * 1.15) : 100;
    if (!Number.isFinite(max) || max <= 0) max = 100;
    var toPct = function (v) {
      return Math.max(0, Math.min(100, (v / max) * 100));
    };
    var targetPct = toPct(promo);
    var guessPct = toPct(guess);

    if (dom.guessRulerTarget) {
      dom.guessRulerTarget.style.left = targetPct.toFixed(2) + "%";
    }
    if (dom.guessRulerGuess) {
      dom.guessRulerGuess.style.left = guessPct.toFixed(2) + "%";
      // 两个指针过近时把「你的猜价」标签上移一行，避免文字互相压盖
      dom.guessRulerGuess.classList.toggle("is-close", Math.abs(targetPct - guessPct) < 16);
    }
    if (dom.guessRulerBand) {
      dom.guessRulerBand.style.left = Math.min(targetPct, guessPct).toFixed(2) + "%";
      dom.guessRulerBand.style.width = Math.abs(targetPct - guessPct).toFixed(2) + "%";
    }
    if (dom.guessRulerMax) {
      dom.guessRulerMax.textContent = "$" + max;
    }
    if (dom.guessRulerStats) {
      var errPct = Number(ev.errorPct);
      var beat = Number(ev.beatPct);
      dom.guessRulerStats.textContent =
        "误差 " + (Number.isFinite(errPct) ? errPct.toFixed(1) : "0.0") + "% · 超越 " +
        (Number.isFinite(beat) ? Math.round(beat) : 0) + "% 玩家";
    }
  }

  function renderGiftTitleShowcase(ev, unlockInfo) {
    var box = dom.giftTitleShowcase;
    if (!box) return;
    if (!ev || !ev.title) {
      box.hidden = true;
      box.classList.remove("is-stamped");
      return;
    }
    var meta = getTitleMeta(ev.titleId || ev.title);
    var rarity = String((meta && meta.rarity) || ev.rarity || "R").trim().toUpperCase();
    box.hidden = false;
    box.className = "gift-title-showcase " + titleRarityClass(rarity);

    if (dom.giftTitleRarity) {
      dom.giftTitleRarity.className = "title-rarity-pill " + titleRarityClass(rarity);
      dom.giftTitleRarity.textContent =
        (meta && meta.rarityLabel) || ev.rarityLabel || (rarity + " · 称号");
    }
    if (dom.giftTitleNew) {
      dom.giftTitleNew.hidden = !Boolean(unlockInfo && unlockInfo.isNew);
    }
    if (dom.giftTitleStreak) {
      var streak = unlockInfo ? Number(unlockInfo.streak || 0) : 0;
      if (Number.isFinite(streak) && streak >= 2) {
        dom.giftTitleStreak.hidden = false;
        dom.giftTitleStreak.textContent = "⚡ 连击 ×" + streak;
      } else {
        dom.giftTitleStreak.hidden = true;
      }
    }
    syncGiftEquipButton(meta);
    renderGiftPriceRuler(ev);

    // 盖章回弹 + 全息扫光：重排后重新挂 is-stamped
    box.classList.remove("is-stamped");
    if (typeof box.offsetWidth === "number") {
      void box.offsetWidth;
    }
    box.classList.add("is-stamped");
  }

  function showTitleAwardOverlay(ev, unlockInfo) {
    var ov = dom.titleAwardOverlay;
    if (!ov || !ev) return;
    var meta = getTitleMeta(ev.titleId || ev.title);
    var rarity = String((meta && meta.rarity) || ev.rarity || "R").trim().toUpperCase();
    ov.className = "title-award-overlay " + titleRarityClass(rarity);
    if (dom.titleAwardRarity) {
      dom.titleAwardRarity.textContent = (meta && meta.rarityLabel) || ev.rarityLabel || rarity;
    }
    if (dom.titleAwardEmoji) {
      dom.titleAwardEmoji.textContent = (meta && meta.emoji) || ev.emotionTag || "🏅";
    }
    if (dom.titleAwardName) {
      dom.titleAwardName.textContent = ev.title || (meta && meta.title) || "猜价称号";
    }
    if (dom.titleAwardSub) {
      dom.titleAwardSub.textContent = (unlockInfo && unlockInfo.isNew)
        ? "解锁全新猜价称号！"
        : "触发稀有称号高光！";
    }
    if (dom.titleAwardMeta) {
      var diff = roundUsd(ev.absDiffUsd);
      var beat = Number(ev.beatPct);
      dom.titleAwardMeta.textContent =
        "误差 $" + diff.toFixed(2) + " · 超越 " + (Number.isFinite(beat) ? Math.round(beat) : 0) + "% 玩家";
    }
    ov.hidden = false;
    state.titleAwardVisible = true;
    if (state.titleAwardTimer) {
      global.clearTimeout(state.titleAwardTimer);
      state.titleAwardTimer = null;
    }
    state.titleAwardTimer = global.setTimeout(function () {
      hideTitleAwardOverlay();
    }, TITLE_AWARD_DURATION_MS);
  }

  function hideTitleAwardOverlay() {
    if (state.titleAwardTimer) {
      global.clearTimeout(state.titleAwardTimer);
      state.titleAwardTimer = null;
    }
    if (!state.titleAwardVisible) return;
    state.titleAwardVisible = false;
    if (dom.titleAwardOverlay) {
      dom.titleAwardOverlay.hidden = true;
    }
  }

  /* 集齐 3 枚不同称号 → 额外 +1 次拆盒机会（每用户每场限 1 次，后端台账幂等 + local 兜底） */
  function maybeClaimTitleMilestone() {
    var coll = ensureTitleCollection();
    if (coll.milestoneClaimed || state.titleMilestoneInFlight) return;
    if (coll.unlocked.length < TITLE_MILESTONE_REQUIRED) return;
    if (!root.DataService || typeof root.DataService.claimTitleMilestone !== "function") return;

    state.titleMilestoneInFlight = true;
    var unlockedCount = coll.unlocked.length;
    Promise.resolve(root.DataService.claimTitleMilestone(state.userId, unlockedCount))
      .then(function (res) {
        state.titleMilestoneInFlight = false;
        if (!res || !res.ok) return;
        coll.milestoneClaimed = true;
        writeTitleCollection();
        if (state.titleWallOpen) renderTitleWall();
        if (!res.granted) return;

        var remaining = Number(res.remainingChances);
        if (Number.isFinite(remaining) && remaining >= 0) {
          state.remainingChances = Math.floor(remaining);
        } else {
          state.remainingChances = Math.max(0, Number(state.remainingChances || 0) + 1);
        }
        renderCornerMeta();
        renderGiftModal();
        showToast("🎉 集齐 3 枚猜价称号，拆盒机会 +1！", "success", 3600, "top");
      })
      .catch(function () {
        state.titleMilestoneInFlight = false;
      });
  }

  var HIDDEN_CELEBRATION_THEMES = {
    HS_FEMALE_COS: {
      themeClass: "is-theme-porcelain-blue",
      particleStyle: "porcelain_blue",
      eyebrow: "您发现了隐藏套装！",
      title: "雾蓝瓷偶 · 珍珠茶会",
      durationMs: 3350,
      palette: {
        glowInner: "rgba(218, 238, 255, 0.52)",
        glowMid: "rgba(130, 172, 214, 0.24)",
        ringStroke: "#EAF5FF",
        mistBlues: ["#5D7E9D", "#7898B8", "#9BBAD8", "#BDD5EC"],
        pearls: ["#FFFFFF", "#F8FBFF", "#EAF3FC", "#FFF7E8"],
        sparkles: ["#FFFFFF", "#E3F2FF", "#C3E0FA", "#FFF3CD"],
        bowEdge: "#1C395E"
      }
    },
    HS_FEMALE_HERON: {
      themeClass: "is-theme-heron-sakura",
      particleStyle: "heron_sakura",
      eyebrow: "您发现了隐藏套装！",
      title: "霜雪白鹭 · 绯樱雅舞",
      durationMs: 3350,
      palette: {
        glowInner: "rgba(222, 242, 255, 0.56)",
        glowMid: "rgba(255, 198, 222, 0.24)",
        ringStroke: "#E6F6FF",
        ringShadow: "#FFC8DF",
        snowflakes: ["#FFFFFF", "#E5F5FF", "#C6E8FF", "#9AD3F5"],
        sakura: ["#FFB9D1", "#FFD1E1", "#FFE4EE", "#F59ABB"],
        sakuraEdge: "#D9759A",
        sparkles: ["#FFFFFF", "#DCF2FF", "#FFE5F0", "#B5E0FF"]
      }
    },
    HS_FEMALE_LETTER: {
      themeClass: "is-theme-letter-bloom",
      particleStyle: "letter_bloom",
      eyebrow: "您发现了隐藏套装！",
      title: "花时来信 · 晴樱漫旅",
      durationMs: 3350,
      palette: {
        glowInner: "rgba(255, 244, 214, 0.56)",
        glowMid: "rgba(132, 198, 246, 0.26)",
        ringStroke: "#FFF1C4",
        ringShadow: "#8FD0FF",
        butterflies: ["#F7CA63", "#FFE18D", "#E8AE42", "#FFF1C0"],
        butterflyEdge: "#6A4712",
        sakura: ["#FFB6CF", "#FFD0E0", "#FFE6EE", "#F499BA"],
        sakuraEdge: "#CC6E92",
        bows: ["#89C2EA", "#F4AFC6", "#6DAAD8", "#F7C8D8"],
        bowEdge: "#1E3F7A",
        pearls: ["#FFFFFF", "#FFFDF4", "#EAF6FF"],
        sparkles: ["#FFFFFF", "#FFF0B8", "#C8EAFF", "#FFE3EE"]
      }
    },
    HS_MALE_SUIT: {
      themeClass: "is-theme-midnight-gold",
      particleStyle: "midnight_gold",
      eyebrow: "您发现了隐藏套装！",
      title: "午夜流金 · 摩登绅士",
      durationMs: 3350,
      palette: {
        glowInner: "rgba(255, 234, 172, 0.54)",
        glowMid: "rgba(196, 146, 58, 0.24)",
        ringStroke: "#FFE8B0",
        ringShadow: "#D9A84C",
        golds: ["#FFF3CC", "#F5D27E", "#D9A84C", "#B8842E"],
        facetEdge: "#402C0E",
        sparkles: ["#FFFFFF", "#FFF4D2", "#F8DA8A", "#E5B756"]
      }
    },
    HS_MALE_CAMPUS: {
      themeClass: "is-theme-campus-sky",
      particleStyle: "campus_sky",
      eyebrow: "您发现了隐藏套装！",
      title: "盛夏晴空 · 青春返场",
      durationMs: 3350,
      palette: {
        glowInner: "rgba(218, 240, 255, 0.56)",
        glowMid: "rgba(74, 154, 245, 0.24)",
        ringStroke: "#E8F5FF",
        ringShadow: "#5CAEFF",
        planes: ["#FFFFFF", "#EBF6FF", "#CBE6FF"],
        planeWing: "#2A6CE0",
        planeEdge: "#143D8C",
        ribbons: ["#2A6CE0", "#4A9AF5", "#8AC8FF", "#FFFFFF"],
        pearls: ["#FFFFFF", "#E6F4FF", "#C4E4FF"],
        sparkles: ["#FFFFFF", "#D8F0FF", "#8AC8FF", "#FFF6CC"]
      }
    },
    HS_MALE_STAGE: {
      themeClass: "is-theme-stage-hoop",
      particleStyle: "stage_hoop",
      eyebrow: "您发现了隐藏套装！",
      title: "练习生舞台 · 全能偶像",
      durationMs: 3450,
      palette: {
        glowInner: "rgba(226, 236, 255, 0.56)",
        glowMid: "rgba(255, 138, 43, 0.26)",
        ringStroke: "#F0F5FF",
        ringShadow: "#FF9238",
        balls: ["#FF8C2A", "#F06A14", "#FFA63E"],
        ballSeam: "#2A1206",
        ballHighlight: "#FFE8C2",
        ribbons: ["#FFFFFF", "#CBD5E8", "#FF8C2A", "#FFD27D"],
        pearls: ["#FFFFFF", "#E6EEFA", "#FFD89E"],
        sparkles: ["#FFFFFF", "#DCE6FA", "#FFD88A", "#FF9A3C"]
      }
    }
  };

  function isReducedMotionPreferred() {
    if (!global || typeof global.matchMedia !== "function") return false;
    try {
      return global.matchMedia("(prefers-reduced-motion: reduce)").matches === true;
    } catch (_err) {
      return false;
    }
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  var hiddenAudioCtx = null;
  var hiddenNoiseBuffer = null;
  var hiddenNoiseBufferCtx = null;
  var hiddenPinkNoiseBuffer = null;
  var hiddenPinkNoiseBufferCtx = null;
  var activeHiddenAudioMaster = null;
  var activeHiddenAudioEl = null;
  var hiddenCustomAudioUrlMap = {};
  var hiddenCustomAudioFetched = {};

  function prefetchHiddenAudioUrl(setId) {
    var key = String(setId || "").trim();
    if (!key || hiddenCustomAudioFetched[key]) {
      return;
    }
    if (!root.DataService || root.DataService.mode !== "api" || typeof global.fetch !== "function") {
      return;
    }
    hiddenCustomAudioFetched[key] = true;
    try {
      global.fetch("/api/tryon/hidden-audio-url?setId=" + encodeURIComponent(key), {
        method: "GET",
        cache: "no-store"
      }).then(function (resp) {
        if (!resp || !resp.ok) return null;
        return resp.json();
      }).then(function (data) {
        if (data && data.available === true && typeof data.url === "string" && data.url.trim()) {
          hiddenCustomAudioUrlMap[key] = data.url.trim();
        }
      }).catch(function () {
        // Silent fallback to built-in Web Audio synthesis
      });
    } catch (_err) {
      // Ignore network/fetch errors silently
    }
  }

  function getHiddenAudioContext() {
    var AudioCtx = (global && (global.AudioContext || global.webkitAudioContext)) || null;
    if (!AudioCtx) {
      return null;
    }
    try {
      if (!hiddenAudioCtx || hiddenAudioCtx.state === "closed") {
        hiddenAudioCtx = new AudioCtx();
        hiddenNoiseBuffer = null;
        hiddenNoiseBufferCtx = null;
        hiddenPinkNoiseBuffer = null;
        hiddenPinkNoiseBufferCtx = null;
      }
      if (hiddenAudioCtx && hiddenAudioCtx.state === "suspended" && typeof hiddenAudioCtx.resume === "function") {
        var resumeRes = hiddenAudioCtx.resume();
        if (resumeRes && typeof resumeRes.catch === "function") {
          resumeRes.catch(function () {
            // Ignore autoplay restriction rejections until next gesture
          });
        }
      }
      return hiddenAudioCtx;
    } catch (_err) {
      return null;
    }
  }

  function unlockHiddenAudioContext() {
    if (state.soundMuted) {
      return;
    }
    getHiddenAudioContext();
  }

  function stopHiddenUnlockSound() {
    if (activeHiddenAudioEl) {
      try {
        activeHiddenAudioEl.pause();
        activeHiddenAudioEl.currentTime = 0;
      } catch (_err) {
        // Ignore media reset errors
      }
      activeHiddenAudioEl = null;
    }
    if (!activeHiddenAudioMaster) {
      return;
    }
    var master = activeHiddenAudioMaster;
    activeHiddenAudioMaster = null;
    try {
      var ctx = master.context;
      if (ctx && typeof ctx.currentTime === "number" && master.gain) {
        var now = ctx.currentTime;
        if (typeof master.gain.cancelScheduledValues === "function") {
          master.gain.cancelScheduledValues(now);
        }
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value || 0.0001), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      }
    } catch (_err) {
      // Ignore audio ramp cleanup errors
    }
  }

  function getHiddenNoiseBuffer(ctx) {
    if (!ctx || typeof ctx.createBuffer !== "function") {
      return null;
    }
    if (hiddenNoiseBuffer && hiddenNoiseBufferCtx === ctx) {
      return hiddenNoiseBuffer;
    }
    try {
      var sampleRate = Number(ctx.sampleRate) || 44100;
      var length = Math.max(1, Math.floor(sampleRate * 3.0));
      var buffer = ctx.createBuffer(1, length, sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      hiddenNoiseBuffer = buffer;
      hiddenNoiseBufferCtx = ctx;
      return buffer;
    } catch (_err) {
      return null;
    }
  }

  function getHiddenPinkNoiseBuffer(ctx) {
    if (!ctx || typeof ctx.createBuffer !== "function") {
      return null;
    }
    if (hiddenPinkNoiseBuffer && hiddenPinkNoiseBufferCtx === ctx) {
      return hiddenPinkNoiseBuffer;
    }
    try {
      var sampleRate = Number(ctx.sampleRate) || 44100;
      var length = Math.max(1, Math.floor(sampleRate * 3.0));
      var buffer = ctx.createBuffer(1, length, sampleRate);
      var data = buffer.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      var maxAbs = 0.0001;
      var i;
      for (i = 0; i < length; i += 1) {
        var white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        var sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        data[i] = sample;
        var a = Math.abs(sample);
        if (a > maxAbs) maxAbs = a;
      }
      var norm = 0.95 / maxAbs;
      for (i = 0; i < length; i += 1) {
        data[i] *= norm;
      }
      hiddenPinkNoiseBuffer = buffer;
      hiddenPinkNoiseBufferCtx = ctx;
      return buffer;
    } catch (_err) {
      return null;
    }
  }

  function playHiddenUnlockSound(setId) {
    if (state.soundMuted) {
      return false;
    }
    var customKey = String(setId || "HS_FEMALE_COS");
    var customUrl = hiddenCustomAudioUrlMap[customKey];
    if (customUrl && typeof global.Audio === "function") {
      stopHiddenUnlockSound();
      try {
        var el = new global.Audio(customUrl);
        el.volume = 0.55;
        el.preload = "auto";
        activeHiddenAudioEl = el;
        el.addEventListener("ended", function () {
          if (activeHiddenAudioEl === el) {
            activeHiddenAudioEl = null;
          }
        });
        var playPromise = el.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(function () {
            if (activeHiddenAudioEl === el) {
              activeHiddenAudioEl = null;
            }
            if (!state.soundMuted) {
              playHiddenUnlockSynth(customKey);
            }
          });
        }
        return true;
      } catch (_err) {
        activeHiddenAudioEl = null;
      }
    }
    return playHiddenUnlockSynth(customKey);
  }

  function playHiddenUnlockSynth(setId) {
    if (state.soundMuted) {
      return false;
    }
    var ctx = getHiddenAudioContext();
    if (!ctx || typeof ctx.createGain !== "function" || typeof ctx.createOscillator !== "function") {
      return false;
    }
    stopHiddenUnlockSound();
    try {
      var key = String(setId || "HS_FEMALE_COS");
      var isHeronSfx = key === "HS_FEMALE_HERON";
      var now = (typeof ctx.currentTime === "number" ? ctx.currentTime : 0) + 0.01;
      var masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.26, now);

      var finalNode = masterGain;
      if (typeof ctx.createDynamicsCompressor === "function") {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, now);
        comp.knee.setValueAtTime(18, now);
        comp.ratio.setValueAtTime(6, now);
        comp.attack.setValueAtTime(0.005, now);
        comp.release.setValueAtTime(0.18, now);
        masterGain.connect(comp);
        finalNode = comp;
      }
      finalNode.connect(ctx.destination);
      activeHiddenAudioMaster = masterGain;

      // Soft shimmer echo bus feeding into masterGain
      var delayInput = null;
      if (typeof ctx.createDelay === "function" && typeof ctx.createBiquadFilter === "function") {
        var delay = ctx.createDelay(0.5);
        delay.delayTime.setValueAtTime(isHeronSfx ? 0.165 : 0.145, now);
        var feedback = ctx.createGain();
        feedback.gain.setValueAtTime(isHeronSfx ? 0.25 : 0.22, now);
        var wetFilter = ctx.createBiquadFilter();
        wetFilter.type = "lowpass";
        wetFilter.frequency.setValueAtTime(isHeronSfx ? 3800 : 3400, now);
        var wetGain = ctx.createGain();
        wetGain.gain.setValueAtTime(0.32, now);
        delay.connect(wetFilter);
        wetFilter.connect(wetGain);
        wetGain.connect(masterGain);
        wetFilter.connect(feedback);
        feedback.connect(delay);
        delayInput = delay;
      }

      var playTone = function (freq, startOffset, duration, opts) {
        var o = opts || {};
        var t0 = now + startOffset;
        var t1 = t0 + duration;
        var peak = typeof o.gain === "number" ? o.gain : 0.12;
        var osc = ctx.createOscillator();
        var env = ctx.createGain();
        osc.type = o.type || "triangle";
        osc.frequency.setValueAtTime(freq, t0);
        if (typeof o.endFreq === "number" && o.endFreq > 0) {
          osc.frequency.exponentialRampToValueAtTime(o.endFreq, t1);
        }
        var attack = typeof o.attack === "number" ? o.attack : 0.01;
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peak, t0 + attack);
        env.gain.exponentialRampToValueAtTime(0.0008, t1);
        osc.connect(env);
        env.connect(masterGain);
        if (delayInput && o.wet !== false) {
          env.connect(delayInput);
        }
        osc.start(t0);
        osc.stop(t1 + 0.03);

        if (o.overtoneRatio) {
          var overOsc = ctx.createOscillator();
          var overEnv = ctx.createGain();
          var overPeak = peak * (typeof o.overtoneGain === "number" ? o.overtoneGain : 0.28);
          overOsc.type = "sine";
          overOsc.frequency.setValueAtTime(freq * o.overtoneRatio, t0);
          overEnv.gain.setValueAtTime(0.0001, t0);
          overEnv.gain.linearRampToValueAtTime(overPeak, t0 + Math.min(0.008, attack));
          overEnv.gain.exponentialRampToValueAtTime(0.0008, t0 + duration * 0.72);
          overOsc.connect(overEnv);
          overEnv.connect(masterGain);
          if (delayInput && o.wet !== false) {
            overEnv.connect(delayInput);
          }
          overOsc.start(t0);
          overOsc.stop(t0 + duration * 0.75 + 0.02);
        }
      };

      var playSparkleWhoosh = function (startOffset, duration, freqStart, freqEnd, peakGain) {
        var buffer = getHiddenNoiseBuffer(ctx);
        if (!buffer || typeof ctx.createBufferSource !== "function" || typeof ctx.createBiquadFilter !== "function") {
          return;
        }
        var t0 = now + startOffset;
        var t1 = t0 + duration;
        var src = ctx.createBufferSource();
        src.buffer = buffer;
        var filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.setValueAtTime(2.6, t0);
        filter.frequency.setValueAtTime(freqStart, t0);
        filter.frequency.exponentialRampToValueAtTime(freqEnd, t1);
        var env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peakGain, t0 + duration * 0.42);
        env.gain.exponentialRampToValueAtTime(0.0001, t1);
        src.connect(filter);
        filter.connect(env);
        env.connect(masterGain);
        src.start(t0);
        src.stop(t1 + 0.02);
      };

      var playWindSweep = function (startOffset, duration, f0, f1, f2, qVal, peakGain) {
        var buffer = getHiddenNoiseBuffer(ctx);
        if (!buffer || typeof ctx.createBufferSource !== "function" || typeof ctx.createBiquadFilter !== "function") {
          return;
        }
        var t0 = now + startOffset;
        var tMid = t0 + duration * 0.42;
        var t1 = t0 + duration;
        var src = ctx.createBufferSource();
        src.buffer = buffer;
        var filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.setValueAtTime(Math.max(0.5, qVal), t0);
        filter.frequency.setValueAtTime(Math.max(20, f0), t0);
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, f1), tMid);
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t1);
        var env = ctx.createGain();
        var peak = Math.max(0.0005, peakGain);
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peak, t0 + duration * 0.18);
        env.gain.linearRampToValueAtTime(peak * 0.72, t0 + duration * 0.62);
        env.gain.exponentialRampToValueAtTime(0.0001, t1);
        src.connect(filter);
        filter.connect(env);
        env.connect(masterGain);
        if (delayInput) {
          env.connect(delayInput);
        }
        src.start(t0);
        src.stop(t1 + 0.03);
      };

      var playNoiseLayer = function (buffer, startOffset, duration, filterSpec, envPoints, sendWet) {
        if (!buffer || typeof ctx.createBufferSource !== "function" || typeof ctx.createBiquadFilter !== "function") {
          return;
        }
        var t0 = now + startOffset;
        var t1 = t0 + duration;
        var src = ctx.createBufferSource();
        src.buffer = buffer;
        var node = src;
        var specs = Array.isArray(filterSpec) ? filterSpec : [filterSpec];
        for (var s = 0; s < specs.length; s += 1) {
          var spec = specs[s];
          if (!spec) continue;
          var flt = ctx.createBiquadFilter();
          flt.type = spec.type || "bandpass";
          if (typeof spec.Q === "number") {
            flt.Q.setValueAtTime(Math.max(0.4, spec.Q), t0);
          }
          if (Array.isArray(spec.freqPoints) && spec.freqPoints.length > 0) {
            flt.frequency.setValueAtTime(Math.max(20, spec.freqPoints[0][1]), t0 + Math.max(0, spec.freqPoints[0][0] * duration));
            for (var fp = 1; fp < spec.freqPoints.length; fp += 1) {
              var fTime = t0 + Math.max(0.001, spec.freqPoints[fp][0] * duration);
              flt.frequency.exponentialRampToValueAtTime(Math.max(20, spec.freqPoints[fp][1]), fTime);
            }
          } else {
            flt.frequency.setValueAtTime(Math.max(20, spec.freq || 1000), t0);
          }
          node.connect(flt);
          node = flt;
        }
        var env = ctx.createGain();
        var pts = Array.isArray(envPoints) && envPoints.length > 0
          ? envPoints
          : [[0, 0.0001], [0.2, 0.25], [1, 0.0001]];
        env.gain.setValueAtTime(Math.max(0.0001, pts[0][1]), t0 + Math.max(0, pts[0][0] * duration));
        for (var ep = 1; ep < pts.length; ep += 1) {
          var eTime = t0 + Math.max(0.001, pts[ep][0] * duration);
          var eVal = pts[ep][1];
          if (eVal <= 0.001) {
            env.gain.exponentialRampToValueAtTime(0.0001, eTime);
          } else {
            env.gain.linearRampToValueAtTime(eVal, eTime);
          }
        }
        node.connect(env);
        env.connect(masterGain);
        if (delayInput && sendWet) {
          env.connect(delayInput);
        }
        src.start(t0);
        src.stop(t1 + 0.04);
      };

      var playFrostCrackle = function (startOffset, centerFreq, peakGain, pingFreq) {
        var whiteBuf = getHiddenNoiseBuffer(ctx);
        if (whiteBuf && typeof ctx.createBufferSource === "function" && typeof ctx.createBiquadFilter === "function") {
          var t0 = now + startOffset;
          var snapDur = 0.028 + ((Math.round(centerFreq) % 11) * 0.001);
          var t1 = t0 + snapDur;
          var src = ctx.createBufferSource();
          src.buffer = whiteBuf;
          var bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.Q.setValueAtTime(4.2, t0);
          bp.frequency.setValueAtTime(Math.max(200, centerFreq), t0);
          var env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, t0);
          env.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), t0 + 0.0015);
          env.gain.exponentialRampToValueAtTime(0.0001, t1);
          src.connect(bp);
          bp.connect(env);
          env.connect(masterGain);
          if (delayInput) {
            env.connect(delayInput);
          }
          src.start(t0, Math.min(2.6, (startOffset * 1.37) % 2.4));
          src.stop(t1 + 0.015);
        }
        if (pingFreq && pingFreq > 0) {
          playTone(pingFreq, startOffset, 0.065 + ((Math.round(pingFreq) % 5) * 0.012), {
            type: "sine",
            gain: peakGain * 0.14,
            attack: 0.003,
            overtoneRatio: 2.0,
            overtoneGain: 0.16
          });
        }
      };

      var playWarmBrass = function (freq, startOffset, duration, peakGain) {
        var t0 = now + startOffset;
        var t1 = t0 + duration;
        var peak = Math.max(0.001, typeof peakGain === "number" ? peakGain : 0.09);
        var env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peak, t0 + 0.016);
        env.gain.linearRampToValueAtTime(peak * 0.72, t0 + Math.min(0.12, duration * 0.28));
        env.gain.exponentialRampToValueAtTime(0.0008, t1);

        var outNode = env;
        if (typeof ctx.createBiquadFilter === "function") {
          var lp = ctx.createBiquadFilter();
          lp.type = "lowpass";
          lp.Q.setValueAtTime(1.2, t0);
          lp.frequency.setValueAtTime(3400, t0);
          lp.frequency.exponentialRampToValueAtTime(1600, t1);
          lp.connect(env);
          outNode = lp;
        }
        env.connect(masterGain);
        if (delayInput) {
          env.connect(delayInput);
        }

        var detunes = [-7, 7];
        for (var di = 0; di < detunes.length; di += 1) {
          var osc = ctx.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, t0);
          if (osc.detune && typeof osc.detune.setValueAtTime === "function") {
            osc.detune.setValueAtTime(detunes[di], t0);
          }
          osc.connect(outNode);
          osc.start(t0);
          osc.stop(t1 + 0.04);
        }
      };

      var i;
      if (key === "HS_FEMALE_HERON") {
        // 霜雪白鹭 · 绯樱雅舞: gentle balanced 4-layer frost & winter snow soundscape
        var pinkBuf = getHiddenPinkNoiseBuffer(ctx) || getHiddenNoiseBuffer(ctx);
        var whiteBuf = getHiddenNoiseBuffer(ctx);

        // Layer 1: Gentle winter breeze + soft powdery snow rush + subtle alpine whistle
        playNoiseLayer(
          pinkBuf,
          0.0,
          2.35,
          { type: "bandpass", Q: 2.4, freqPoints: [[0, 300], [0.30, 780], [0.68, 460], [1, 320]] },
          [[0, 0.0001], [0.16, 0.28], [0.50, 0.21], [0.78, 0.14], [1, 0.0001]],
          true
        );
        playNoiseLayer(
          whiteBuf,
          0.02,
          2.25,
          [{ type: "highpass", freq: 2400 }, { type: "lowpass", freq: 5000 }],
          [[0, 0.0001], [0.14, 0.09], [0.56, 0.075], [1, 0.0001]],
          false
        );
        playNoiseLayer(
          pinkBuf,
          0.10,
          1.95,
          { type: "bandpass", Q: 6.0, freqPoints: [[0, 580], [0.42, 880], [1, 520]] },
          [[0, 0.0001], [0.28, 0.06], [0.68, 0.045], [1, 0.0001]],
          true
        );

        // Layer 2: Silky frost draw + gentle ice-snap + 10 delicate frost crackles
        playNoiseLayer(
          whiteBuf,
          0.0,
          0.14,
          { type: "bandpass", Q: 2.0, freqPoints: [[0, 1000], [1, 3800]] },
          [[0, 0.0001], [0.78, 0.14], [1, 0.0001]],
          false
        );
        playTone(84.0, 0.135, 0.20, { type: "sine", gain: 0.12, endFreq: 38.0, attack: 0.006, wet: false });
        playNoiseLayer(
          whiteBuf,
          0.14,
          0.038,
          { type: "bandpass", Q: 2.2, freq: 2400 },
          [[0, 0.0001], [0.08, 0.16], [1, 0.0001]],
          true
        );

        var crackleTimes = [0.09, 0.14, 0.18, 0.23, 0.29, 0.36, 0.44, 0.53, 0.64, 0.76];
        var crackleFreqs = [2800, 3600, 4400, 3100, 4100, 4700, 2900, 3900, 4500, 3400];
        var crackleGains = [0.08, 0.11, 0.11, 0.10, 0.10, 0.09, 0.09, 0.08, 0.08, 0.07];
        var cracklePings = [1975.53, 2349.32, 2637.02, 2093.0, 2959.96, 3520.0, 1975.53, 2637.02, 3135.96, 2349.32];
        for (i = 0; i < crackleTimes.length; i += 1) {
          playFrostCrackle(crackleTimes[i], crackleFreqs[i], crackleGains[i], cracklePings[i]);
        }

        // Layer 3: Warm crystalline icicle chimes (no harsh high partials)
        var icicleNotes = [1174.66, 1318.51, 1760.0, 2093.0, 2349.32];
        var icicleOffsets = [0.22, 0.36, 0.52, 0.72, 0.94];
        for (i = 0; i < icicleNotes.length; i += 1) {
          playTone(icicleNotes[i], icicleOffsets[i], 1.0, {
            type: "sine",
            gain: 0.065,
            attack: 0.005,
            overtoneRatio: 2.0,
            overtoneGain: 0.18
          });
        }

        // Layer 4: Whisper-soft glass-harmonica fifth pad
        playTone(587.33, 0.18, 1.9, { type: "sine", gain: 0.028, attack: 0.30, wet: true });
        playTone(880.0, 0.22, 1.9, { type: "sine", gain: 0.022, attack: 0.30, wet: true });
      } else if (key === "HS_FEMALE_LETTER") {
        // 花时来信 · 晴樱漫旅: spring-breeze shimmer + Fmaj9 harp glissando + sunlit chord + butterfly bells
        playSparkleWhoosh(0, 0.28, 1200, 4600, 0.05);
        var letterNotes = [349.23, 440.0, 523.25, 783.99, 880.0, 1046.5, 1318.51, 1396.91];
        for (i = 0; i < letterNotes.length; i += 1) {
          playTone(letterNotes[i], 0.015 + 0.048 * i, 0.78, {
            type: "triangle",
            gain: 0.13,
            overtoneRatio: 2.0,
            overtoneGain: 0.24
          });
        }
        var letterPad = [349.23, 440.0, 523.25, 659.25];
        for (i = 0; i < letterPad.length; i += 1) {
          playTone(letterPad[i], 0.12, 1.2, { type: "sine", gain: 0.05, attack: 0.08, wet: false });
        }
        playTone(1760.0, 0.46, 0.5, { type: "sine", gain: 0.08 });
        playTone(2093.0, 0.56, 0.5, { type: "sine", gain: 0.08 });
        playTone(2637.02, 0.68, 0.5, { type: "sine", gain: 0.08 });
      } else if (key === "HS_MALE_SUIT") {
        // 午夜流金 · 摩登绅士: warm cello root + soft jazz electric-piano Dm9 arpeggio + champagne bell shimmer
        playTone(73.42, 0, 0.55, { type: "sine", gain: 0.14, attack: 0.03, wet: false });
        playTone(146.83, 0.02, 0.9, { type: "sine", gain: 0.08, attack: 0.04, wet: false });
        playSparkleWhoosh(0, 0.26, 700, 2900, 0.04);
        var suitChord = [293.66, 349.23, 440.0, 523.25, 659.25];
        for (i = 0; i < suitChord.length; i += 1) {
          playTone(suitChord[i], 0.05 + 0.075 * i, 1.05, {
            type: "triangle",
            gain: 0.095,
            attack: 0.016,
            overtoneRatio: 2.0,
            overtoneGain: 0.16
          });
        }
        playTone(1318.51, 0.44, 0.85, { type: "sine", gain: 0.065, overtoneRatio: 3.0, overtoneGain: 0.12 });
        playTone(1760.0, 0.56, 0.72, { type: "sine", gain: 0.05 });
      } else if (key === "HS_MALE_CAMPUS") {
        // 盛夏晴空 · 青春返场: gentle school-bell motif (E5-C5-D5-G4 -> C6) + bright Cmaj9 acoustic pluck
        playSparkleWhoosh(0, 0.24, 1100, 4200, 0.04);
        var campusBell = [
          { f: 659.25, t: 0.0, d: 0.42 },
          { f: 523.25, t: 0.14, d: 0.42 },
          { f: 587.33, t: 0.28, d: 0.42 },
          { f: 392.0, t: 0.42, d: 0.65 }
        ];
        for (i = 0; i < campusBell.length; i += 1) {
          playTone(campusBell[i].f, campusBell[i].t, campusBell[i].d, {
            type: "sine",
            gain: 0.105,
            attack: 0.008,
            overtoneRatio: 2.0,
            overtoneGain: 0.22
          });
        }
        var campusChord = [261.63, 329.63, 392.0, 493.88, 587.33];
        for (i = 0; i < campusChord.length; i += 1) {
          playTone(campusChord[i], 0.46 + 0.032 * i, 0.88, {
            type: "triangle",
            gain: 0.085,
            attack: 0.006,
            overtoneRatio: 2.0,
            overtoneGain: 0.18
          });
        }
        playTone(1046.5, 0.62, 0.72, { type: "sine", gain: 0.075 });
        playTone(1567.98, 0.74, 0.56, { type: "sine", gain: 0.055 });
      } else if (key === "HS_MALE_STAGE") {
        // 练习生舞台羁绊 · 全能偶像模式: Balanced loudness matching female sets + rich live crowd cheer & staggered applause ("喝彩")
        var stagePinkBuf = getHiddenPinkNoiseBuffer(ctx) || getHiddenNoiseBuffer(ctx);
        var stageWhiteBuf = getHiddenNoiseBuffer(ctx);

        // Layer 1 (0.00s–0.36s): Balanced double basketball dribble + synth riser
        playTone(165.0, 0.0, 0.12, { type: "sine", gain: 0.26, endFreq: 60.0, attack: 0.003, wet: false });
        playTone(220.0, 0.0, 0.09, { type: "triangle", gain: 0.20, endFreq: 95.0, attack: 0.002, wet: false });
        playSparkleWhoosh(0.0, 0.07, 520, 190, 0.09);
        playTone(172.0, 0.16, 0.11, { type: "sine", gain: 0.24, endFreq: 60.0, attack: 0.003, wet: false });
        playTone(230.0, 0.16, 0.085, { type: "triangle", gain: 0.19, endFreq: 96.0, attack: 0.002, wet: false });
        playSparkleWhoosh(0.16, 0.065, 560, 200, 0.085);
        playTone(220.0, 0.06, 0.30, { type: "triangle", gain: 0.15, endFreq: 1320.0, attack: 0.02, wet: false });
        playSparkleWhoosh(0.06, 0.30, 500, 5200, 0.15);

        // Layer 2 (0.36s): Balanced 808 stadium drop + mid-punch + bright net swish + confetti pop
        playTone(125.0, 0.36, 0.60, { type: "sine", gain: 0.32, endFreq: 45.0, attack: 0.004, wet: false });
        playTone(210.0, 0.36, 0.42, { type: "triangle", gain: 0.24, endFreq: 86.0, attack: 0.003, wet: false });
        playSparkleWhoosh(0.36, 0.28, 1800, 4200, 0.18);
        playNoiseLayer(
          stagePinkBuf,
          0.36,
          0.22,
          { type: "bandpass", Q: 1.2, freqPoints: [[0, 160], [1, 1600]] },
          [[0, 0.0001], [0.08, 0.22], [1, 0.0001]],
          true
        );

        // Layer 3 (0.34s–2.65s): 16-voice formant vocal crowd shout ("哇！/耶！/Woo！/噢！") + subtle stadium bed
        var vowelFormants = {
          wah: [
            { f0: 360, f1: 780, q: 5.2, w: 1.0 },
            { f0: 740, f1: 1260, q: 6.8, w: 0.72 },
            { f0: 2420, f1: 2650, q: 7.5, w: 0.34 }
          ],
          yeah: [
            { f0: 310, f1: 690, q: 5.2, w: 1.0 },
            { f0: 2180, f1: 1720, q: 6.8, w: 0.72 },
            { f0: 2760, f1: 2580, q: 7.5, w: 0.34 }
          ],
          woo: [
            { f0: 320, f1: 520, q: 5.8, w: 1.0 },
            { f0: 720, f1: 1040, q: 7.2, w: 0.72 },
            { f0: 2360, f1: 2500, q: 7.5, w: 0.34 }
          ],
          oh: [
            { f0: 460, f1: 660, q: 5.2, w: 1.0 },
            { f0: 860, f1: 1120, q: 6.8, w: 0.72 },
            { f0: 2440, f1: 2540, q: 7.5, w: 0.34 }
          ]
        };

        var playVocalCheerVoice = function (startOffset, duration, cfg) {
          if (typeof ctx.createBiquadFilter !== "function") {
            return;
          }
          var o = cfg || {};
          var dur = Math.max(0.25, duration || 0.9);
          var t0 = now + startOffset;
          var peakAt = typeof o.peakAt === "number" ? Math.max(0.16, Math.min(0.55, o.peakAt)) : 0.30;
          var tPeak = t0 + dur * peakAt;
          var t1 = t0 + dur;
          var fStart = Math.max(60, o.fStart || 220);
          var fPeak = Math.max(60, o.fPeak || 320);
          var fEnd = Math.max(60, o.fEnd || 240);
          var attack = typeof o.attack === "number" ? Math.max(0.03, Math.min(dur * 0.25, o.attack)) : 0.055;
          var peakGain = Math.max(0.002, o.gain || 0.068);
          var lfoRate = Math.max(4.5, Math.min(8.0, o.lfoRate || 6.2));
          var formants = vowelFormants[o.vowel] || vowelFormants.wah;

          var excite = ctx.createGain();
          excite.gain.setValueAtTime(1.0, t0);

          // Harmonic vocal-cord excitation with pitch lift & subtle natural vibrato
          var osc = ctx.createOscillator();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(fStart, t0);
          osc.frequency.exponentialRampToValueAtTime(fPeak, tPeak);
          osc.frequency.exponentialRampToValueAtTime(fEnd, t1);

          var lfo = ctx.createOscillator();
          lfo.type = "sine";
          lfo.frequency.setValueAtTime(lfoRate, t0);
          var lfoGain = ctx.createGain();
          lfoGain.gain.setValueAtTime(Math.max(1.0, fPeak * 0.018), t0);
          lfo.connect(lfoGain);
          lfoGain.connect(osc.frequency);

          var oscGain = ctx.createGain();
          oscGain.gain.setValueAtTime(0.76, t0);
          osc.connect(oscGain);
          oscGain.connect(excite);

          // Shouting breath grit mixed into the same vocal tract formants
          var breathSrc = null;
          if (stagePinkBuf && typeof ctx.createBufferSource === "function") {
            breathSrc = ctx.createBufferSource();
            breathSrc.buffer = stagePinkBuf;
            breathSrc.loop = true;
            var breathGain = ctx.createGain();
            breathGain.gain.setValueAtTime(0.24, t0);
            breathSrc.connect(breathGain);
            breathGain.connect(excite);
          }

          var voiceEnv = ctx.createGain();
          voiceEnv.gain.setValueAtTime(0.0001, t0);
          voiceEnv.gain.linearRampToValueAtTime(peakGain, t0 + attack);
          voiceEnv.gain.linearRampToValueAtTime(peakGain * 0.78, t0 + dur * 0.58);
          voiceEnv.gain.exponentialRampToValueAtTime(0.0005, t1);

          for (var fi = 0; fi < formants.length; fi += 1) {
            var fm = formants[fi];
            var bp = ctx.createBiquadFilter();
            bp.type = "bandpass";
            bp.Q.setValueAtTime(fm.q, t0);
            bp.frequency.setValueAtTime(Math.max(80, fm.f0), t0);
            bp.frequency.exponentialRampToValueAtTime(Math.max(80, fm.f1), t0 + dur * 0.36);
            var fg = ctx.createGain();
            fg.gain.setValueAtTime(fm.w, t0);
            excite.connect(bp);
            bp.connect(fg);
            fg.connect(voiceEnv);
          }

          voiceEnv.connect(masterGain);
          if (delayInput) {
            voiceEnv.connect(delayInput);
          }
          osc.start(t0);
          lfo.start(t0);
          osc.stop(t1 + 0.04);
          lfo.stop(t1 + 0.04);
          if (breathSrc) {
            breathSrc.start(t0);
            breathSrc.stop(t1 + 0.04);
          }
        };

        // Wave 1 (0.34s–0.64s, 9 voices): Instant stadium chorus shout on drop
        var crowdVoices = [
          { t: 0.34, d: 0.95, vowel: "oh",   fStart: 138, fPeak: 162, fEnd: 142, g: 0.068, attack: 0.050, peakAt: 0.28, lfoRate: 5.5 },
          { t: 0.36, d: 1.05, vowel: "wah",  fStart: 172, fPeak: 232, fEnd: 186, g: 0.072, attack: 0.048, peakAt: 0.28, lfoRate: 5.7 },
          { t: 0.38, d: 0.90, vowel: "oh",   fStart: 156, fPeak: 178, fEnd: 150, g: 0.065, attack: 0.052, peakAt: 0.30, lfoRate: 5.9 },
          { t: 0.40, d: 1.12, vowel: "wah",  fStart: 205, fPeak: 276, fEnd: 218, g: 0.076, attack: 0.048, peakAt: 0.27, lfoRate: 6.1 },
          { t: 0.42, d: 1.08, vowel: "yeah", fStart: 228, fPeak: 298, fEnd: 240, g: 0.074, attack: 0.050, peakAt: 0.29, lfoRate: 6.3 },
          { t: 0.45, d: 1.15, vowel: "wah",  fStart: 256, fPeak: 322, fEnd: 262, g: 0.072, attack: 0.054, peakAt: 0.30, lfoRate: 6.4 },
          { t: 0.49, d: 1.10, vowel: "yeah", fStart: 284, fPeak: 352, fEnd: 288, g: 0.074, attack: 0.055, peakAt: 0.29, lfoRate: 6.6 },
          { t: 0.54, d: 1.06, vowel: "yeah", fStart: 338, fPeak: 412, fEnd: 348, g: 0.076, attack: 0.052, peakAt: 0.30, lfoRate: 6.8 },
          { t: 0.60, d: 0.98, vowel: "woo",  fStart: 362, fPeak: 488, fEnd: 396, g: 0.070, attack: 0.058, peakAt: 0.32, lfoRate: 7.0 },
          // Wave 2 (0.68s–1.42s, 7 voices): Staggered high-energy fan cheers ("Woo!/耶!/哇!")
          { t: 0.68, d: 0.92, vowel: "woo",  fStart: 410, fPeak: 595, fEnd: 468, g: 0.066, attack: 0.060, peakAt: 0.33, lfoRate: 7.1 },
          { t: 0.76, d: 0.96, vowel: "yeah", fStart: 318, fPeak: 418, fEnd: 336, g: 0.064, attack: 0.058, peakAt: 0.30, lfoRate: 6.5 },
          { t: 0.84, d: 0.90, vowel: "woo",  fStart: 446, fPeak: 652, fEnd: 504, g: 0.066, attack: 0.062, peakAt: 0.32, lfoRate: 7.3 },
          { t: 0.94, d: 0.94, vowel: "wah",  fStart: 248, fPeak: 338, fEnd: 266, g: 0.060, attack: 0.064, peakAt: 0.30, lfoRate: 5.8 },
          { t: 1.06, d: 0.98, vowel: "woo",  fStart: 468, fPeak: 718, fEnd: 538, g: 0.068, attack: 0.066, peakAt: 0.34, lfoRate: 7.4 },
          { t: 1.22, d: 0.92, vowel: "yeah", fStart: 348, fPeak: 466, fEnd: 366, g: 0.062, attack: 0.065, peakAt: 0.31, lfoRate: 6.7 },
          { t: 1.40, d: 0.86, vowel: "wah",  fStart: 292, fPeak: 390, fEnd: 308, g: 0.056, attack: 0.072, peakAt: 0.30, lfoRate: 6.2 }
        ];
        for (i = 0; i < crowdVoices.length; i += 1) {
          var cv = crowdVoices[i];
          playVocalCheerVoice(cv.t, cv.d, {
            vowel: cv.vowel,
            fStart: cv.fStart,
            fPeak: cv.fPeak,
            fEnd: cv.fEnd,
            gain: cv.g,
            attack: cv.attack,
            peakAt: cv.peakAt,
            lfoRate: cv.lfoRate
          });
        }

        // Light stadium ambient bed (kept low so human shouts stay front and center)
        playNoiseLayer(
          stagePinkBuf,
          0.36,
          2.30,
          { type: "bandpass", Q: 2.2, freqPoints: [[0, 560], [0.24, 720], [1, 580]] },
          [[0, 0.0001], [0.10, 0.11], [0.52, 0.08], [1, 0.0001]],
          true
        );
        playNoiseLayer(
          stagePinkBuf,
          0.38,
          2.24,
          { type: "bandpass", Q: 2.5, freqPoints: [[0, 1280], [0.28, 1580], [1, 1260]] },
          [[0, 0.0001], [0.11, 0.08], [0.54, 0.05], [1, 0.0001]],
          true
        );

        // Subtle supporting applause (10 gentle claps, ~45% level)
        var clapTimes = [0.42, 0.56, 0.72, 0.90, 1.08, 1.28, 1.48, 1.70, 1.94, 2.20];
        for (i = 0; i < clapTimes.length; i += 1) {
          var clapCt = clapTimes[i];
          var clapFreq = 1200 + ((i * 317) % 1500);
          var clapDur = 0.020 + ((i * 7) % 11) * 0.001;
          var clapPeak = 0.034 + ((i * 17) % 28) * 0.001;
          playNoiseLayer(
            stageWhiteBuf,
            clapCt,
            clapDur,
            { type: "bandpass", Q: 2.0, freq: clapFreq },
            [[0, 0.0001], [0.14, clapPeak], [1, 0.0001]],
            true
          );
        }

        // Layer 4 (0.36s–2.65s): Warm supporting brass/supersaw anthem tucked under vocal crowd cheer
        // Hit 1: F#m9
        playTone(92.5, 0.36, 0.42, { type: "sine", gain: 0.20, attack: 0.006, wet: false });
        playTone(185.0, 0.36, 0.42, { type: "triangle", gain: 0.14, attack: 0.006, wet: false });
        var stageHit1 = [185.0, 277.18, 329.63, 415.30];
        for (i = 0; i < stageHit1.length; i += 1) {
          playWarmBrass(stageHit1[i], 0.36, 0.42, 0.056);
        }
        // Hit 2: G#m7 lift + punchy kick + crisp clap
        playTone(135.0, 0.72, 0.15, { type: "sine", gain: 0.26, endFreq: 52.0, attack: 0.003, wet: false });
        playTone(207.65, 0.72, 0.38, { type: "triangle", gain: 0.14, attack: 0.006, wet: false });
        playNoiseLayer(
          stageWhiteBuf,
          0.72,
          0.10,
          { type: "bandpass", Q: 1.5, freq: 1850 },
          [[0, 0.0001], [0.06, 0.15], [1, 0.0001]],
          true
        );
        var stageHit2 = [207.65, 311.13, 369.99, 466.16];
        for (i = 0; i < stageHit2.length; i += 1) {
          playWarmBrass(stageHit2[i], 0.72, 0.38, 0.064);
        }
        // Hit 3: Amaj9 full climax + kick + clap + upbeat groove at 1.40s
        playTone(110.0, 1.04, 0.92, { type: "sine", gain: 0.20, attack: 0.006, wet: false });
        playTone(220.0, 1.04, 0.92, { type: "triangle", gain: 0.14, attack: 0.006, wet: false });
        playTone(138.0, 1.04, 0.16, { type: "sine", gain: 0.26, endFreq: 48.0, attack: 0.003, wet: false });
        playNoiseLayer(
          stageWhiteBuf,
          1.04,
          0.11,
          { type: "bandpass", Q: 1.5, freq: 1950 },
          [[0, 0.0001], [0.05, 0.15], [1, 0.0001]],
          true
        );
        var stageHit3 = [220.0, 329.63, 440.0, 554.37, 659.25];
        for (i = 0; i < stageHit3.length; i += 1) {
          playWarmBrass(stageHit3[i], 1.04, 1.56, 0.058);
        }
        // Upbeat kick/clap accent at 1.40s
        playTone(135.0, 1.40, 0.15, { type: "sine", gain: 0.24, endFreq: 50.0, attack: 0.003, wet: false });
        playNoiseLayer(
          stageWhiteBuf,
          1.40,
          0.10,
          { type: "bandpass", Q: 1.5, freq: 2050 },
          [[0, 0.0001], [0.06, 0.17], [1, 0.0001]],
          true
        );

        // Layer 5 (0.42s–2.50s): Sparkling spotlight top flourish
        var spotBells = [
          { f: 880.0, t: 0.42, d: 0.72, g: 0.09 },
          { f: 1108.73, t: 0.74, d: 0.76, g: 0.098 },
          { f: 1318.51, t: 1.06, d: 0.96, g: 0.106 },
          { f: 1760.0, t: 1.42, d: 1.08, g: 0.115 }
        ];
        for (i = 0; i < spotBells.length; i += 1) {
          playTone(spotBells[i].f, spotBells[i].t, spotBells[i].d, {
            type: "sine",
            gain: spotBells[i].g,
            attack: 0.008,
            overtoneRatio: 2.0,
            overtoneGain: 0.20
          });
        }
      } else {
        // HS_FEMALE_COS（默认）: 雾蓝瓷偶 · 珍珠茶会 — mist shimmer + Cmaj7 pad + celesta arpeggio + pearl trill
        playSparkleWhoosh(0, 0.3, 950, 4200, 0.055);
        var cosPad = [261.63, 329.63, 392.0, 493.88];
        for (i = 0; i < cosPad.length; i += 1) {
          playTone(cosPad[i], 0.06, 1.25, { type: "sine", gain: 0.055, attack: 0.08, wet: false });
        }
        var cosNotes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
        for (i = 0; i < cosNotes.length; i += 1) {
          playTone(cosNotes[i], 0.02 + 0.065 * i, 0.72, {
            type: "triangle",
            gain: 0.14,
            overtoneRatio: 2.0,
            overtoneGain: 0.26
          });
        }
        playTone(1975.53, 0.48, 0.55, { type: "sine", gain: 0.09 });
        playTone(2093.0, 0.58, 0.55, { type: "sine", gain: 0.09 });
      }
      return true;
    } catch (_err) {
      activeHiddenAudioMaster = null;
      return false;
    }
  }

  function stopHiddenUnlockFx() {
    stopHiddenUnlockSound();
    if (state.hiddenFxRafId !== null) {
      if (typeof global.cancelAnimationFrame === "function") {
        global.cancelAnimationFrame(state.hiddenFxRafId);
      } else {
        clearTimeout(state.hiddenFxRafId);
      }
      state.hiddenFxRafId = null;
    }
    if (state.hiddenFxTimer !== null) {
      clearTimeout(state.hiddenFxTimer);
      state.hiddenFxTimer = null;
    }
    if (dom.hiddenUnlockCanvas && typeof dom.hiddenUnlockCanvas.getContext === "function") {
      try {
        var ctx = dom.hiddenUnlockCanvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, dom.hiddenUnlockCanvas.width, dom.hiddenUnlockCanvas.height);
        }
      } catch (_err) {
        // Ignore canvas cleanup errors
      }
    }
    if (dom.hiddenUnlockFx) {
      if (dom.hiddenUnlockFx.classList) {
        dom.hiddenUnlockFx.classList.remove("is-playing");
        var themeKeys = Object.keys(HIDDEN_CELEBRATION_THEMES);
        for (var i = 0; i < themeKeys.length; i += 1) {
          var cls = HIDDEN_CELEBRATION_THEMES[themeKeys[i]].themeClass;
          if (cls) {
            dom.hiddenUnlockFx.classList.remove(cls);
          }
        }
      }
      dom.hiddenUnlockFx.hidden = true;
    }
  }

  function createHiddenFxParticles(width, height, palette, particleStyle) {
    var cx = width * 0.5;
    var cy = height * 0.48;
    var minDim = Math.min(width, height);
    var spread = Math.max(140, Math.min(260, minDim * 0.46));
    var vxScale = Math.max(0.55, Math.min(1, width / 680));
    var particles = [];
    var i;

    if (particleStyle === "midnight_gold") {
      // 30 faceted champagne & amber gold shards drifting smoothly outward
      for (i = 0; i < 30; i += 1) {
        var mgAngle = (Math.PI * 2 * i) / 30 + (Math.random() - 0.5) * 0.3;
        var mgDist = (0.04 + Math.random() * 0.26) * spread;
        var mgSpeed = 72 + Math.random() * 195;
        particles.push({
          kind: "gold_facet",
          x: cx + Math.cos(mgAngle) * mgDist,
          y: cy + Math.sin(mgAngle) * (mgDist * 0.54),
          vx: Math.cos(mgAngle) * mgSpeed * vxScale,
          vy: Math.sin(mgAngle) * (mgSpeed * 0.68) - (24 + Math.random() * 44),
          gravity: 28 + Math.random() * 24,
          size: 7.5 + Math.random() * 8.5,
          color: pickRandom(palette.golds),
          edge: palette.facetEdge || "#402C0E",
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 3.4,
          flutterFreq: 2.6 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.16,
          life: 0.84 + Math.random() * 0.16
        });
      }
      // 38 crisp 8-point & 4-point champagne gold starbursts
      for (i = 0; i < 38; i += 1) {
        var mgsAngle = Math.random() * Math.PI * 2;
        var mgsSpeed = 95 + Math.random() * 260;
        particles.push({
          kind: i % 2 === 0 ? "star8" : "sparkle",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.6, minDim * 0.9),
          y: cy + (Math.random() - 0.5) * (height * 0.32),
          vx: Math.cos(mgsAngle) * mgsSpeed * vxScale,
          vy: Math.sin(mgsAngle) * (mgsSpeed * 0.72) - 20,
          radius: 7 + Math.random() * 11,
          color: pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 2.5,
          twinkleFreq: 5.8 + Math.random() * 4.5,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.76 + Math.random() * 0.24
        });
      }
      // 34 warm golden dust & diamond flecks
      for (i = 0; i < 34; i += 1) {
        var mgdAngle = Math.random() * Math.PI * 2;
        var mgdSpeed = 40 + Math.random() * 135;
        particles.push({
          kind: i % 2 === 0 ? "diamond" : "dust",
          x: cx + (Math.random() - 0.5) * (width * 0.72),
          y: cy + (Math.random() - 0.5) * (height * 0.52),
          vx: Math.cos(mgdAngle) * mgdSpeed * vxScale,
          vy: Math.sin(mgdAngle) * mgdSpeed - (22 + Math.random() * 34),
          radius: 2 + Math.random() * 3.0,
          color: i % 2 === 0 ? pickRandom(palette.golds) : pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 3.8,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.82 + Math.random() * 0.18
        });
      }
      return particles;
    }

    if (particleStyle === "stage_hoop") {
      // 16 spinning glossy orange basketballs arcing across the spotlight stage
      for (i = 0; i < 16; i += 1) {
        var bbAngle = -Math.PI * 0.88 + Math.random() * Math.PI * 0.76;
        var bbSpeed = 165 + Math.random() * 215;
        particles.push({
          kind: "basketball",
          x: cx + (Math.random() - 0.5) * (width * 0.36),
          y: cy + (Math.random() - 0.5) * (height * 0.20),
          vx: Math.cos(bbAngle) * bbSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.85 * vxScale,
          vy: Math.sin(bbAngle) * bbSpeed * 0.82 - (95 + Math.random() * 85),
          gravity: 245 + Math.random() * 90,
          radius: 10.5 + Math.random() * 8.5,
          color: pickRandom(palette.balls),
          seamColor: palette.ballSeam || "#2A1206",
          highlightColor: palette.ballHighlight || "#FFE8C2",
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() < 0.5 ? 1 : -1) * (2.6 + Math.random() * 3.8),
          delay: Math.random() * 0.20,
          life: 0.86 + Math.random() * 0.14
        });
      }
      // 24 silver-white & orange fluttering stage ribbons
      for (i = 0; i < 24; i += 1) {
        var srAngle = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
        var srSpeed = 105 + Math.random() * 220;
        particles.push({
          kind: "petal",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.62, 640),
          y: cy + (Math.random() - 0.5) * 95,
          vx: Math.cos(srAngle) * srSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.9 * vxScale,
          vy: Math.sin(srAngle) * srSpeed * 0.78 - (44 + Math.random() * 44),
          gravity: 66 + Math.random() * 36,
          size: 8.5 + Math.random() * 7.0,
          color: pickRandom(palette.ribbons),
          rot: (Math.random() - 0.5) * 1.1,
          rotSpeed: (Math.random() - 0.5) * 3.2,
          flutterFreq: 3.1 + Math.random() * 2.4,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.84 + Math.random() * 0.16
        });
      }
      // 30 silver-white & gold stage spotlight 4-pt/8-pt star bursts
      for (i = 0; i < 30; i += 1) {
        var ssAngle = Math.random() * Math.PI * 2;
        var ssSpeed = 95 + Math.random() * 255;
        particles.push({
          kind: i % 3 === 0 ? "star8" : "sparkle",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.6, minDim * 0.92),
          y: cy + (Math.random() - 0.5) * (height * 0.34),
          vx: Math.cos(ssAngle) * ssSpeed * vxScale,
          vy: Math.sin(ssAngle) * (ssSpeed * 0.72) - 20,
          radius: 6.5 + Math.random() * 11.0,
          color: pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 2.8,
          twinkleFreq: 6.2 + Math.random() * 4.6,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.76 + Math.random() * 0.24
        });
      }
      // 24 shimmering spotlight dust/pearls
      for (i = 0; i < 24; i += 1) {
        var sdAngle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.3;
        var sdDist = (0.06 + Math.random() * 0.30) * spread;
        var sdSpeed = 60 + Math.random() * 145;
        particles.push({
          kind: i % 2 === 0 ? "pearl" : "dust",
          x: cx + Math.cos(sdAngle) * sdDist,
          y: cy + Math.sin(sdAngle) * (sdDist * 0.56),
          vx: Math.cos(sdAngle) * sdSpeed * vxScale,
          vy: Math.sin(sdAngle) * (sdSpeed * 0.68) - (26 + Math.random() * 42),
          radius: i % 2 === 0 ? (3.8 + Math.random() * 4.8) : (2.2 + Math.random() * 2.5),
          color: pickRandom(palette.pearls),
          swayAmp: 10 + Math.random() * 16,
          swayFreq: 1.8 + Math.random() * 1.6,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.8 + Math.random() * 0.2
        });
      }
      return particles;
    }

    if (particleStyle === "campus_sky") {
      // 16 crisp blue-and-white paper planes gliding across the stage
      for (i = 0; i < 16; i += 1) {
        var goRight = i % 2 === 0;
        var cpSpeed = 115 + Math.random() * 125;
        particles.push({
          kind: "paper_plane",
          x: cx + (Math.random() - 0.5) * (width * 0.42),
          y: cy + (Math.random() - 0.5) * (height * 0.28),
          vx: (goRight ? 1 : -1) * cpSpeed * vxScale,
          vy: -(32 + Math.random() * 58),
          size: 13 + Math.random() * 9,
          color: pickRandom(palette.planes),
          wingColor: palette.planeWing || "#2A6CE0",
          edge: palette.planeEdge || "#143D8C",
          swayAmp: 12 + Math.random() * 16,
          swayFreq: 2.1 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.86 + Math.random() * 0.14
        });
      }
      // 30 royal-blue & white fluttering youthful ribbons
      for (i = 0; i < 30; i += 1) {
        var crAngle = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
        var crSpeed = 110 + Math.random() * 220;
        particles.push({
          kind: "petal",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.6, 620),
          y: cy + (Math.random() - 0.5) * 95,
          vx: Math.cos(crAngle) * crSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.9 * vxScale,
          vy: Math.sin(crAngle) * crSpeed * 0.8 - (46 + Math.random() * 44),
          gravity: 60 + Math.random() * 34,
          size: 8.5 + Math.random() * 7.0,
          color: pickRandom(palette.ribbons),
          rot: (Math.random() - 0.5) * 1.0,
          rotSpeed: (Math.random() - 0.5) * 3.0,
          flutterFreq: 3.3 + Math.random() * 2.5,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.16,
          life: 0.85 + Math.random() * 0.15
        });
      }
      // 32 sunlit 4-point sparkles
      for (i = 0; i < 32; i += 1) {
        var csAngle = Math.random() * Math.PI * 2;
        var csSpeed = 95 + Math.random() * 255;
        particles.push({
          kind: i % 3 === 0 ? "star8" : "sparkle",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.58, minDim * 0.9),
          y: cy + (Math.random() - 0.5) * (height * 0.34),
          vx: Math.cos(csAngle) * csSpeed * vxScale,
          vy: Math.sin(csAngle) * (csSpeed * 0.72) - 22,
          radius: 6.5 + Math.random() * 10.5,
          color: pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 2.8,
          twinkleFreq: 6.2 + Math.random() * 4.6,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.76 + Math.random() * 0.24
        });
      }
      // 24 clear sky light bubbles
      for (i = 0; i < 24; i += 1) {
        var cbAngle = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.3;
        var cbDist = (0.06 + Math.random() * 0.28) * spread;
        var cbSpeed = 62 + Math.random() * 155;
        particles.push({
          kind: i % 2 === 0 ? "pearl" : "dust",
          x: cx + Math.cos(cbAngle) * cbDist,
          y: cy + Math.sin(cbAngle) * (cbDist * 0.56),
          vx: Math.cos(cbAngle) * cbSpeed * vxScale,
          vy: Math.sin(cbAngle) * (cbSpeed * 0.7) - (30 + Math.random() * 46),
          radius: i % 2 === 0 ? (4.0 + Math.random() * 5.2) : (2.2 + Math.random() * 2.4),
          color: pickRandom(palette.pearls),
          swayAmp: 10 + Math.random() * 18,
          swayFreq: 1.8 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.16,
          life: 0.8 + Math.random() * 0.2
        });
      }
      return particles;
    }

    if (particleStyle === "heron_sakura") {
      // 30 branching hexagonal ice snowflakes
      for (i = 0; i < 30; i += 1) {
        var fAngle = (Math.PI * 2 * i) / 30 + (Math.random() - 0.5) * 0.35;
        var fDist = (0.05 + Math.random() * 0.32) * spread;
        var fSpeed = 75 + Math.random() * 190;
        particles.push({
          kind: "snowflake",
          x: cx + Math.cos(fAngle) * fDist,
          y: cy + Math.sin(fAngle) * (fDist * 0.58),
          vx: Math.cos(fAngle) * fSpeed * vxScale,
          vy: Math.sin(fAngle) * (fSpeed * 0.7) + (18 + Math.random() * 34),
          size: 9 + Math.random() * 12,
          color: pickRandom(palette.snowflakes),
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 1.9,
          swayAmp: 16 + Math.random() * 22,
          swayFreq: 1.6 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.16,
          life: 0.84 + Math.random() * 0.16
        });
      }

      // 36 notched sakura cherry-blossom petals tumbling with 3D flutter
      for (i = 0; i < 36; i += 1) {
        var skAngle = -Math.PI * 0.94 + Math.random() * Math.PI * 0.88;
        var skSpeed = 100 + Math.random() * 225;
        particles.push({
          kind: "sakura",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.64, 680),
          y: cy + (Math.random() - 0.5) * 120,
          vx: Math.cos(skAngle) * skSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.9 * vxScale,
          vy: Math.sin(skAngle) * skSpeed * 0.76 - (36 + Math.random() * 44),
          gravity: 54 + Math.random() * 34,
          size: 8.5 + Math.random() * 8.0,
          color: pickRandom(palette.sakura),
          edge: palette.sakuraEdge || "#D9759A",
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 3.1,
          flutterFreq: 3.0 + Math.random() * 2.5,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.86 + Math.random() * 0.14
        });
      }

      // 36 glacial 4-point & 8-point starlight sparkles
      for (i = 0; i < 36; i += 1) {
        var hsAngle = Math.random() * Math.PI * 2;
        var hsSpeed = 95 + Math.random() * 265;
        particles.push({
          kind: i % 3 === 0 ? "star8" : "sparkle",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.6, minDim * 0.92),
          y: cy + (Math.random() - 0.5) * (height * 0.34),
          vx: Math.cos(hsAngle) * hsSpeed * vxScale,
          vy: Math.sin(hsAngle) * (hsSpeed * 0.72) - 20,
          radius: 7 + Math.random() * 11,
          color: pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 2.6,
          twinkleFreq: 6.2 + Math.random() * 4.8,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.74 + Math.random() * 0.26
        });
      }

      // 26 frost-crystal dust & diamond flecks
      for (i = 0; i < 26; i += 1) {
        var hdAngle = Math.random() * Math.PI * 2;
        var hdSpeed = 42 + Math.random() * 140;
        particles.push({
          kind: i % 2 === 0 ? "diamond" : "dust",
          x: cx + (Math.random() - 0.5) * (width * 0.72),
          y: cy + (Math.random() - 0.5) * (height * 0.52),
          vx: Math.cos(hdAngle) * hdSpeed * vxScale,
          vy: Math.sin(hdAngle) * hdSpeed - (18 + Math.random() * 34),
          radius: 2 + Math.random() * 2.8,
          color: Math.random() < 0.5 ? pickRandom(palette.snowflakes) : pickRandom(palette.sakura),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 4.0,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.82 + Math.random() * 0.18
        });
      }
      return particles;
    }

    if (particleStyle === "letter_bloom") {
      // 20 animated flapping golden/champagne butterflies
      for (i = 0; i < 20; i += 1) {
        var bfAngle = (Math.PI * 2 * i) / 20 + (Math.random() - 0.5) * 0.35;
        var bfSpeed = 88 + Math.random() * 195;
        particles.push({
          kind: "butterfly",
          x: cx + Math.cos(bfAngle) * (0.04 + Math.random() * 0.2) * spread,
          y: cy + Math.sin(bfAngle) * (0.04 + Math.random() * 0.14) * spread,
          vx: Math.cos(bfAngle) * bfSpeed * vxScale,
          vy: Math.sin(bfAngle) * (bfSpeed * 0.68) - (42 + Math.random() * 52),
          size: 11 + Math.random() * 9.5,
          color: pickRandom(palette.butterflies),
          edge: palette.butterflyEdge || "#6A4712",
          rot: (Math.random() - 0.5) * 0.7,
          rotSpeed: (Math.random() - 0.5) * 0.9,
          flapFreq: 12 + Math.random() * 5,
          swayAmp: 22 + Math.random() * 26,
          swayFreq: 2.2 + Math.random() * 1.6,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.14,
          life: 0.88 + Math.random() * 0.12
        });
      }

      // 34 drifting sakura petals
      for (i = 0; i < 34; i += 1) {
        var lpAngle = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
        var lpSpeed = 105 + Math.random() * 215;
        particles.push({
          kind: "sakura",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.64, 680),
          y: cy + (Math.random() - 0.5) * 120,
          vx: Math.cos(lpAngle) * lpSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.88 * vxScale,
          vy: Math.sin(lpAngle) * lpSpeed * 0.78 - (40 + Math.random() * 44),
          gravity: 56 + Math.random() * 34,
          size: 8.5 + Math.random() * 7.5,
          color: pickRandom(palette.sakura),
          edge: palette.sakuraEdge || "#CC6E92",
          rot: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() - 0.5) * 3.0,
          flutterFreq: 3.1 + Math.random() * 2.4,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.16,
          life: 0.86 + Math.random() * 0.14
        });
      }

      // 18 pastel pink & sky-blue satin bows
      for (i = 0; i < 18; i += 1) {
        var lbAngle = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8;
        var lbSpeed = 110 + Math.random() * 210;
        particles.push({
          kind: "bow",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.56, 620),
          y: cy + (Math.random() - 0.5) * 90,
          vx: Math.cos(lbAngle) * lbSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.9 * vxScale,
          vy: Math.sin(lbAngle) * lbSpeed * 0.8 - (48 + Math.random() * 42),
          gravity: 78 + Math.random() * 40,
          size: 11 + Math.random() * 8.5,
          color: pickRandom(palette.bows),
          highlight: pickRandom(palette.pearls),
          edge: palette.bowEdge || "#1E3F7A",
          rot: (Math.random() - 0.5) * 0.8,
          rotSpeed: (Math.random() - 0.5) * 2.4,
          flutterFreq: 3.2 + Math.random() * 2.4,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.16,
          life: 0.86 + Math.random() * 0.14
        });
      }

      // 34 sky-gold starlight sparkles
      for (i = 0; i < 34; i += 1) {
        var lsAngle = Math.random() * Math.PI * 2;
        var lsSpeed = 95 + Math.random() * 265;
        particles.push({
          kind: i % 3 === 0 ? "star8" : "sparkle",
          x: cx + (Math.random() - 0.5) * Math.min(width * 0.6, minDim * 0.92),
          y: cy + (Math.random() - 0.5) * (height * 0.34),
          vx: Math.cos(lsAngle) * lsSpeed * vxScale,
          vy: Math.sin(lsAngle) * (lsSpeed * 0.72) - 22,
          radius: 7 + Math.random() * 11,
          color: pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 2.8,
          twinkleFreq: 6.4 + Math.random() * 4.6,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.74 + Math.random() * 0.26
        });
      }

      // 22 sunlit diamond confetti & stardust flecks
      for (i = 0; i < 22; i += 1) {
        var ldAngle = Math.random() * Math.PI * 2;
        var ldSpeed = 44 + Math.random() * 140;
        particles.push({
          kind: i % 2 === 0 ? "diamond" : "dust",
          x: cx + (Math.random() - 0.5) * (width * 0.72),
          y: cy + (Math.random() - 0.5) * (height * 0.52),
          vx: Math.cos(ldAngle) * ldSpeed * vxScale,
          vy: Math.sin(ldAngle) * ldSpeed - (20 + Math.random() * 34),
          radius: 2 + Math.random() * 2.8,
          color: pickRandom(palette.sparkles),
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 4.2,
          phase: Math.random() * Math.PI * 2,
          delay: Math.random() * 0.18,
          life: 0.82 + Math.random() * 0.18
        });
      }
      return particles;
    }

    // Default porcelain-blue theme (HS_FEMALE_COS)
    // 36 luminous glossy pearls bursting outward & floating upward with sine sway
    for (i = 0; i < 36; i += 1) {
      var pAngle = (Math.PI * 2 * i) / 36 + (Math.random() - 0.5) * 0.32;
      var pDist = (0.04 + Math.random() * 0.28) * spread;
      var pSpeed = 85 + Math.random() * 215;
      particles.push({
        kind: "pearl",
        x: cx + Math.cos(pAngle) * pDist,
        y: cy + Math.sin(pAngle) * (pDist * 0.56),
        vx: Math.cos(pAngle) * pSpeed * vxScale,
        vy: Math.sin(pAngle) * (pSpeed * 0.72) - (38 + Math.random() * 64),
        radius: 4.5 + Math.random() * 7.0,
        color: pickRandom(palette.pearls),
        swayAmp: 12 + Math.random() * 20,
        swayFreq: 1.9 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        delay: Math.random() * 0.14,
        life: 0.8 + Math.random() * 0.2
      });
    }

    // 36 dramatic 4-point & 8-point starlight sparkles spanning game stage
    for (i = 0; i < 36; i += 1) {
      var sAngle = Math.random() * Math.PI * 2;
      var sSpeed = 100 + Math.random() * 280;
      particles.push({
        kind: i % 3 === 0 ? "star8" : "sparkle",
        x: cx + (Math.random() - 0.5) * Math.min(width * 0.58, minDim * 0.9),
        y: cy + (Math.random() - 0.5) * (height * 0.32),
        vx: Math.cos(sAngle) * sSpeed * vxScale,
        vy: Math.sin(sAngle) * (sSpeed * 0.72) - 24,
        radius: 7 + Math.random() * 11,
        color: pickRandom(palette.sparkles),
        rot: Math.random() * Math.PI,
        rotSpeed: (Math.random() - 0.5) * 2.8,
        twinkleFreq: 6.5 + Math.random() * 5.0,
        phase: Math.random() * Math.PI * 2,
        delay: Math.random() * 0.18,
        life: 0.74 + Math.random() * 0.26
      });
    }

    // 28 prominent mist-blue satin bows & fluttering silk ribbon petals
    for (i = 0; i < 28; i += 1) {
      var bAngle = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
      var bSpeed = 115 + Math.random() * 235;
      var isBow = i % 2 === 0;
      particles.push({
        kind: isBow ? "bow" : "petal",
        x: cx + (Math.random() - 0.5) * Math.min(width * 0.56, 620),
        y: cy + (Math.random() - 0.5) * 90,
        vx: Math.cos(bAngle) * bSpeed * (Math.random() < 0.5 ? 1 : -1) * 0.92 * vxScale,
        vy: Math.sin(bAngle) * bSpeed * 0.84 - (52 + Math.random() * 48),
        gravity: isBow ? 86 + Math.random() * 48 : 66 + Math.random() * 38,
        size: isBow ? (11 + Math.random() * 9) : (8.5 + Math.random() * 7.5),
        color: pickRandom(palette.mistBlues),
        highlight: pickRandom(palette.pearls),
        edge: palette.bowEdge || "#1C395E",
        rot: (Math.random() - 0.5) * 0.8,
        rotSpeed: (Math.random() - 0.5) * 2.6,
        flutterFreq: 3.4 + Math.random() * 2.6,
        phase: Math.random() * Math.PI * 2,
        delay: Math.random() * 0.16,
        life: 0.86 + Math.random() * 0.14
      });
    }

    // 28 glowing fairy-dust bokeh & diamond confetti flecks
    for (i = 0; i < 28; i += 1) {
      var dAngle = Math.random() * Math.PI * 2;
      var dSpeed = 48 + Math.random() * 145;
      particles.push({
        kind: i % 2 === 0 ? "diamond" : "dust",
        x: cx + (Math.random() - 0.5) * (width * 0.72),
        y: cy + (Math.random() - 0.5) * (height * 0.52),
        vx: Math.cos(dAngle) * dSpeed * vxScale,
        vy: Math.sin(dAngle) * dSpeed - (22 + Math.random() * 36),
        radius: 2 + Math.random() * 2.5,
        color: Math.random() < 0.5 ? pickRandom(palette.mistBlues) : pickRandom(palette.sparkles),
        rot: Math.random() * Math.PI,
        rotSpeed: (Math.random() - 0.5) * 4.2,
        phase: Math.random() * Math.PI * 2,
        delay: Math.random() * 0.18,
        life: 0.82 + Math.random() * 0.18
      });
    }

    return particles;
  }

  function drawFourPointSparkle(ctx, r, color) {
    var inner = r * 0.24;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(inner * 0.58, -inner * 0.58, r, 0);
    ctx.quadraticCurveTo(inner * 0.58, inner * 0.58, 0, r);
    ctx.quadraticCurveTo(-inner * 0.58, inner * 0.58, -r, 0);
    ctx.quadraticCurveTo(-inner * 0.58, -inner * 0.58, 0, -r);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawEightPointStar(ctx, r, color) {
    drawFourPointSparkle(ctx, r, color);
    ctx.save();
    ctx.rotate(Math.PI * 0.25);
    drawFourPointSparkle(ctx, r * 0.64, "#FFFFFF");
    ctx.restore();
  }

  function drawGoldFacet(ctx, size, color, edgeColor) {
    ctx.fillStyle = color;
    ctx.strokeStyle = edgeColor || "#402C0E";
    ctx.lineWidth = Math.max(0.85, size * 0.08);
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.62, 0);
    ctx.lineTo(0, size);
    ctx.lineTo(-size * 0.62, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 252, 236, 0.58)";
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.84);
    ctx.lineTo(size * 0.42, 0);
    ctx.lineTo(0, size * 0.1);
    ctx.lineTo(-size * 0.22, -size * 0.08);
    ctx.closePath();
    ctx.fill();
  }

  function drawBasketball(ctx, radius, fillColor, seamColor, highlightColor) {
    var r = radius;
    var grad = ctx.createRadialGradient(-r * 0.34, -r * 0.34, r * 0.12, 0, 0, r);
    grad.addColorStop(0, highlightColor || "#FFE8C2");
    grad.addColorStop(0.32, fillColor || "#FF8C2A");
    grad.addColorStop(1, "#B8470A");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = seamColor || "#2A1206";
    ctx.lineWidth = Math.max(1.0, r * 0.105);
    ctx.lineCap = "round";
    // Outer contour
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Clip inner seam ribs neatly inside sphere
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    // Horizontal equator & vertical meridian
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.stroke();
    // Curved left & right side ribs
    ctx.beginPath();
    ctx.arc(-r * 1.05, 0, r * 0.78, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 1.05, 0, r * 0.78, Math.PI * 0.52, Math.PI * 1.48);
    ctx.stroke();
    ctx.restore();
  }

  function drawPaperPlane(ctx, size, color, wingColor, edgeColor) {
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = edgeColor || "#143D8C";
    ctx.lineWidth = Math.max(0.95, size * 0.075);
    // Upper sunlit wing
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size * 1.05, 0);
    ctx.lineTo(-size * 0.9, -size * 0.62);
    ctx.lineTo(-size * 0.48, -size * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Folded royal-blue center keel
    ctx.fillStyle = wingColor || "#2A6CE0";
    ctx.beginPath();
    ctx.moveTo(size * 1.05, 0);
    ctx.lineTo(-size * 0.48, -size * 0.02);
    ctx.lineTo(-size * 0.64, size * 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Lower wing
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size * 1.05, 0);
    ctx.lineTo(-size * 0.64, size * 0.42);
    ctx.lineTo(-size * 0.92, size * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawIceSnowflake(ctx, size, color) {
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(1.2, size * 0.12);
    for (var arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((Math.PI / 3) * arm);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -size);
      // Outer chevron branch
      ctx.moveTo(0, -size * 0.62);
      ctx.lineTo(-size * 0.28, -size * 0.84);
      ctx.moveTo(0, -size * 0.62);
      ctx.lineTo(size * 0.28, -size * 0.84);
      // Inner chevron branch
      ctx.moveTo(0, -size * 0.34);
      ctx.lineTo(-size * 0.18, -size * 0.48);
      ctx.moveTo(0, -size * 0.34);
      ctx.lineTo(size * 0.18, -size * 0.48);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.4, size * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSakuraPetal(ctx, size, color, edgeColor) {
    var w = size * 0.56;
    var h = size;
    ctx.fillStyle = color;
    ctx.strokeStyle = edgeColor || "#D9759A";
    ctx.lineWidth = Math.max(0.7, size * 0.06);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.55);
    ctx.bezierCurveTo(-w * 1.15, h * 0.15, -w * 1.12, -h * 0.68, -w * 0.24, -h * 0.62);
    // Classic cherry-blossom notch at petal tip
    ctx.lineTo(0, -h * 0.38);
    ctx.lineTo(w * 0.24, -h * 0.62);
    ctx.bezierCurveTo(w * 1.12, -h * 0.68, w * 1.15, h * 0.15, 0, h * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.beginPath();
    ctx.ellipse(-w * 0.18, -h * 0.05, w * 0.24, h * 0.22, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGoldenButterfly(ctx, size, color, edgeColor, wingScale) {
    var edge = edgeColor || "#6A4712";
    var ws = Math.max(0.18, wingScale);
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(0.85, size * 0.065);
    ctx.lineJoin = "round";

    for (var side = -1; side <= 1; side += 2) {
      ctx.save();
      ctx.scale(side * ws, 1);
      // Upper forewing
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.05);
      ctx.bezierCurveTo(size * 0.45, -size * 0.95, size * 1.25, -size * 0.72, size * 1.05, -size * 0.02);
      ctx.bezierCurveTo(size * 0.92, size * 0.22, size * 0.35, size * 0.18, 0, size * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Lower hindwing
      ctx.beginPath();
      ctx.moveTo(0, size * 0.04);
      ctx.bezierCurveTo(size * 0.48, size * 0.12, size * 0.95, size * 0.38, size * 0.62, size * 0.78);
      ctx.bezierCurveTo(size * 0.32, size * 0.92, size * 0.08, size * 0.56, 0, size * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Luminous inner wing glint
      ctx.fillStyle = "rgba(255, 255, 240, 0.52)";
      ctx.beginPath();
      ctx.ellipse(size * 0.52, -size * 0.3, size * 0.28, size * 0.14, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.restore();
    }

    // Slender butterfly body
    ctx.fillStyle = edge;
    ctx.beginPath();
    ctx.ellipse(0, size * 0.06, Math.max(1.2, size * 0.09), size * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawMiniSatinBow(ctx, size, color, highlight, edgeColor) {
    var w = size;
    var h = size * 0.58;
    var edge = edgeColor || "#1C395E";
    var lineW = Math.max(1.0, size * 0.08);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Trailing satin tails with crisp contrast border
    ctx.fillStyle = color;
    ctx.strokeStyle = edge;
    ctx.lineWidth = lineW;

    ctx.beginPath();
    ctx.moveTo(-w * 0.08, h * 0.12);
    ctx.quadraticCurveTo(-w * 0.36, h * 0.96, -w * 0.62, h * 1.24);
    ctx.lineTo(-w * 0.32, h * 1.28);
    ctx.quadraticCurveTo(-w * 0.12, h * 0.82, 0, h * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w * 0.08, h * 0.12);
    ctx.quadraticCurveTo(w * 0.36, h * 0.96, w * 0.62, h * 1.24);
    ctx.lineTo(w * 0.32, h * 1.28);
    ctx.quadraticCurveTo(w * 0.12, h * 0.82, 0, h * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Left loop (dark edge + inner pearl highlight)
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-w * 0.45, -h * 1.12, -w * 1.18, -h * 0.45, -w * 1.0, h * 0.38);
    ctx.bezierCurveTo(-w * 0.82, h * 0.88, -w * 0.28, h * 0.48, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Right loop
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(w * 0.45, -h * 1.12, w * 1.18, -h * 0.45, w * 1.0, h * 0.38);
    ctx.bezierCurveTo(w * 0.82, h * 0.88, w * 0.28, h * 0.48, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Satin highlight arcs inside loops
    ctx.strokeStyle = highlight;
    ctx.lineWidth = Math.max(0.75, size * 0.055);
    ctx.beginPath();
    ctx.moveTo(-w * 0.24, -h * 0.22);
    ctx.quadraticCurveTo(-w * 0.62, -h * 0.56, -w * 0.78, -h * 0.12);
    ctx.moveTo(w * 0.24, -h * 0.22);
    ctx.quadraticCurveTo(w * 0.62, -h * 0.56, w * 0.78, -h * 0.12);
    ctx.stroke();

    // Center pearl knot
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = highlight;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(0.9, size * 0.07);
    ctx.stroke();
  }

  function updateHiddenFxSvgText(svgEl, selector, value) {
    if (!svgEl || typeof svgEl.querySelectorAll !== "function") return;
    var nodes = svgEl.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i += 1) {
      nodes[i].textContent = value;
    }
  }

  function fitHiddenFxTitleToViewBox() {
    var baseTransform = "translate(540 218) skewX(-5)";
    var titleGroup = dom.hiddenFxTitleTransform;
    var maskText = dom.hiddenFxTitleMaskText;
    if (titleGroup && typeof titleGroup.setAttribute === "function") {
      titleGroup.setAttribute("transform", baseTransform);
    }
    if (maskText && typeof maskText.setAttribute === "function") {
      maskText.setAttribute("transform", baseTransform);
    }
    if (!dom.hiddenFxArtSvg || typeof dom.hiddenFxArtSvg.querySelector !== "function") {
      return;
    }
    var fillNode = dom.hiddenFxArtSvg.querySelector(".hidden-fx-title-fill");
    if (!fillNode || typeof fillNode.getComputedTextLength !== "function") {
      return;
    }
    var measuredWidth = 0;
    try {
      measuredWidth = Number(fillNode.getComputedTextLength()) || 0;
    } catch (_err) {
      measuredWidth = 0;
    }
    var maxSafeWidth = 930;
    if (measuredWidth > maxSafeWidth) {
      var scale = Math.max(0.55, maxSafeWidth / measuredWidth);
      var clampedTransform = "translate(540 218) scale(" + scale.toFixed(4) + ") skewX(-5)";
      if (titleGroup && typeof titleGroup.setAttribute === "function") {
        titleGroup.setAttribute("transform", clampedTransform);
      }
      if (maskText && typeof maskText.setAttribute === "function") {
        maskText.setAttribute("transform", clampedTransform);
      }
    }
  }

  function playHiddenUnlockFx(setId, rule) {
    var theme = setId ? HIDDEN_CELEBRATION_THEMES[setId] : null;
    if (!theme || !dom.hiddenUnlockFx) {
      return false;
    }

    stopHiddenUnlockFx();

    var eyebrowText = theme.eyebrow || "您发现了隐藏套装！";
    var titleText = theme.title || (rule && rule.setTitle ? String(rule.setTitle) : "隐藏限定套装");
    var fullLabel = eyebrowText + " " + titleText;

    if (dom.hiddenFxArtSvg) {
      updateHiddenFxSvgText(dom.hiddenFxArtSvg, ".hidden-fx-eyebrow-text", eyebrowText);
      updateHiddenFxSvgText(dom.hiddenFxArtSvg, ".hidden-fx-title-text", titleText);
      if (typeof dom.hiddenFxArtSvg.setAttribute === "function") {
        dom.hiddenFxArtSvg.setAttribute("aria-label", fullLabel);
      }
    }
    if (dom.hiddenFxSrText) {
      dom.hiddenFxSrText.textContent = fullLabel;
    }

    if (dom.hiddenUnlockFx.classList && theme.themeClass) {
      dom.hiddenUnlockFx.classList.add(theme.themeClass);
    }
    dom.hiddenUnlockFx.hidden = false;
    // Force layout reflow so container bounds & SVG metrics are live before clamping and replaying keyframes
    void dom.hiddenUnlockFx.offsetWidth;
    fitHiddenFxTitleToViewBox();
    if (dom.hiddenUnlockFx.classList) {
      dom.hiddenUnlockFx.classList.add("is-playing");
    }
    playHiddenUnlockSound(setId);

    var reducedMotion = isReducedMotionPreferred();
    var durationMs = reducedMotion ? 2250 : (theme.durationMs || 3350);

    var canvas = dom.hiddenUnlockCanvas;
    if (!reducedMotion && canvas && typeof canvas.getContext === "function") {
      var fxRect = typeof dom.hiddenUnlockFx.getBoundingClientRect === "function"
        ? dom.hiddenUnlockFx.getBoundingClientRect()
        : null;
      var fallbackW = Math.min(480, Math.max(320, Number(global.innerWidth) || 480));
      var fallbackH = Math.max(480, Number(global.innerHeight) || 800);
      var viewW = (fxRect && fxRect.width > 0) ? Math.round(fxRect.width) : fallbackW;
      var viewH = (fxRect && fxRect.height > 0) ? Math.round(fxRect.height) : fallbackH;
      var dpr = Math.min(Number(global.devicePixelRatio) || 1, 2);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      canvas.style.width = viewW + "px";
      canvas.style.height = viewH + "px";

      var ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        var particles = createHiddenFxParticles(viewW, viewH, theme.palette, theme.particleStyle);
        var startTs = (global.performance && typeof global.performance.now === "function")
          ? global.performance.now()
          : Date.now();
        var prevTs = startTs;
        var totalSec = durationMs / 1000;
        var requestFrame = typeof global.requestAnimationFrame === "function"
          ? global.requestAnimationFrame.bind(global)
          : function (cb) {
            return setTimeout(function () {
              cb(Date.now());
            }, 16);
          };

        var renderFrame = function (nowTs) {
          var now = typeof nowTs === "number" ? nowTs : Date.now();
          // rAF 时间戳可能早于 startTs（长任务后帧起始时间早于采样点），钳制为非负避免负半径
          var elapsed = Math.max(0, (now - startTs) / 1000);
          var dt = Math.min(0.04, Math.max(0.001, (now - prevTs) / 1000));
          prevTs = now;

          if (elapsed >= totalSec) {
            ctx.clearRect(0, 0, viewW, viewH);
            state.hiddenFxRafId = null;
            return;
          }

          ctx.clearRect(0, 0, viewW, viewH);

          var centerX = viewW * 0.5;
          var centerY = viewH * 0.48;

          // Center luminous SSR aura
          var haloT = Math.min(1, elapsed / totalSec);
          var haloAlpha = haloT < 0.12 ? (haloT / 0.12) : Math.max(0, 1 - (haloT - 0.12) / 0.88);
          var haloRadius = Math.max(viewW, viewH) * (0.28 + haloT * 0.34);
          var haloGrad = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, haloRadius);
          haloGrad.addColorStop(0, theme.palette.glowInner);
          haloGrad.addColorStop(0.42, theme.palette.glowMid);
          haloGrad.addColorStop(1, "rgba(115, 140, 163, 0)");
          ctx.save();
          ctx.globalAlpha = haloAlpha * 0.92;
          ctx.fillStyle = haloGrad;
          ctx.fillRect(0, 0, viewW, viewH);
          ctx.restore();

          // Opening pearl-mist shockwave ring + center cross starburst flash (0 -> 0.75s)
          if (elapsed < 0.75) {
            var burstT = elapsed / 0.75;
            var easeOut = 1 - Math.pow(1 - burstT, 3);
            var maxRingR = Math.min(viewW, viewH) * 0.48;
            ctx.save();
            ctx.strokeStyle = theme.palette.ringStroke || "#EAF5FF";
            ctx.globalAlpha = (1 - burstT) * 0.82;
            ctx.lineWidth = Math.max(1.5, 10 * (1 - burstT));
            ctx.shadowColor = theme.palette.ringShadow || "#C3E0FA";
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.arc(centerX, centerY, 24 + easeOut * maxRingR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            ctx.save();
            ctx.translate(centerX, centerY);
            ctx.globalAlpha = Math.pow(1 - burstT, 1.8) * 0.72;
            ctx.shadowColor = "#FFFFFF";
            ctx.shadowBlur = 22;
            drawFourPointSparkle(ctx, 64 + easeOut * 125, "#FFFFFF");
            ctx.restore();
          }

          for (var i = 0; i < particles.length; i += 1) {
            var p = particles[i];
            var age = elapsed - p.delay;
            if (age < 0) continue;
            var lifeSec = totalSec * p.life;
            var progress = age / lifeSec;
            if (progress >= 1) continue;

            var alpha;
            if (progress < 0.08) {
              alpha = progress / 0.08;
            } else if (progress > 0.68) {
              alpha = 1 - (progress - 0.68) / 0.32;
            } else {
              alpha = 1;
            }

            if (p.kind === "pearl") {
              p.vx *= 0.976;
              p.vy *= 0.98;
              p.x += (p.vx + Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp) * dt;
              p.y += p.vy * dt;
              var pr = p.radius * (0.86 + 0.14 * Math.sin(elapsed * 3.0 + p.phase));
              ctx.save();
              ctx.globalAlpha = alpha * 0.96;
              ctx.shadowColor = "rgba(182, 218, 250, 0.75)";
              ctx.shadowBlur = 10;
              var pGrad = ctx.createRadialGradient(p.x - pr * 0.32, p.y - pr * 0.32, pr * 0.08, p.x, p.y, pr);
              pGrad.addColorStop(0, "#FFFFFF");
              pGrad.addColorStop(0.55, p.color);
              pGrad.addColorStop(1, "rgba(122, 158, 194, 0.45)");
              ctx.fillStyle = pGrad;
              ctx.beginPath();
              ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
              ctx.fill();
              ctx.shadowBlur = 0;
              ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
              ctx.beginPath();
              ctx.arc(p.x - pr * 0.32, p.y - pr * 0.32, Math.max(1.1, pr * 0.28), 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            } else if (p.kind === "sparkle" || p.kind === "star8") {
              p.vx *= 0.972;
              p.vy *= 0.974;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              var twinkle = 0.54 + 0.46 * Math.sin(elapsed * p.twinkleFreq + p.phase);
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.globalAlpha = alpha * twinkle;
              ctx.shadowColor = p.color;
              ctx.shadowBlur = 14;
              var starR = p.radius * (0.76 + 0.34 * twinkle);
              if (p.kind === "star8") {
                drawEightPointStar(ctx, starR, p.color);
              } else {
                drawFourPointSparkle(ctx, starR, p.color);
              }
              ctx.restore();
            } else if (p.kind === "bow" || p.kind === "petal") {
              p.vy += p.gravity * dt;
              p.vx *= 0.982;
              p.x += (p.vx + Math.sin(elapsed * p.flutterFreq + p.phase) * 24) * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              var flip = 0.45 + 0.55 * Math.abs(Math.cos(elapsed * p.flutterFreq * 0.65 + p.phase));
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.scale(1, p.kind === "petal" ? flip : (0.82 + 0.18 * flip));
              ctx.globalAlpha = alpha * 0.96;
              if (p.kind === "bow") {
                ctx.shadowColor = "rgba(182, 218, 250, 0.55)";
                ctx.shadowBlur = 8;
                drawMiniSatinBow(ctx, p.size, p.color, p.highlight, p.edge);
              } else {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.ellipse(0, 0, p.size * 0.88, p.size * 0.38, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
                ctx.beginPath();
                ctx.ellipse(-p.size * 0.2, -p.size * 0.08, p.size * 0.42, p.size * 0.15, 0, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            } else if (p.kind === "gold_facet") {
              p.vy += p.gravity * dt;
              p.vx *= 0.984;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              var gFlip = 0.35 + 0.65 * Math.abs(Math.cos(elapsed * p.flutterFreq + p.phase));
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.scale(gFlip, 1);
              ctx.globalAlpha = alpha * 0.96;
              ctx.shadowColor = "rgba(245, 204, 108, 0.72)";
              ctx.shadowBlur = 10;
              drawGoldFacet(ctx, p.size, p.color, p.edge);
              ctx.restore();
            } else if (p.kind === "basketball") {
              p.vy += p.gravity * dt;
              p.vx *= 0.992;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.globalAlpha = alpha * 0.98;
              ctx.shadowColor = "rgba(255, 146, 54, 0.72)";
              ctx.shadowBlur = 10;
              drawBasketball(ctx, p.radius, p.color, p.seamColor, p.highlightColor);
              ctx.restore();
            } else if (p.kind === "paper_plane") {
              p.vx *= 0.992;
              p.vy *= 0.992;
              var vySway = Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp;
              p.x += p.vx * dt;
              p.y += (p.vy + vySway) * dt;
              var heading = Math.atan2(p.vy + vySway, p.vx);
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(heading);
              ctx.globalAlpha = alpha * 0.98;
              ctx.shadowColor = "rgba(116, 188, 255, 0.62)";
              ctx.shadowBlur = 8;
              drawPaperPlane(ctx, p.size, p.color, p.wingColor, p.edge);
              ctx.restore();
            } else if (p.kind === "snowflake") {
              p.vx *= 0.98;
              p.vy *= 0.986;
              p.x += (p.vx + Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp) * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.globalAlpha = alpha * 0.94;
              ctx.shadowColor = "rgba(186, 232, 255, 0.85)";
              ctx.shadowBlur = 10;
              drawIceSnowflake(ctx, p.size, p.color);
              ctx.restore();
            } else if (p.kind === "sakura") {
              p.vy += p.gravity * dt;
              p.vx *= 0.984;
              p.x += (p.vx + Math.sin(elapsed * p.flutterFreq + p.phase) * 28) * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              var sFlip = 0.42 + 0.58 * Math.abs(Math.cos(elapsed * p.flutterFreq * 0.72 + p.phase));
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.scale(1, sFlip);
              ctx.globalAlpha = alpha * 0.95;
              ctx.shadowColor = "rgba(255, 198, 222, 0.65)";
              ctx.shadowBlur = 6;
              drawSakuraPetal(ctx, p.size, p.color, p.edge);
              ctx.restore();
            } else if (p.kind === "butterfly") {
              p.vx *= 0.985;
              p.vy *= 0.986;
              p.x += (p.vx + Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp) * dt;
              p.y += (p.vy + Math.cos(elapsed * p.swayFreq * 0.8 + p.phase) * 14) * dt;
              p.rot += p.rotSpeed * dt;
              var wingBeat = 0.25 + 0.75 * Math.abs(Math.cos(elapsed * p.flapFreq + p.phase));
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.globalAlpha = alpha * 0.98;
              ctx.shadowColor = "rgba(255, 228, 138, 0.82)";
              ctx.shadowBlur = 12;
              drawGoldenButterfly(ctx, p.size, p.color, p.edge, wingBeat);
              ctx.restore();
            } else if (p.kind === "diamond") {
              p.vx *= 0.98;
              p.vy *= 0.98;
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              p.rot += p.rotSpeed * dt;
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rot);
              ctx.globalAlpha = alpha * (0.65 + 0.35 * Math.sin(elapsed * 5.0 + p.phase));
              ctx.fillStyle = p.color;
              var dr = p.radius * 1.45;
              ctx.beginPath();
              ctx.moveTo(0, -dr);
              ctx.lineTo(dr * 0.65, 0);
              ctx.lineTo(0, dr);
              ctx.lineTo(-dr * 0.65, 0);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            } else {
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              ctx.save();
              ctx.globalAlpha = alpha * (0.5 + 0.45 * Math.sin(elapsed * 4.5 + p.phase));
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }

          state.hiddenFxRafId = requestFrame(renderFrame);
        };

        state.hiddenFxRafId = requestFrame(renderFrame);
      }
    }

    state.hiddenFxTimer = setTimeout(function () {
      state.hiddenFxTimer = null;
      stopHiddenUnlockFx();
    }, durationMs);

    return true;
  }

  function handleHiddenSetUnlock(payload) {
    if (state.suppressHiddenUnlockFx) {
      renderHiddenCollectionBadge();
      return;
    }
    var rule = payload && payload.rule ? payload.rule : null;
    var setId = payload && payload.setId ? String(payload.setId) : "";
    var title = rule && rule.setTitle ? String(rule.setTitle) : "隐藏限定套装";
    renderHiddenCollectionBadge();

    if (playHiddenUnlockFx(setId, rule)) {
      if (state.hiddenUnlockTimer) {
        clearTimeout(state.hiddenUnlockTimer);
        state.hiddenUnlockTimer = null;
      }
      state.hiddenUnlockNotice = null;
      renderStatusBanners();
      return;
    }

    if (state.hiddenUnlockTimer) {
      clearTimeout(state.hiddenUnlockTimer);
      state.hiddenUnlockTimer = null;
    }
    state.hiddenUnlockNotice = {
      message: "🎉 恭喜解锁隐藏羁绊套装：" + title
    };
    playHiddenUnlockSound(setId);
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
      if (sid.indexOf("HERON") !== -1) return "❄️";
      if (sid.indexOf("LETTER") !== -1) return "🌸";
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
      titleId: guessEval ? (guessEval.titleId || "") : "",
      shortLabel: guessEval ? (guessEval.shortLabel || "") : "",
      rarity: guessEval ? (guessEval.rarity || "R") : "R",
      rarityLabel: guessEval ? (guessEval.rarityLabel || "") : "",
      isSpecial: guessEval ? Boolean(guessEval.isSpecial) : false,
      hint: guessEval ? (guessEval.hint || "") : "",
      beatPct: guessEval && Number.isFinite(Number(guessEval.beatPct)) ? Number(guessEval.beatPct) : 0,
      absDiffUsd: guessEval && Number.isFinite(Number(guessEval.absDiffUsd)) ? Number(guessEval.absDiffUsd) : 0,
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

  function formatStylistCapsuleHiddenBadge(hiddenSet) {
    if (!hiddenSet) return "";
    var setId = hiddenSet.setId ? String(hiddenSet.setId).trim() : "";
    var rawTitle = hiddenSet.setTitle ? String(hiddenSet.setTitle).trim() : "";
    if (setId === "HS_MALE_STAGE" || rawTitle.indexOf("练习生舞台") === 0) {
      return "隐藏限定 · 偶像练习生";
    }
    var primary = rawTitle ? rawTitle.split(/[·•]/)[0].trim() : "";
    return primary ? ("隐藏限定 · " + primary) : "隐藏限定";
  }

  function showStylistLoading() {
    if (!dom.stylistCapsule) return;
    dom.stylistCapsule.hidden = false;
    if (dom.stylistCapsule.classList) dom.stylistCapsule.classList.remove("is-hidden-set");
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
          var hiddenBadgeText = formatStylistCapsuleHiddenBadge(analysis.hiddenSet);
          dom.stylistCapsuleHidden.hidden = false;
          dom.stylistCapsuleHidden.textContent = hiddenBadgeText;
          dom.stylistCapsuleHidden.title = hiddenBadgeText;
          if (dom.stylistCapsule.classList) dom.stylistCapsule.classList.add("is-hidden-set");
        } else {
          dom.stylistCapsuleHidden.hidden = true;
          dom.stylistCapsuleHidden.textContent = "";
          dom.stylistCapsuleHidden.removeAttribute("title");
          if (dom.stylistCapsule.classList) dom.stylistCapsule.classList.remove("is-hidden-set");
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

  function findCartItemById(itemId) {
    var list = Array.isArray(state.cartItems) ? state.cartItems : [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].itemId === itemId) return list[i];
    }
    return null;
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

  /* 按侧统计用户自加件（source=mall/import），取代旧全车总数口径（裁决 D7） */
  function countUserCartItemsBySlot() {
    var counts = { top: 0, bottom: 0 };
    var list = Array.isArray(state.cartItems) ? state.cartItems : [];
    var catalog = getActiveGenderCatalog();
    var itemsById = (catalog && catalog.itemsById) || {};
    for (var i = 0; i < list.length; i += 1) {
      var it = list[i];
      if (!it) continue;
      if (it.source !== "mall" && it.source !== "import") continue;
      var slot = (it.slot === "top" || it.slot === "bottom") ? it.slot : "";
      if (!slot && it.itemId && itemsById[it.itemId]) {
        var ref = itemsById[it.itemId];
        slot = (ref.slot === "top" || ref.slot === "bottom") ? ref.slot : "";
      }
      if (slot === "top") {
        counts.top += 1;
      } else if (slot === "bottom") {
        counts.bottom += 1;
      }
    }
    return counts;
  }

  function openLowCartCard() {
    if (!dom.lowCartOverlay) return;
    lastFocusedBeforeLowCart = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : null;
    dom.lowCartOverlay.hidden = false;
    if (dom.btnLowCartConfirm && typeof dom.btnLowCartConfirm.focus === "function") {
      dom.btnLowCartConfirm.focus();
    }
  }

  function closeLowCartCard() {
    if (!dom.lowCartOverlay || dom.lowCartOverlay.hidden) return;
    dom.lowCartOverlay.hidden = true;
    var returnTo = lastFocusedBeforeLowCart;
    lastFocusedBeforeLowCart = null;
    restoreModalFocus(returnTo);
  }

  /* 一次性消费来自商城/购物车指定入口的 lowCartHint=1 参数，并从地址栏剥离避免刷新或复链重复弹窗 */
  function consumeLowCartHintFromUrl() {
    var search = getLocationSearch();
    if (!search) return false;
    var hasParam = false;
    var enabled = false;
    var nextSearch = search;
    try {
      if (typeof global.URLSearchParams === "function") {
        var params = new global.URLSearchParams(search);
        if (params.has("lowCartHint")) {
          hasParam = true;
          var val = String(params.get("lowCartHint") || "").trim().toLowerCase();
          enabled = val === "1" || val === "true";
          params.delete("lowCartHint");
          var qsText = params.toString();
          nextSearch = qsText ? ("?" + qsText) : "";
        }
      } else {
        var matched = /[?&]lowCartHint=([^&]*)/.exec(search);
        if (matched) {
          hasParam = true;
          var rawVal = decodeURIComponent(matched[1].replace(/\+/g, " ")).trim().toLowerCase();
          enabled = rawVal === "1" || rawVal === "true";
          nextSearch = search
            .replace(/([?&])lowCartHint=[^&]*&?/g, "$1")
            .replace(/[?&]$/, "");
        }
      }
      if (hasParam && global.history && typeof global.history.replaceState === "function" && global.location) {
        var pathname = global.location.pathname || "";
        var hash = global.location.hash || "";
        global.history.replaceState(global.history.state, "", pathname + nextSearch + hash);
      }
    } catch (_err) {
      return enabled;
    }
    return enabled;
  }

  function maybeShowLowCartCard() {
    if (!state.allowLowCartCardFromEntry) return;
    if (state.enterRecommendToastShown) return;
    state.enterRecommendToastShown = true;
    var ds = root.DataService;
    if (!ds || ds.mode !== "api") return;
    if (state.cartOffline) return;
    var counts = state.cartUserCountBySlot;
    if (!counts) return;
    if (counts.top >= RECOMMEND_MIN && counts.bottom >= RECOMMEND_MIN) return;
    openLowCartCard();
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
      state.cartUserCountBySlot = countUserCartItemsBySlot();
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
      if ((cartPinChanged || recommendChanged) && state.h5Config && gender === (state.mannequinGender === "male" ? "male" : "female")) {
        renderRacks();
      }
      maybeShowLowCartCard();
    });
  }

  /* ==========================================================================
     Finals Extensions: Mock Checkout Drawer & Receipt
     ========================================================================== */

  function findBestOwnedCouponForPromo(promoTotalUsd) {
    var ds = root.DataService;
    if (!ds || typeof ds.getUserState !== "function" || !state.userId) {
      return null;
    }
    var userState = null;
    try {
      userState = ds.getUserState(state.userId);
    } catch (_err) {
      return null;
    }
    var history = userState && Array.isArray(userState.winHistory) ? userState.winHistory : [];
    var seen = {};
    var bestCoupon = null;
    var bestSaved = 0;
    var locale = state.activity ? state.activity.default_locale : "zh";
    for (var i = 0; i < history.length; i += 1) {
      var entry = history[i];
      if (!entry || !entry.prize_id || entry.used) continue;
      var pid = String(entry.prize_id).trim();
      var instId = entry.coupon_instance_id ? String(entry.coupon_instance_id).trim() : "";
      if (!pid || seen[instId || pid]) continue;
      seen[instId || pid] = true;
      var tier = findTierByPrizeId(pid);
      var reward = tier && tier.reward ? tier.reward : null;
      if (!reward || String(reward.type || "").toLowerCase() !== "coupon") continue;
      var name = entry.prize_name && String(entry.prize_name).trim()
        ? String(entry.prize_name).trim()
        : (root.H5ConfigAdapter ? root.H5ConfigAdapter.resolveTierName(tier, locale) : "大促优惠券");
      var candidate = {
        id: pid,
        instanceId: instId || null,
        name: name,
        reward: reward,
        rewardInfo: formatCouponRewardDisplay(tier, name)
      };
      var preview = computeCouponPreview(promoTotalUsd, candidate);
      if (preview.eligible && preview.saved > bestSaved) {
        bestSaved = preview.saved;
        bestCoupon = candidate;
      }
    }
    return bestCoupon;
  }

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
    if (!couponId && (!opts || opts.source !== "gift-win")) {
      var pairNow = opts && Array.isArray(opts.items) && opts.items.length > 0
        ? { items: opts.items }
        : getEquippedOutfitPair();
      var pricingNow = pairNow && pairNow.items && pairNow.items.length > 0
        ? computeOutfitPricing({ items: pairNow.items })
        : null;
      if (pricingNow) {
        var owned = findBestOwnedCouponForPromo(pricingNow.promoTotalUsd);
        if (owned) return owned;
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
        if (
          Number(res.receipt.couponSavedUsd) > 0 &&
          ctx.coupon &&
          ctx.coupon.id &&
          ds &&
          typeof ds.markCouponUsed === "function"
        ) {
          ds.markCouponUsed(
            ctx.coupon.instanceId || ctx.coupon.id,
            res.receipt.orderNo,
            state.userId
          );
        }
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
      var hiddenMeta = info.hiddenSet || (analysis && analysis.hiddenSet) || null;
      var styleTitle = (hiddenMeta && hiddenMeta.setTitle)
        || (analysis && analysis.styleTitle)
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
      if (info.evaluation && info.evaluation.title) {
        // 后端 guessTitle 上限 24 字符；稀有度仅接受 SSR/SR/R
        add("guessTitle", String(info.evaluation.title).slice(0, 24));
        var rarity = String(info.evaluation.rarity || "").trim().toUpperCase();
        if (rarity === "SSR" || rarity === "SR" || rarity === "R") {
          add("guessTitleRarity", rarity);
        }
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
    saveSessionOutfitSnapshot();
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
    saveSessionOutfitSnapshot();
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
    saveSessionOutfitSnapshot();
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
    var rarityKey = String(info.titleRarity || "").trim().toUpperCase();
    if (rarityKey && info.titleText) {
      // 稀有度描边 + 完整称号大勋章 + 超越 XX% 玩家
      var POSTER_RARITY = {
        SSR: { from: "#FFF3B0", to: "#F59E0B", stroke: "#B45309", text: "#4A1D00", sub: "#78350F" },
        SR: { from: "#C4B5FD", to: "#7C3AED", stroke: "#4C1D95", text: "#FFFFFF", sub: "rgba(255, 255, 255, 0.94)" },
        R: { from: "#93C5FD", to: "#2563EB", stroke: "#1E3A8A", text: "#FFFFFF", sub: "rgba(255, 255, 255, 0.94)" }
      };
      var pal = POSTER_RARITY[rarityKey] || POSTER_RARITY.R;
      var nameLine = rarityKey + " · " + (info.titleEmoji ? info.titleEmoji + " " : "") + info.titleText;
      var subLine = (info.errorPct !== null && info.errorPct !== undefined
        ? "误差 " + info.errorPct.toFixed(1) + "% · "
        : "") + (info.beatPct !== null && info.beatPct !== undefined
        ? "超越 " + info.beatPct + "% 玩家"
        : "大促猜价战绩");

      var nameSize = 27;
      ctx.font = posterFont(900, nameSize);
      while (nameSize > 17 && ctx.measureText(nameLine).width > 540) {
        nameSize -= 2;
        ctx.font = posterFont(900, nameSize);
      }
      var nameWidth = ctx.measureText(nameLine).width;
      ctx.font = posterFont(700, 18);
      var subWidth = ctx.measureText(subLine).width;

      var capsuleWidth = Math.min(620, Math.max(nameWidth, subWidth) + 64);
      var capsuleX = (720 - capsuleWidth) / 2;
      var capsuleY = 204;
      var capsuleH = 64;

      var capsuleGrad = ctx.createLinearGradient(capsuleX, capsuleY, capsuleX + capsuleWidth, capsuleY + capsuleH);
      capsuleGrad.addColorStop(0, pal.from);
      capsuleGrad.addColorStop(1, pal.to);
      ctx.fillStyle = capsuleGrad;
      posterRoundRect(ctx, capsuleX, capsuleY, capsuleWidth, capsuleH, 32);
      ctx.fill();
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = 3;
      posterRoundRect(ctx, capsuleX, capsuleY, capsuleWidth, capsuleH, 32);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.text;
      ctx.font = posterFont(900, nameSize);
      ctx.fillText(nameLine, 360, capsuleY + 24);
      ctx.fillStyle = pal.sub;
      ctx.font = posterFont(700, 18);
      ctx.fillText(subLine, 360, capsuleY + 47);
      ctx.textBaseline = "alphabetic";
    } else {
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
    }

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
    var titleMeta = evalRes ? getTitleMeta(evalRes.titleId || evalRes.title) : null;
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
      userId: state.userId || "guest",
      titleText: evalRes && evalRes.title ? String(evalRes.title) : "",
      titleEmoji: titleMeta ? titleMeta.emoji : ((evalRes && evalRes.emotionTag) || "🏅"),
      titleRarity: String((titleMeta && titleMeta.rarity) || (evalRes && evalRes.rarity) || "").trim().toUpperCase(),
      beatPct: (evalRes && Number.isFinite(Number(evalRes.beatPct))) ? Math.round(Number(evalRes.beatPct)) : null,
      errorPct: (evalRes && Number.isFinite(Number(evalRes.errorPct))) ? Number(evalRes.errorPct) : null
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
      dom.btnOpenCart.addEventListener("click", function () {
        navigateToAppPage("cart.html");
      });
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

  function createGotoPayButton(snap, res, labelText) {
    var btn = el("button", "btn-primary result-goto-pay-btn", labelText || "💳 去付款（演示商城）");
    btn.type = "button";
    btn.id = "btn-result-goto-pay";
    btn.addEventListener("click", function () {
      navigateToGuessPay(snap, res);
    });
    return btn;
  }
  /* ==========================================================================
     3-Box Shell Game, Lid-Pop Burst, Confetti & Blind-Box Web Audio SFX
     ========================================================================== */

  var SHELL_GAME_ROUTINES = [
    {
      startSlot: 0,
      swaps: [[0, 1], [1, 2], [0, 2], [0, 1], [2, 1], [0, 2], [1, 0], [2, 0], [1, 2]],
      swapMs: 98
    },
    {
      startSlot: 1,
      swaps: [[1, 2], [0, 2], [0, 1], [2, 1], [0, 2], [1, 0], [2, 1], [0, 2], [0, 1]],
      swapMs: 94
    },
    {
      startSlot: 2,
      swaps: [[2, 0], [0, 1], [1, 2], [2, 0], [1, 0], [0, 2], [2, 1], [0, 1], [2, 0]],
      swapMs: 96
    }
  ];

  function playGiftBoxSound(kind) {
    if (state.soundMuted) {
      return false;
    }
    var ctx = getHiddenAudioContext();
    if (!ctx || typeof ctx.createGain !== "function" || typeof ctx.createOscillator !== "function") {
      return false;
    }
    try {
      var now = (typeof ctx.currentTime === "number" ? ctx.currentTime : 0) + 0.005;
      var master = ctx.createGain();
      master.gain.setValueAtTime(0.24, now);
      var out = master;
      if (typeof ctx.createDynamicsCompressor === "function") {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, now);
        comp.knee.setValueAtTime(16, now);
        comp.ratio.setValueAtTime(5, now);
        comp.attack.setValueAtTime(0.004, now);
        comp.release.setValueAtTime(0.14, now);
        master.connect(comp);
        out = comp;
      }
      out.connect(ctx.destination);

      var tone = function (freq, offset, dur, type, peak, endFreq) {
        var t0 = now + offset;
        var t1 = t0 + dur;
        var osc = ctx.createOscillator();
        var env = ctx.createGain();
        osc.type = type || "triangle";
        osc.frequency.setValueAtTime(Math.max(20, freq), t0);
        if (endFreq && endFreq > 0) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t1);
        }
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peak, t0 + 0.008);
        env.gain.exponentialRampToValueAtTime(0.0006, t1);
        osc.connect(env);
        env.connect(master);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      };

      var noiseSweep = function (offset, dur, f0, f1, peak) {
        var buf = getHiddenNoiseBuffer(ctx);
        if (!buf || typeof ctx.createBufferSource !== "function" || typeof ctx.createBiquadFilter !== "function") {
          return;
        }
        var t0 = now + offset;
        var t1 = t0 + dur;
        var src = ctx.createBufferSource();
        src.buffer = buf;
        var flt = ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.Q.setValueAtTime(2.2, t0);
        flt.frequency.setValueAtTime(Math.max(40, f0), t0);
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t1);
        var env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, t0);
        env.gain.linearRampToValueAtTime(peak, t0 + dur * 0.35);
        env.gain.exponentialRampToValueAtTime(0.0001, t1);
        src.connect(flt);
        flt.connect(env);
        env.connect(master);
        src.start(t0);
        src.stop(t1 + 0.02);
      };

      if (kind === "orb_drop") {
        tone(1046.5, 0, 0.14, "sine", 0.14, 1318.51);
        tone(1567.98, 0.09, 0.24, "triangle", 0.15);
      } else if (kind === "shuffle_tick") {
        noiseSweep(0, 0.048, 680, 1450, 0.07);
      } else if (kind === "ready") {
        tone(1318.51, 0, 0.18, "sine", 0.12);
        tone(1760.0, 0.075, 0.2, "sine", 0.13);
      } else if (kind === "lid_pop") {
        tone(220.0, 0, 0.11, "sine", 0.18, 640.0);
        noiseSweep(0.01, 0.2, 1200, 4200, 0.09);
      } else if (kind === "win") {
        var winNotes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        for (var w = 0; w < winNotes.length; w += 1) {
          tone(winNotes[w], w * 0.06, 0.56, "triangle", 0.12);
        }
        tone(523.25, 0.26, 0.85, "sine", 0.06);
        tone(783.99, 0.26, 0.85, "sine", 0.06);
        tone(987.77, 0.26, 0.85, "sine", 0.06);
        tone(2093.0, 0.34, 0.45, "sine", 0.09);
      } else if (kind === "consolation") {
        tone(440.0, 0, 0.16, "triangle", 0.11, 415.3);
        tone(329.63, 0.15, 0.28, "sine", 0.1, 293.66);
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  function pickNextShellRoutineIndex() {
    if (!Array.isArray(state.giftRoutineBag) || state.giftRoutineBag.length === 0) {
      var bag = [0, 1, 2];
      for (var i = bag.length - 1; i > 0; i -= 1) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = bag[i];
        bag[i] = bag[j];
        bag[j] = tmp;
      }
      if (bag.length > 1 && bag[bag.length - 1] === state.lastShellRoutineIdx) {
        var swapIdx = 0;
        var t = bag[bag.length - 1];
        bag[bag.length - 1] = bag[swapIdx];
        bag[swapIdx] = t;
      }
      state.giftRoutineBag = bag;
    }
    var picked = state.giftRoutineBag.pop();
    state.lastShellRoutineIdx = picked;
    return picked;
  }

  function getShellSlotStep() {
    var arena = dom.giftShellArena;
    var w = 0;
    if (arena) {
      w = Number(arena.clientWidth) || 0;
      if (!w && typeof arena.getBoundingClientRect === "function") {
        w = Number(arena.getBoundingClientRect().width) || 0;
      }
    }
    if (!w) {
      w = 320;
    }
    return Math.max(76, Math.min(108, Math.round(w * 0.31)));
  }

  function setShellBoxTransform(boxEl, x, y, scale, zIndex) {
    if (!boxEl || !boxEl.style) return;
    boxEl.style.transform = "translate3d(" + x.toFixed(1) + "px, " + y.toFixed(1) + "px, 0) scale(" + scale.toFixed(3) + ")";
    if (zIndex !== undefined) {
      boxEl.style.zIndex = String(zIndex);
    }
  }

  function resetShellBoxesToResting(slotStep, disabled, isExhausted) {
    var boxes = Array.isArray(dom.giftShellBoxes) ? dom.giftShellBoxes : [];
    var step = slotStep || getShellSlotStep();
    var slotXs = [-step, 0, step];
    for (var i = 0; i < boxes.length; i += 1) {
      var box = boxes[i];
      if (!box) continue;
      if (box.classList) {
        box.classList.remove("is-showcase-target", "is-shuffling", "is-ready", "is-orb-target", "is-opening-shake", "is-lid-popped", "is-dimmed", "is-exhausted");
        if (isExhausted) {
          box.classList.add("is-exhausted");
        }
      }
      if (box.style) {
        box.style.transition = "";
      }
      box.disabled = Boolean(disabled);
      setShellBoxTransform(box, slotXs[i] || 0, 0, 1, 2);
    }
    if (dom.giftMysteryOrb) {
      if (dom.giftMysteryOrb.classList) {
        dom.giftMysteryOrb.classList.remove("is-showcase-hover");
      }
      if (dom.giftMysteryOrb.style) {
        dom.giftMysteryOrb.style.opacity = "0";
        dom.giftMysteryOrb.style.transform = "translate3d(0px, -60px, 0) scale(0.9)";
      }
    }
    if (dom.giftBurstGlow && dom.giftBurstGlow.classList) {
      dom.giftBurstGlow.classList.remove("is-bursting");
    }
    if (dom.giftShuffleCtaWrap && isExhausted) {
      dom.giftShuffleCtaWrap.hidden = true;
    }
  }

  function clearGiftConfettiCanvas() {
    var canvas = dom.giftConfettiCanvas;
    if (!canvas || typeof canvas.getContext !== "function") return;
    try {
      var ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    } catch (_err) {
      // Ignore canvas clear errors
    }
  }

  function stopGiftDealLockTimer() {
    if (state.giftDealTimerId !== null) {
      clearInterval(state.giftDealTimerId);
      state.giftDealTimerId = null;
    }
  }

  function formatCountdownMmSs(remainingMs) {
    var totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
    var mins = Math.floor(totalSec / 60);
    var secs = totalSec % 60;
    return (mins < 10 ? "0" : "") + mins + ":" + (secs < 10 ? "0" : "") + secs;
  }

  function startGiftDealLockTimer(timerEl) {
    stopGiftDealLockTimer();
    if (!timerEl) return;
    var key = state.activeOutfitKey || "current";
    var now = Date.now();
    if (!state.giftDealLockExpiresAt || state.giftDealLockExpiresAt <= now || state.giftDealOutfitKey !== key) {
      state.giftDealLockExpiresAt = now + 15 * 60 * 1000;
      state.giftDealOutfitKey = key;
    }
    var renderTick = function () {
      if (typeof document !== "undefined" && document.contains && !document.contains(timerEl)) {
        stopGiftDealLockTimer();
        return;
      }
      var left = state.giftDealLockExpiresAt - Date.now();
      if (left <= 0) {
        timerEl.textContent = "⏱ 本套大促锁价 00:00";
        stopGiftDealLockTimer();
        return;
      }
      timerEl.textContent = "⏱ 本套大促锁价 " + formatCountdownMmSs(left);
    };
    renderTick();
    state.giftDealTimerId = setInterval(renderTick, 1000);
  }

  function stopGiftBoxAnimations() {
    stopGiftDealLockTimer();
    state.giftAnimSeq = (state.giftAnimSeq || 0) + 1;
    if (state.giftShellRafId !== null) {
      if (typeof global.cancelAnimationFrame === "function") {
        global.cancelAnimationFrame(state.giftShellRafId);
      } else {
        clearTimeout(state.giftShellRafId);
      }
      state.giftShellRafId = null;
    }
    if (state.giftOpenTimer !== null) {
      clearTimeout(state.giftOpenTimer);
      state.giftOpenTimer = null;
    }
    if (state.giftConfettiRafId !== null) {
      if (typeof global.cancelAnimationFrame === "function") {
        global.cancelAnimationFrame(state.giftConfettiRafId);
      } else {
        clearTimeout(state.giftConfettiRafId);
      }
      state.giftConfettiRafId = null;
    }
    clearGiftConfettiCanvas();
  }

  function launchGiftConfetti(isWin) {
    if (isReducedMotionPreferred()) return;
    var canvas = dom.giftConfettiCanvas;
    var dialog = canvas && canvas.parentElement ? canvas.parentElement : null;
    if (!canvas || !dialog || typeof canvas.getContext !== "function") return;
    var rect = typeof dialog.getBoundingClientRect === "function" ? dialog.getBoundingClientRect() : null;
    var w = (rect && rect.width > 0) ? Math.round(rect.width) : 360;
    var h = (rect && rect.height > 0) ? Math.round(rect.height) : 440;
    var dpr = Math.min(Number(global.devicePixelRatio) || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";

    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var colors = isWin
      ? ["#FF2D6F", "#F6C453", "#FFE58F", "#FF7AA8", "#FFFFFF", "#7CC8FF"]
      : ["#9AD5FF", "#FFD1E1", "#FFE7A0", "#FFFFFF"];
    var count = isWin ? 64 : 32;
    var originX = w * 0.5;
    var originY = h * 0.56;
    var pieces = [];
    for (var i = 0; i < count; i += 1) {
      var ang = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8;
      var spd = (isWin ? 140 : 100) + Math.random() * (isWin ? 240 : 140);
      pieces.push({
        x: originX + (Math.random() - 0.5) * 26,
        y: originY + (Math.random() - 0.5) * 14,
        vx: Math.cos(ang) * spd * (Math.random() < 0.5 ? 1 : -1) * 0.85,
        vy: Math.sin(ang) * spd - (65 + Math.random() * 65),
        gravity: 340 + Math.random() * 140,
        size: 5 + Math.random() * 6,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 10,
        round: i % 3 === 0
      });
    }

    var startTs = (global.performance && typeof global.performance.now === "function") ? global.performance.now() : Date.now();
    var prevTs = startTs;
    var durSec = isWin ? 1.45 : 1.05;
    var animSeq = state.giftAnimSeq;
    var raf = typeof global.requestAnimationFrame === "function"
      ? global.requestAnimationFrame.bind(global)
      : function (cb) {
        return setTimeout(function () {
          cb(Date.now());
        }, 16);
      };

    var tick = function (nowTs) {
      if (animSeq !== state.giftAnimSeq) return;
      var now = typeof nowTs === "number" ? nowTs : Date.now();
      var elapsed = Math.max(0, (now - startTs) / 1000);
      var dt = Math.min(0.04, Math.max(0.001, (now - prevTs) / 1000));
      prevTs = now;
      if (elapsed >= durSec) {
        ctx.clearRect(0, 0, w, h);
        state.giftConfettiRafId = null;
        return;
      }
      var fade = elapsed > durSec * 0.65 ? Math.max(0, 1 - (elapsed - durSec * 0.65) / (durSec * 0.35)) : 1;
      ctx.clearRect(0, 0, w, h);
      for (var k = 0; k < pieces.length; k += 1) {
        var p = pieces[k];
        p.vy += p.gravity * dt;
        p.vx *= 0.985;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.rotSpeed * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = fade;
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size * 0.65, -p.size * 0.35, p.size * 1.3, p.size * 0.7);
        }
        ctx.restore();
      }
      state.giftConfettiRafId = raf(tick);
    };
    state.giftConfettiRafId = raf(tick);
  }

  function syncGiftZeroPayButton() {
    var btn = dom.btnGiftZeroPay;
    if (!btn) return;
    var pricing = state.revealedPricing;
    if (!pricing) {
      var pairNow = getEquippedOutfitPair();
      if (pairNow && Array.isArray(pairNow.items) && pairNow.items.length > 0) {
        pricing = computeOutfitPricing(pairNow);
      }
    }
    if (!pricing) {
      btn.textContent = "🛍️ 立即入手整套同款";
      return;
    }
    var promoTotal = roundUsd(pricing.promoTotalUsd);
    var ownedCoupon = findBestOwnedCouponForPromo(promoTotal);
    var preview = ownedCoupon ? computeCouponPreview(promoTotal, ownedCoupon) : { saved: 0 };
    var finalPay = roundUsd(Math.max(0.01, promoTotal - (preview && preview.saved ? preview.saved : 0)));
    if (ownedCoupon && preview && preview.saved > 0) {
      btn.textContent = "💳 用已领券入手整套（到手 " + formatUsd(finalPay) + "）";
    } else {
      btn.textContent = "🛍️ 立即入手整套同款（到手 " + formatUsd(finalPay) + "）";
    }
  }

  function prepareGiftShellShowcase() {
    var boxes = Array.isArray(dom.giftShellBoxes) ? dom.giftShellBoxes : [];
    if (boxes.length !== 3) return;
    stopGiftBoxAnimations();
    state.giftSelectedIdx = -1;

    var slotStep = getShellSlotStep();
    var slotXs = [-slotStep, 0, slotStep];
    var inactive = state.timeWindowStatus !== "active";
    var exhausted = Number(state.remainingChances) <= 0;

    if (dom.giftZeroChancesCta) {
      dom.giftZeroChancesCta.hidden = !(exhausted && !inactive);
      if (exhausted && !inactive) {
        syncGiftZeroPayButton();
      }
    }
    if (dom.giftZeroFeedback) {
      dom.giftZeroFeedback.hidden = true;
      dom.giftZeroFeedback.textContent = "";
    }

    if (inactive || exhausted) {
      resetShellBoxesToResting(slotStep, true, exhausted && !inactive);
      if (dom.giftShuffleCtaWrap) {
        dom.giftShuffleCtaWrap.hidden = true;
      }
      state.giftPhase = "idle";
      state.giftPendingRoutineIdx = -1;
      if (dom.giftBoxSubtitle) {
        dom.giftBoxSubtitle.textContent = inactive
          ? (state.timeWindowStatus === "before_start" ? "活动尚未开始，敬请期待" : "活动已结束，感谢参与")
          : "本场机会已用完，完成下方任务即可继续拆盒";
      }
      return;
    }

    var routineIdx = pickNextShellRoutineIndex();
    var routine = SHELL_GAME_ROUTINES[routineIdx] || SHELL_GAME_ROUTINES[0];
    state.giftPendingRoutineIdx = routineIdx;

    resetShellBoxesToResting(slotStep, true, false);
    var targetBox = boxes[routine.startSlot];
    if (targetBox && targetBox.classList) {
      targetBox.classList.add("is-showcase-target");
    }
    if (dom.giftMysteryOrb) {
      if (dom.giftMysteryOrb.style) {
        dom.giftMysteryOrb.style.opacity = "1";
        dom.giftMysteryOrb.style.transform = "translate3d(" + slotXs[routine.startSlot] + "px, -46px, 0) scale(1.06)";
      }
      if (dom.giftMysteryOrb.classList) {
        dom.giftMysteryOrb.classList.add("is-showcase-hover");
      }
    }

    state.giftPhase = "showcase";
    if (dom.giftShuffleCtaWrap) {
      dom.giftShuffleCtaWrap.hidden = false;
    }
    if (dom.btnStartShellShuffle) {
      dom.btnStartShellShuffle.disabled = false;
      dom.btnStartShellShuffle.textContent = "🎲 开始抽取（剩 " + state.remainingChances + " 次）";
    }
    if (dom.giftBoxSubtitle) {
      dom.giftBoxSubtitle.textContent = "✨ 神秘礼券已放入第 " + (routine.startSlot + 1) + " 个盲盒，盯紧它！点击下方开始洗牌";
    }
  }

  function beginGiftShellShuffle() {
    if (state.isDrawing || state.giftPhase !== "showcase") return;
    if (state.timeWindowStatus !== "active" || Number(state.remainingChances) <= 0) {
      prepareGiftShellShowcase();
      return;
    }
    var boxes = Array.isArray(dom.giftShellBoxes) ? dom.giftShellBoxes : [];
    if (boxes.length !== 3) return;

    if (dom.giftShuffleCtaWrap) {
      dom.giftShuffleCtaWrap.hidden = true;
    }
    stopGiftBoxAnimations();
    var animSeq = state.giftAnimSeq;
    var slotStep = getShellSlotStep();
    var slotXs = [-slotStep, 0, slotStep];

    if (isReducedMotionPreferred()) {
      resetShellBoxesToResting(slotStep, false, false);
      for (var r = 0; r < boxes.length; r += 1) {
        if (boxes[r] && boxes[r].classList) boxes[r].classList.add("is-ready");
      }
      state.giftPhase = "ready";
      playGiftBoxSound("ready");
      if (dom.giftBoxSubtitle) {
        dom.giftBoxSubtitle.textContent = "✨ 任选一个盲盒拆开（剩 " + state.remainingChances + " 次）";
      }
      return;
    }

    var routineIdx = (state.giftPendingRoutineIdx >= 0 && state.giftPendingRoutineIdx < SHELL_GAME_ROUTINES.length)
      ? state.giftPendingRoutineIdx
      : pickNextShellRoutineIndex();
    var routine = SHELL_GAME_ROUTINES[routineIdx] || SHELL_GAME_ROUTINES[0];
    var boxSlots = [0, 1, 2]; // boxSlots[boxIdx] = current visual slot (0/1/2)
    var orbMs = 360;
    var swapMs = routine.swapMs || 96;
    var totalSwaps = routine.swaps.length;
    var totalShuffleMs = totalSwaps * swapMs;
    var lastSwapSoundIdx = -1;

    for (var s = 0; s < boxes.length; s += 1) {
      if (boxes[s] && boxes[s].classList) {
        boxes[s].classList.remove("is-ready", "is-orb-target", "is-opening-shake", "is-lid-popped", "is-dimmed", "is-exhausted");
        boxes[s].classList.add("is-shuffling");
      }
      boxes[s].disabled = true;
    }
    var targetBox = boxes[routine.startSlot];
    var orbEl = dom.giftMysteryOrb;
    if (orbEl && orbEl.classList) {
      orbEl.classList.remove("is-showcase-hover");
    }
    state.giftPhase = "shuffling";
    if (dom.giftBoxSubtitle) {
      dom.giftBoxSubtitle.textContent = "✨ 礼券落盒，正在高速洗牌，盯紧它！";
    }
    playGiftBoxSound("orb_drop");

    var startTs = (global.performance && typeof global.performance.now === "function") ? global.performance.now() : Date.now();
    var raf = typeof global.requestAnimationFrame === "function"
      ? global.requestAnimationFrame.bind(global)
      : function (cb) {
        return setTimeout(function () {
          cb(Date.now());
        }, 16);
      };

    var findBoxInSlot = function (slotNum) {
      for (var bi = 0; bi < 3; bi += 1) {
        if (boxSlots[bi] === slotNum) return bi;
      }
      return slotNum;
    };

    var lidClosedDuringDrop = false;
    var tick = function (nowTs) {
      if (animSeq !== state.giftAnimSeq) return;
      var now = typeof nowTs === "number" ? nowTs : Date.now();
      var elapsed = Math.max(0, now - startTs);

      // Phase 1: Golden voucher drops smoothly from hovering showcase (-46px) into open box (-6px) and lid snaps shut
      if (elapsed < orbMs) {
        var t = Math.max(0, Math.min(1, elapsed / orbMs));
        var orbX = slotXs[routine.startSlot];
        var ease = 1 - Math.pow(1 - t, 2.2);
        var orbY = -46 + ease * 40;
        var orbOpacity = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
        if (orbEl && orbEl.style) {
          orbEl.style.opacity = orbOpacity.toFixed(2);
          orbEl.style.transform = "translate3d(" + orbX + "px, " + orbY.toFixed(1) + "px, 0) scale(" + (1.06 - 0.22 * ease).toFixed(2) + ")";
        }
        if (t >= 0.62 && !lidClosedDuringDrop) {
          lidClosedDuringDrop = true;
          if (targetBox && targetBox.classList) {
            targetBox.classList.remove("is-showcase-target");
          }
        }
        state.giftShellRafId = raf(tick);
        return;
      }

      if (orbEl && orbEl.style) {
        orbEl.style.opacity = "0";
      }
      if (targetBox && targetBox.classList) {
        targetBox.classList.remove("is-showcase-target", "is-orb-target");
      }

      // Phase 2: Blazing-fast 9-swap arc crossing Shell Game
      var shElapsed = elapsed - orbMs;
      if (shElapsed < totalShuffleMs) {
        var swapIdx = Math.min(totalSwaps - 1, Math.floor(shElapsed / swapMs));
        var localT = (shElapsed - swapIdx * swapMs) / swapMs;
        var easeT = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, localT)));

        if (swapIdx > lastSwapSoundIdx) {
          lastSwapSoundIdx = swapIdx;
          if (swapIdx % 2 === 0) {
            playGiftBoxSound("shuffle_tick");
          }
        }

        // Compute deterministic box slots right before swapIdx
        var preSlots = [0, 1, 2];
        for (var k = 0; k < swapIdx; k += 1) {
          var prevPair = routine.swaps[k];
          for (var pbi = 0; pbi < 3; pbi += 1) {
            if (preSlots[pbi] === prevPair[0]) preSlots[pbi] = prevPair[1];
            else if (preSlots[pbi] === prevPair[1]) preSlots[pbi] = prevPair[0];
          }
        }
        var activePair = routine.swaps[swapIdx];
        var slotA = activePair[0];
        var slotB = activePair[1];
        var boxA = 0;
        var boxB = 1;
        for (var f = 0; f < 3; f += 1) {
          if (preSlots[f] === slotA) boxA = f;
          if (preSlots[f] === slotB) boxB = f;
        }
        var boxC = 3 - boxA - boxB;
        var arcPeak = Math.sin(Math.PI * Math.max(0, Math.min(1, localT)));

        var xA = slotXs[slotA] + (slotXs[slotB] - slotXs[slotA]) * easeT;
        var yA = arcPeak * 26;
        var xB = slotXs[slotB] + (slotXs[slotA] - slotXs[slotB]) * easeT;
        var yB = -arcPeak * 26;

        setShellBoxTransform(boxes[boxA], xA, yA, 1 + arcPeak * 0.09, 4);
        setShellBoxTransform(boxes[boxB], xB, yB, 1 - arcPeak * 0.1, 1);
        setShellBoxTransform(boxes[boxC], slotXs[preSlots[boxC]], 0, 1, 2);

        state.giftShellRafId = raf(tick);
        return;
      }

      // Phase 3: Settle all 3 boxes cleanly and enable clicking
      for (var n = 0; n < totalSwaps; n += 1) {
        var pairEnd = routine.swaps[n];
        var idx1 = findBoxInSlot(pairEnd[0]);
        var idx2 = findBoxInSlot(pairEnd[1]);
        var tmpSlot = boxSlots[idx1];
        boxSlots[idx1] = boxSlots[idx2];
        boxSlots[idx2] = tmpSlot;
      }
      for (var m = 0; m < 3; m += 1) {
        var b = boxes[m];
        if (!b) continue;
        if (b.classList) {
          b.classList.remove("is-showcase-target", "is-shuffling", "is-orb-target");
          b.classList.add("is-ready");
        }
        b.disabled = false;
        setShellBoxTransform(b, slotXs[boxSlots[m]], 0, 1, 2);
      }
      state.giftShellRafId = null;
      state.giftPhase = "ready";
      playGiftBoxSound("ready");
      if (dom.giftBoxSubtitle) {
        dom.giftBoxSubtitle.textContent = "✨ 盲盒已洗好，快点选一个拆开！（剩 " + state.remainingChances + " 次）";
      }
    };

    state.giftShellRafId = raf(tick);
  }

  function restartGiftBoxShellRound() {
    if (state.isDrawing) return;
    if (state.remainingChances <= 0 || state.timeWindowStatus !== "active") {
      renderGiftModal();
      return;
    }
    state.lastDrawResult = null;
    state.drawError = null;
    state.reconcileMessage = null;
    if (dom.drawResultContainer) {
      dom.drawResultContainer.hidden = true;
      clearChildren(dom.drawResultContainer);
    }
    if (dom.giftBoxStage) {
      dom.giftBoxStage.hidden = false;
    }
    renderGiftErrorRegion();
    prepareGiftShellShowcase();
  }

  function handleShellBoxClick(boxIdx) {
    if (state.isDrawing || state.giftPhase !== "ready") return;
    if (state.timeWindowStatus !== "active" || state.remainingChances <= 0) {
      renderGiftModal();
      renderStatusBanners();
      return;
    }

    var boxes = Array.isArray(dom.giftShellBoxes) ? dom.giftShellBoxes : [];
    var chosen = boxes[boxIdx] || boxes[0];
    state.isDrawing = true;
    state.giftPhase = "opening";
    state.giftSelectedIdx = boxIdx;
    state.drawError = null;
    state.reconcileMessage = null;
    state.bannerDismissed = false;
    var animSeq = state.giftAnimSeq;

    for (var i = 0; i < boxes.length; i += 1) {
      var bx = boxes[i];
      if (!bx) continue;
      bx.disabled = true;
      if (bx.classList) {
        bx.classList.remove("is-ready");
        if (i !== boxIdx) {
          bx.classList.add("is-dimmed");
        }
      }
    }
    if (chosen && chosen.style) {
      chosen.style.transition = "transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)";
      setShellBoxTransform(chosen, 0, 4, 1.22, 5);
    }
    if (dom.giftBoxSubtitle) {
      dom.giftBoxSubtitle.textContent = "正在拆开你选中的盲盒...";
    }
    state.giftOpenTimer = setTimeout(function () {
      state.giftOpenTimer = null;
      if (animSeq !== state.giftAnimSeq) return;
      if (chosen && chosen.classList) {
        chosen.classList.add("is-opening-shake");
      }
    }, 160);
    renderGiftErrorRegion();
    renderStatusBanners();

    Promise.all([
      root.DataService.draw(state.userId),
      delayMs(520)
    ]).then(function (results) {
      if (animSeq !== state.giftAnimSeq) return;
      if (state.giftOpenTimer !== null) {
        clearTimeout(state.giftOpenTimer);
        state.giftOpenTimer = null;
      }
      var res = results[0];

      if (res && res.ok) {
        var isWon = Boolean(res.won);
        if (chosen && chosen.classList) {
          chosen.classList.remove("is-opening-shake");
          chosen.classList.add("is-lid-popped");
        }
        playGiftBoxSound("lid_pop");
        if (isWon) {
          if (dom.giftBurstGlow && dom.giftBurstGlow.classList) {
            dom.giftBurstGlow.classList.remove("is-bursting");
            void dom.giftBurstGlow.offsetWidth;
            dom.giftBurstGlow.classList.add("is-bursting");
          }
          launchGiftConfetti(true);
        }

        state.giftOpenTimer = setTimeout(function () {
          state.giftOpenTimer = null;
          if (animSeq !== state.giftAnimSeq) return;
          state.isDrawing = false;
          state.giftPhase = "revealed";
          state.remainingChances = Math.max(0, Number(res.remaining_chances || 0));

          if (res.won && res.prize_id && state.activity && Array.isArray(state.activity.tiers)) {
            for (var tIdx = 0; tIdx < state.activity.tiers.length; tIdx += 1) {
              var tier = state.activity.tiers[tIdx];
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

          playGiftBoxSound(res.won ? "win" : "consolation");
          renderCornerMeta();
          renderGiftModal();
          renderStatusBanners();
          if (dom.poolModal && !dom.poolModal.hidden) {
            renderPoolModal();
          }
        }, 260);
        return;
      }

      state.isDrawing = false;
      state.giftPhase = "idle";
      resetShellBoxesToResting(getShellSlotStep(), false, false);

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

      state.drawError = (res && res.message) || "网络开小差了，请重试（不会误扣次数或虚报中奖）";
      prepareGiftShellShowcase();
      renderGiftModal();
      renderStatusBanners();
    }).catch(function () {
      if (animSeq !== state.giftAnimSeq) return;
      if (state.giftOpenTimer !== null) {
        clearTimeout(state.giftOpenTimer);
        state.giftOpenTimer = null;
      }
      state.isDrawing = false;
      state.giftPhase = "idle";
      state.drawError = "网络开小差了，请重试（不会误扣次数或虚报中奖）";
      prepareGiftShellShowcase();
      renderGiftModal();
      renderStatusBanners();
    });
  }

  function buildResultDealCard(opts) {
    var pricing = opts && opts.pricing ? opts.pricing : null;
    var items = opts && Array.isArray(opts.items) ? opts.items.filter(Boolean) : [];
    var activeCoupon = opts && opts.activeCoupon ? opts.activeCoupon : null;
    var winTier = opts && opts.winTier ? opts.winTier : null;
    var isWin = Boolean(opts && opts.isWin);

    var origTotal = pricing ? roundUsd(pricing.origTotalUsd) : 0;
    var promoTotal = pricing ? roundUsd(pricing.promoTotalUsd) : 0;
    var couponPreview = activeCoupon
      ? computeCouponPreview(promoTotal, activeCoupon)
      : { saved: 0, note: "", eligible: false, value: 0, minSpend: 0 };
    var finalPay = roundUsd(Math.max(0, promoTotal - couponPreview.saved));
    var totalSaved = roundUsd(Math.max(0, origTotal - finalPay));

    var dealCard = el("div", "result-deal-card");
    var header = el("div", "result-deal-header");
    header.appendChild(el("span", "result-deal-title", "🛍️ 本套同款直降清单"));
    var timerEl = el("span", "deal-lock-timer", "⏱ 本套大促锁价 15:00");
    header.appendChild(timerEl);
    dealCard.appendChild(header);

    if (items.length > 0) {
      var listEl = el("ul", "result-deal-items");
      for (var i = 0; i < items.length; i += 1) {
        var it = items[i];
        var li = el("li", "result-deal-item");
        var thumbWrap = el("div", "result-deal-thumb");
        var thumbEl = buildGarmentThumbElement(it);
        if (thumbEl) {
          thumbWrap.appendChild(thumbEl);
        }
        li.appendChild(thumbWrap);
        var info = el("div", "result-deal-item-info");
        info.appendChild(el("div", "result-deal-item-name", it.nameZh || it.itemId || "精选单品"));
        var prices = el("div", "result-deal-item-prices");
        prices.appendChild(el("span", "price-orig-strike", formatUsd(it.origPriceUsd)));
        prices.appendChild(el("span", "price-promo-now", formatUsd(it.priceUsd)));
        info.appendChild(prices);
        li.appendChild(info);
        listEl.appendChild(li);
      }
      dealCard.appendChild(listEl);
    }

    var priceBar = el("div", "result-deal-price-bar");
    var finalWrap = el("div", "deal-final-price-wrap");
    finalWrap.appendChild(el("span", "deal-final-label", couponPreview.saved > 0 ? "叠券到手" : "大促到手"));
    finalWrap.appendChild(el("strong", "deal-final-amount", formatUsd(finalPay)));
    if (origTotal > finalPay) {
      finalWrap.appendChild(el("span", "deal-orig-strike", "原价 " + formatUsd(origTotal)));
    }
    priceBar.appendChild(finalWrap);

    if (totalSaved > 0) {
      var pillText = "共省 " + formatUsd(totalSaved);
      if (origTotal > 0 && finalPay < origTotal) {
        var fold = Math.max(0.1, Math.min(9.9, (finalPay / origTotal) * 10));
        pillText += " · 享 " + fold.toFixed(1) + " 折";
      }
      priceBar.appendChild(el("span", "deal-save-pill", pillText));
    }
    dealCard.appendChild(priceBar);

    if (isWin && activeCoupon && !couponPreview.eligible && couponPreview.minSpend > promoTotal) {
      var gapUsd = roundUsd(couponPreview.minSpend - promoTotal);
      dealCard.appendChild(el(
        "div",
        "result-deal-tip is-gap",
        "💡 本券满 " + formatUsd(couponPreview.minSpend) + " 减 " + formatUsd(couponPreview.value) +
        "，再凑 " + formatUsd(gapUsd) + " 即可立减（可换高价单品或去购物车凑单）"
      ));
    } else if (!isWin && activeCoupon && couponPreview.eligible && couponPreview.saved > 0) {
      dealCard.appendChild(el(
        "div",
        "result-deal-tip is-owned",
        "✨ 已自动匹配账户已领券「" + activeCoupon.name + "」，下单再减 " + formatUsd(couponPreview.saved)
      ));
    } else if (isWin && winTier && winTier.reward && String(winTier.reward.type || "").toLowerCase() === "free_shipping") {
      dealCard.appendChild(el(
        "div",
        "result-deal-tip is-owned",
        "✨ 已附加本场免邮权益，本套下单免运费直发"
      ));
    }

    startGiftDealLockTimer(timerEl);
    return {
      cardEl: dealCard,
      finalPay: finalPay,
      totalSaved: totalSaved,
      couponPreview: couponPreview
    };
  }

  function createResultSocialBar(cardEl, shareText, feedbackEl, snap) {
    var bar = el("div", "result-social-bar");

    var posterBtn = el("button", "result-social-btn", "📸 海报");
    posterBtn.type = "button";
    posterBtn.id = "btn-result-poster";
    posterBtn.addEventListener("click", function () {
      openPosterModal(snap);
    });
    bar.appendChild(posterBtn);

    var inviteBtn = el("button", "result-social-btn", "🔗 邀请");
    inviteBtn.type = "button";
    inviteBtn.id = "btn-result-invite";
    inviteBtn.addEventListener("click", function () {
      copyInviteLinkWithFeedback(feedbackEl, cardEl);
    });
    bar.appendChild(inviteBtn);

    var plazaBtn = el("button", "result-social-btn", "🏆 投稿");
    plazaBtn.type = "button";
    plazaBtn.id = "btn-result-plaza";
    plazaBtn.addEventListener("click", function () {
      navigateToPlaza(snap);
    });
    bar.appendChild(plazaBtn);

    var copyBtn = el("button", "result-social-btn", "📋 战绩");
    copyBtn.type = "button";
    copyBtn.id = "btn-share-result";
    copyBtn.addEventListener("click", function () {
      copyShareSummary(shareText, feedbackEl, cardEl);
    });
    bar.appendChild(copyBtn);

    return bar;
  }

  function renderGiftModalResultCard() {
    var host = dom.drawResultContainer;
    if (!host) return;
    clearChildren(host);
    stopGiftDealLockTimer();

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
    var pairNow = getEquippedOutfitPair();
    var checkoutItems = pricing && Array.isArray(pricing.items) && pricing.items.length > 0
      ? pricing.items
      : (pairNow.items || []);
    var isExhaustedAfterDraw = Number(state.remainingChances) <= 0;

    if (res.won) {
      var tier = findTierByPrizeId(res.prize_id);
      var locale = state.activity ? state.activity.default_locale : "zh";
      var prizeName = (res.prize_name && String(res.prize_name).trim())
        ? String(res.prize_name).trim()
        : (root.H5ConfigAdapter ? root.H5ConfigAdapter.resolveTierName(tier, locale) : "大促优惠券");

      var rewardInfo = formatCouponRewardDisplay(tier, prizeName);
      var winCouponObj = (tier && tier.reward && String(tier.reward.type || "").toLowerCase() === "coupon")
        ? { id: res.prize_id, name: prizeName, reward: tier.reward, rewardInfo: rewardInfo }
        : null;
      var couponCard = el("div", "coupon-card draw-result-card is-win");

      couponCard.appendChild(el("span", "coupon-badge", "礼盒开启 · 恭喜中奖"));
      couponCard.appendChild(el("div", "modal-title", prizeName));
      couponCard.appendChild(el("div", "coupon-face-value", rewardInfo.faceValue));
      couponCard.appendChild(el("div", "coupon-ticket-divider"));
      couponCard.appendChild(el("div", "coupon-rule", rewardInfo.ruleText));

      var winDeal = buildResultDealCard({
        pricing: pricing,
        items: checkoutItems,
        activeCoupon: winCouponObj,
        winTier: tier,
        isWin: true
      });
      couponCard.appendChild(winDeal.cardEl);

      var buyNowLabel = winDeal.couponPreview.saved > 0
        ? ("🛍️ 立即用券入手整套（到手 " + formatUsd(winDeal.finalPay) + "）")
        : ("🛍️ 立即入手整套同款（到手 " + formatUsd(winDeal.finalPay) + "）");
      couponCard.appendChild(createGotoPayButton(snap, res, buyNowLabel));

      var winSecondaryRow = el("div", "result-secondary-row");
      if (!isExhaustedAfterDraw && state.timeWindowStatus === "active") {
        var winAgainBtn = el("button", "btn-secondary btn-draw-again-highlight", "🎁 再拆一次（剩 " + state.remainingChances + " 次）");
        winAgainBtn.type = "button";
        winAgainBtn.id = "btn-gift-draw-again";
        winAgainBtn.addEventListener("click", restartGiftBoxShellRound);
        winSecondaryRow.appendChild(winAgainBtn);
      }
      var winBtn = el("button", "btn-secondary", "👗 收下并再搭一套");
      winBtn.type = "button";
      winBtn.addEventListener("click", function () {
        closeGiftModal(true);
      });
      winSecondaryRow.appendChild(winBtn);
      couponCard.appendChild(winSecondaryRow);

      var winFeedbackEl = el("div", "share-feedback-note");
      winFeedbackEl.id = "share-feedback-note";
      winFeedbackEl.hidden = true;
      couponCard.appendChild(createResultSocialBar(couponCard, buildShareSummaryText(snap, prizeName), winFeedbackEl, snap));
      couponCard.appendChild(winFeedbackEl);

      if (isExhaustedAfterDraw) {
        var winZeroCta = el("div", "gift-zero-chances-cta");
        winZeroCta.appendChild(el("div", "gift-zero-title", "本场机会已用完，完成任一小任务立得 +1 次拆盒机会"));
        var winZeroRow = el("div", "gift-zero-actions");
        var winZeroInvite = el("button", "btn-secondary", "🔗 复制邀请链 (+1次)");
        winZeroInvite.type = "button";
        winZeroInvite.addEventListener("click", function () {
          copyInviteLinkWithFeedback(winFeedbackEl, couponCard);
        });
        var winZeroPlaza = el("button", "btn-primary", "🏆 投稿穿搭榜 (+1次)");
        winZeroPlaza.type = "button";
        winZeroPlaza.addEventListener("click", function () {
          navigateToPlaza(snap);
        });
        winZeroRow.appendChild(winZeroInvite);
        winZeroRow.appendChild(winZeroPlaza);
        winZeroCta.appendChild(winZeroRow);
        couponCard.appendChild(winZeroCta);
      }

      host.appendChild(couponCard);
      host.hidden = false;
      return;
    }

    // Consolation / Miss card (CX-E05) — unmistakable non-win state + conversion deal card
    var ownedCoupon = pricing ? findBestOwnedCouponForPromo(pricing.promoTotalUsd) : null;
    var consCard = el("div", "consolation-card draw-result-card is-miss");
    consCard.appendChild(el("span", "coupon-badge is-miss", "本次未中加码券"));
    consCard.appendChild(el("div", "miss-result-headline", "差一点点！本次未开出加码券"));
    consCard.appendChild(el("div", "miss-result-sub", "礼盒虽空但眼光超棒，当前搭配已锁定大促直降价："));

    var missDeal = buildResultDealCard({
      pricing: pricing,
      items: checkoutItems,
      activeCoupon: ownedCoupon,
      winTier: null,
      isWin: false
    });
    consCard.appendChild(missDeal.cardEl);

    var missBuyLabel = (ownedCoupon && missDeal.couponPreview.saved > 0)
      ? ("💳 用已领券入手整套（到手 " + formatUsd(missDeal.finalPay) + "）")
      : ("🛍️ 趁大促直省 " + formatUsd(missDeal.totalSaved) + " · 入手整套（" + formatUsd(missDeal.finalPay) + "）");
    consCard.appendChild(createGotoPayButton(snap, res, missBuyLabel));

    var missSecondaryRow = el("div", "result-secondary-row");
    if (!isExhaustedAfterDraw && state.timeWindowStatus === "active") {
      var missAgainBtn = el("button", "btn-secondary btn-draw-again-highlight", "🎁 再拆一次冲加码券（剩 " + state.remainingChances + " 次）");
      missAgainBtn.type = "button";
      missAgainBtn.id = "btn-gift-draw-again";
      missAgainBtn.addEventListener("click", restartGiftBoxShellRound);
      missSecondaryRow.appendChild(missAgainBtn);
    }
    var retryBtn = el("button", "btn-secondary", "👗 再搭一套试试");
    retryBtn.type = "button";
    retryBtn.addEventListener("click", function () {
      closeGiftModal(true);
    });
    missSecondaryRow.appendChild(retryBtn);
    consCard.appendChild(missSecondaryRow);

    var missFeedbackEl = el("div", "share-feedback-note");
    missFeedbackEl.id = "share-feedback-note";
    missFeedbackEl.hidden = true;
    consCard.appendChild(createResultSocialBar(consCard, buildShareSummaryText(snap, null), missFeedbackEl, snap));
    consCard.appendChild(missFeedbackEl);

    if (isExhaustedAfterDraw) {
      var missZeroCta = el("div", "gift-zero-chances-cta");
      missZeroCta.appendChild(el("div", "gift-zero-title", "本场机会已用完，完成任一小任务立得 +1 次拆盒机会"));
      var missZeroRow = el("div", "gift-zero-actions");
      var missZeroInvite = el("button", "btn-secondary", "🔗 复制邀请链 (+1次)");
      missZeroInvite.type = "button";
      missZeroInvite.addEventListener("click", function () {
        copyInviteLinkWithFeedback(missFeedbackEl, consCard);
      });
      var missZeroPlaza = el("button", "btn-primary", "🏆 投稿穿搭榜 (+1次)");
      missZeroPlaza.type = "button";
      missZeroPlaza.addEventListener("click", function () {
        navigateToPlaza(snap);
      });
      missZeroRow.appendChild(missZeroInvite);
      missZeroRow.appendChild(missZeroPlaza);
      missZeroCta.appendChild(missZeroRow);
      consCard.appendChild(missZeroCta);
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
      if (dom.giftTitleShowcase) {
        dom.giftTitleShowcase.hidden = true;
        dom.giftTitleShowcase.classList.remove("is-stamped");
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

    var inactive = state.timeWindowStatus !== "active";
    var exhausted = Number(state.remainingChances) <= 0;
    if (!hasResult && dom.giftZeroChancesCta) {
      dom.giftZeroChancesCta.hidden = !(exhausted && !inactive);
      if (exhausted && !inactive) {
        syncGiftZeroPayButton();
      }
    }
    if (!hasResult && state.giftPhase === "showcase" && dom.btnStartShellShuffle) {
      dom.btnStartShellShuffle.textContent = "🎲 开始抽取（剩 " + state.remainingChances + " 次）";
    }
    if (!hasResult && !state.isDrawing && state.giftPhase !== "showcase" && state.giftPhase !== "shuffling" && state.giftPhase !== "ready") {
      resetShellBoxesToResting(getShellSlotStep(), inactive || exhausted, exhausted && !inactive);
      if (dom.giftShuffleCtaWrap) {
        dom.giftShuffleCtaWrap.hidden = true;
      }
      if (dom.giftBoxSubtitle) {
        if (inactive) {
          dom.giftBoxSubtitle.textContent = state.timeWindowStatus === "before_start"
            ? "活动尚未开始，敬请期待"
            : "活动已结束，感谢参与";
        } else if (exhausted) {
          dom.giftBoxSubtitle.textContent = "本场机会已用完，完成下方任务即可继续拆盒";
        } else {
          dom.giftBoxSubtitle.textContent = "✨ 任选一个盲盒拆开（剩 " + state.remainingChances + " 次）";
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
    var guessVal = dom.guessSlider ? Number(dom.guessSlider.value) : pricing.origTotalUsd;
    var hiddenRule = findHiddenSetRule(
      state.mannequinGender,
      pair.top ? pair.top.itemId : (pair.dress ? pair.dress.itemId : null),
      pair.bottom ? pair.bottom.itemId : null
    );
    var collBefore = ensureTitleCollection();
    var evalRes = root.H5ConfigAdapter.evaluateGuess(guessVal, pricing.origTotalUsd, pricing.promoTotalUsd, {
      hasHiddenSet: Boolean(hiddenRule),
      prevGoodStreak: Math.max(0, Number(collBefore.goodStreak || 0))
    });
    var outfitItems = Array.isArray(pricing.items) ? pricing.items : [];
    if (outfitItems.length === 1) {
      evalRes = buildLocalSingleEvaluation(evalRes, pricing, outfitItems[0], state.mannequinGender);
    }

    var unlockInfo = recordGuessTitleOutcome(evalRes);

    state.guessRevealed = true;
    state.guessEvaluation = evalRes;
    state.revealedPricing = pricing;
    state.lastDrawResult = null;
    state.drawError = null;
    state.reconcileMessage = null;
    state.bannerDismissed = false;
    state.giftPhase = "idle";

    dom.giftBoxModal.hidden = false;
    renderGiftModal();
    renderGiftTitleShowcase(evalRes, unlockInfo);
    renderTitleCapsule();
    renderStatusBanners();
    prepareGiftShellShowcase();

    playTitleRevealSound(evalRes.rarity, unlockInfo.isNew);
    if (unlockInfo.isNew || String(evalRes.rarity || "").toUpperCase() === "SSR") {
      showTitleAwardOverlay(evalRes, unlockInfo);
    }
    maybeClaimTitleMilestone();

    if (dom.btnCloseGiftModal && typeof dom.btnCloseGiftModal.focus === "function") {
      dom.btnCloseGiftModal.focus();
    }
  }

  function closeGiftModal(clearResult) {
    if (!dom.giftBoxModal || state.isDrawing) return;
    stopGiftBoxAnimations();
    hideTitleAwardOverlay();
    state.giftPhase = "idle";
    dom.giftBoxModal.hidden = true;
    if (clearResult) {
      state.lastDrawResult = null;
      state.giftDealLockExpiresAt = 0;
      state.giftDealOutfitKey = "";
    }
    state.drawError = null;
    state.reconcileMessage = null;
    renderStatusBanners();
    var returnTo = lastFocusedBeforeGiftModal;
    lastFocusedBeforeGiftModal = null;
    restoreModalFocus(returnTo);
  }

  function handleDrawClick() {
    if (state.giftPhase === "showcase") {
      beginGiftShellShuffle();
    } else if (state.giftPhase === "ready") {
      handleShellBoxClick(1);
    } else if (state.giftPhase === "idle") {
      prepareGiftShellShowcase();
    }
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

      var li = el("li", "win-history-item" + (entry.used ? " is-used" : ""));
      var topRow = el("div", "win-history-top");
      topRow.appendChild(el("span", null, prizeName));
      topRow.appendChild(el("span", "win-history-value", rewardInfo.faceValue));
      li.appendChild(topRow);

      var metaRow = el("div", "win-history-meta");
      metaRow.appendChild(el("span", null, rewardInfo.ruleText));
      if (timeText) {
        metaRow.appendChild(el("span", null, timeText));
      }
      if (entry.used) {
        metaRow.appendChild(el("span", "win-history-used-pill", "已使用"));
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
      tryApplyPendingRecommendOutfit(false);
      tryRestoreSessionOutfit(false);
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
      var currentGender = state.mannequinGender === "male" ? "male" : "female";
      var otherGender = currentGender === "male" ? "female" : "male";
      loadAndApplyWardrobe(currentGender).then(function () {
        loadAndApplyWardrobe(otherGender);
      });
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

    // 低车确认卡片：仅「确认」可关；点遮罩不关（裁决 D8），遮罩自身阻断底层交互
    if (dom.btnLowCartConfirm) {
      dom.btnLowCartConfirm.addEventListener("click", function () {
        closeLowCartCard();
      });
    }

    if (Array.isArray(dom.giftShellBoxes)) {
      dom.giftShellBoxes.forEach(function (boxEl, idx) {
        if (!boxEl) return;
        boxEl.addEventListener("click", function () {
          handleShellBoxClick(idx);
        });
      });
    }
    if (dom.btnStartShellShuffle) {
      dom.btnStartShellShuffle.addEventListener("click", beginGiftShellShuffle);
    }
    if (dom.btnGiftZeroPay) {
      dom.btnGiftZeroPay.addEventListener("click", function () {
        var pricing = state.revealedPricing;
        if (!pricing) {
          var pairNow = getEquippedOutfitPair();
          if (pairNow && Array.isArray(pairNow.items) && pairNow.items.length > 0) {
            pricing = computeOutfitPricing(pairNow);
          }
        }
        var ownedCoupon = pricing ? findBestOwnedCouponForPromo(roundUsd(pricing.promoTotalUsd)) : null;
        var couponRes = ownedCoupon && ownedCoupon.id ? { won: true, prize_id: ownedCoupon.id } : null;
        navigateToGuessPay({ pricing: pricing }, couponRes);
      });
    }
    if (dom.btnGiftZeroInvite) {
      dom.btnGiftZeroInvite.addEventListener("click", function () {
        copyInviteLinkWithFeedback(dom.giftZeroFeedback, dom.giftZeroChancesCta);
      });
    }
    if (dom.btnGiftZeroPlaza) {
      dom.btnGiftZeroPlaza.addEventListener("click", function () {
        navigateToPlaza({
          pricing: state.revealedPricing,
          evaluation: state.guessEvaluation,
          analysis: state.stylistAnalysis || (state.guessEvaluation && state.guessEvaluation.styleTitle ? state.guessEvaluation : null)
        });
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

    if (dom.btnTitleWall) {
      dom.btnTitleWall.addEventListener("click", openTitleWallModal);
    }
    if (dom.btnCloseTitleWall) {
      dom.btnCloseTitleWall.addEventListener("click", closeTitleWallModal);
    }
    if (dom.titleWallModal) {
      dom.titleWallModal.addEventListener("click", function (e) {
        if (e.target === dom.titleWallModal) {
          closeTitleWallModal();
        }
      });
    }
    if (dom.titleWallGrid) {
      dom.titleWallGrid.addEventListener("click", handleTitleWallClick);
    }
    if (dom.btnGiftEquipTitle) {
      dom.btnGiftEquipTitle.addEventListener("click", handleGiftEquipTitleClick);
    }
    if (dom.titleAwardOverlay) {
      dom.titleAwardOverlay.addEventListener("click", hideTitleAwardOverlay);
    }

    document.addEventListener("pointerdown", unlockHiddenAudioContext, { passive: true });
    document.addEventListener("keydown", unlockHiddenAudioContext, { passive: true });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        // 全屏颁证高光：点击或 Esc 均可立即跳过
        if (state.titleAwardVisible) {
          hideTitleAwardOverlay();
          return;
        }
        // 低车确认卡片必须点「确认」关闭，Esc 不响应（裁决 D8）
        if (dom.lowCartOverlay && !dom.lowCartOverlay.hidden) {
          return;
        }
        if (gesture) {
          cleanupDragState();
        }
        if (state.titleWallOpen) {
          closeTitleWallModal();
        } else if (dom.posterModal && !dom.posterModal.hidden) {
          closePosterModal();
        } else if (dom.checkoutBackdrop && !dom.checkoutBackdrop.hidden) {
          if (!state.checkoutSubmitting) {
            closeCheckoutDrawer();
          }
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
    state.allowLowCartCardFromEntry = consumeLowCartHintFromUrl();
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

      // 新标签页默认空身女模；若携带 ?recommend= 则优先自动切性别并穿上对应同款；否则从广场返回/刷新恢复上次搭配
      var recommendIds = parseRecommendInputIds();
      if (recommendIds.length > 0) {
        var recGender = inferGenderForRecommendIds(recommendIds);
        state.pendingSessionRestore = null;
        state.suppressRestoreWardrobeFx = false;
        state.pendingRecommendEquip = { ids: recommendIds, gender: recGender };
        state.mannequinGender = recGender;
      } else {
        var savedOutfit = readSessionOutfitSnapshot();
        state.pendingRecommendEquip = null;
        state.pendingSessionRestore = savedOutfit;
        state.suppressRestoreWardrobeFx = Boolean(savedOutfit);
        state.mannequinGender = (savedOutfit && savedOutfit.gender === "male") ? "male" : "female";
      }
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
      if (root.DataService.mode === "api") {
        prefetchHiddenAudioUrl("HS_MALE_STAGE");
      }
    }

    // 称号收藏按 userId 分桶持久化，必须在 userId 就绪后读取
    reloadTitleCollectionForUser();

    bindEvents();
    if (typeof global.addEventListener === "function") {
      global.addEventListener("beforeunload", function () {
        stopWardrobePoll();
        stopHiddenUnlockFx();
        stopGiftBoxAnimations();
        if (state.hiddenUnlockTimer) {
          clearTimeout(state.hiddenUnlockTimer);
          state.hiddenUnlockTimer = null;
        }
        hideTitleAwardOverlay();
      });
    }
    setupDebugGate();
    syncBottomGuessBar();
    renderCornerMeta();
    renderHiddenCollectionBadge();
    renderTitleCapsule();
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
    openCheckoutDrawer: openCheckoutDrawer,
    closeCheckoutDrawer: closeCheckoutDrawer,
    openPosterModal: openPosterModal,
    closePosterModal: closePosterModal,
    refreshStylistAnalysis: refreshStylistAnalysisForCurrentOutfit,
    previewHiddenUnlockFx: playHiddenUnlockFx,
    playHiddenUnlockSound: playHiddenUnlockSound,
    triggerGiftShellPreview: prepareGiftShellShowcase,
    setSoundMuted: function (muted) {
      state.soundMuted = Boolean(muted);
      if (state.soundMuted) {
        stopHiddenUnlockSound();
      }
    }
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

(function (globalScope) {
  "use strict";

  var USER_ID_STORAGE_KEY = "ootd_user_id";
  var CHANCES_KEY_PREFIX = "ootd_chances_finals_";
  var CHANCES_LIMIT_KEY_PREFIX = "ootd_chances_limit_finals_";
  var API_USER_STATE_PREFIX = "ootd_api_user_finals_";
  var DAY_MS = 24 * 60 * 60 * 1000;
  var DEFAULT_TIMEOUT_MS = 8000;
  var WARDROBE_TIMEOUT_MS = 5000;
  var CART_IMPORT_TIMEOUT_MS = 20000;

  function resolveLocationObject() {
    try {
      if (typeof globalScope !== "undefined" && globalScope && globalScope.location) {
        return globalScope.location;
      }
      if (typeof location !== "undefined" && location) {
        return location;
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function resolveDefaultApiBase() {
    var loc = resolveLocationObject();
    if (
      loc &&
      (loc.protocol === "http:" || loc.protocol === "https:") &&
      typeof loc.origin === "string" &&
      loc.origin &&
      loc.origin !== "null"
    ) {
      return loc.origin.replace(/\/+$/, "");
    }
    return "http://127.0.0.1:8000";
  }

  var DEFAULT_API_BASE = resolveDefaultApiBase();

  var VALID_SCENARIOS = {
    normal: true,
    exhaust_chances: true,
    before_start: true,
    ended: true,
    tier_sold_out: true,
    next_draw_error: true
  };

  var memoryStorage = Object.create(null);

  function cloneDeep(value) {
    if (value === null || typeof value !== "object") {
      return value;
    }
    if (Array.isArray(value)) {
      var arr = new Array(value.length);
      for (var i = 0; i < value.length; i++) {
        arr[i] = cloneDeep(value[i]);
      }
      return arr;
    }
    var out = {};
    var keys = Object.keys(value);
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      out[k] = cloneDeep(value[k]);
    }
    return out;
  }

  function getStorage() {
    try {
      if (typeof globalScope !== "undefined" && globalScope && globalScope.localStorage) {
        return globalScope.localStorage;
      }
      if (typeof localStorage !== "undefined" && localStorage) {
        return localStorage;
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  function safeGetStorage(key) {
    if (Object.prototype.hasOwnProperty.call(memoryStorage, key)) {
      return memoryStorage[key];
    }
    var storage = getStorage();
    if (storage) {
      try {
        var val = storage.getItem(key);
        if (val !== null && val !== undefined) {
          memoryStorage[key] = val;
          return val;
        }
      } catch (_err) {
        return null;
      }
    }
    return null;
  }

  function readFreshStorage(key) {
    var storage = getStorage();
    if (storage) {
      try {
        var val = storage.getItem(key);
        if (val !== null && val !== undefined) {
          memoryStorage[key] = val;
          return val;
        }
        delete memoryStorage[key];
        return null;
      } catch (_err) {
        // Fallback to in-memory cache if storage access fails
      }
    }
    return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : null;
  }

  function safeSetStorage(key, value) {
    var strVal = String(value);
    memoryStorage[key] = strVal;
    var storage = getStorage();
    if (storage) {
      try {
        storage.setItem(key, strVal);
      } catch (_err) {
        // Ignore storage errors under restricted file:// or private browsing modes
      }
    }
  }

  function randomHex(length) {
    var hex = "";
    try {
      var cryptoObj = (globalScope && globalScope.crypto) || (typeof crypto !== "undefined" ? crypto : null);
      if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
        var bytes = new Uint8Array(Math.ceil(length / 2));
        cryptoObj.getRandomValues(bytes);
        for (var i = 0; i < bytes.length; i++) {
          var part = bytes[i].toString(16);
          hex += part.length === 1 ? "0" + part : part;
        }
        return hex.slice(0, length);
      }
    } catch (_err) {
      // Fallback to Math.random
    }
    while (hex.length < length) {
      hex += Math.floor(Math.random() * 16).toString(16);
    }
    return hex.slice(0, length);
  }

  function parseUrlConfig() {
    var loc = resolveLocationObject();
    var search = "";
    var protocol = "";
    try {
      if (loc && typeof loc.search === "string") {
        search = loc.search;
      }
      if (loc && typeof loc.protocol === "string") {
        protocol = loc.protocol;
      }
    } catch (_err) {
      search = "";
      protocol = "";
    }

    var params = null;
    try {
      if (typeof URLSearchParams !== "undefined") {
        params = new URLSearchParams(search);
      }
    } catch (_err2) {
      params = null;
    }

    var rawMode = params ? params.get("mode") : null;
    var normalizedMode = typeof rawMode === "string" ? rawMode.trim().toLowerCase() : "";
    var isHttpOrigin = protocol === "http:" || protocol === "https:";
    var mode;
    if (normalizedMode === "mock") {
      mode = "mock";
    } else if (normalizedMode === "api") {
      mode = "api";
    } else {
      mode = isHttpOrigin ? "api" : "mock";
    }

    var rawBase = params ? (params.get("apiBase") || params.get("base")) : null;
    var apiBase = (rawBase && rawBase.trim() ? rawBase.trim() : DEFAULT_API_BASE).replace(/\/+$/, "");
    if (!apiBase) {
      apiBase = DEFAULT_API_BASE;
    }

    var rawGameId = params ? (params.get("gameId") || params.get("activityId") || "") : "";
    var gameId = String(rawGameId).trim();

    var debugEnabled = mode === "mock";
    var debugExpanded = params ? params.get("debug") === "1" : false;

    var rawRef = params ? params.get("ref") : null;
    var refInviter = null;
    if (typeof rawRef === "string") {
      var trimmedRef = rawRef.trim();
      if (trimmedRef.length >= 1 && trimmedRef.length <= 128) {
        refInviter = trimmedRef;
      }
    }

    return {
      mode: mode,
      apiBase: apiBase,
      gameId: gameId,
      refInviter: refInviter,
      debugEnabled: debugEnabled,
      debugExpanded: debugExpanded
    };
  }

  function parseJsonSafe(text) {
    if (typeof text !== "string" || !text) {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch (_err) {
      return null;
    }
  }

  function isSuccessStatus(res) {
    if (!res) return false;
    var statusNum = Number(res.status);
    if (Number.isFinite(statusNum)) {
      return statusNum >= 200 && statusNum < 300;
    }
    return Boolean(res.ok);
  }

  function getAppNamespace() {
    if (globalScope && globalScope.OOTDApp) {
      return globalScope.OOTDApp;
    }
    if (typeof window !== "undefined" && window.OOTDApp) {
      return window.OOTDApp;
    }
    return null;
  }

  function getActiveDefaultTimeWindow() {
    var ns = getAppNamespace();
    if (ns && ns.MockData && typeof ns.MockData.getDefaultTimeWindow === "function") {
      return cloneDeep(ns.MockData.getDefaultTimeWindow());
    }
    var now = Date.now();
    var bfStart = Date.parse("2026-11-27T00:00:00-05:00");
    var bfEnd = Date.parse("2026-12-31T23:59:59-05:00");
    if (Number.isFinite(bfStart) && Number.isFinite(bfEnd) && now >= bfStart && now <= bfEnd) {
      return {
        start: "2026-11-27T00:00:00-05:00",
        end: "2026-12-31T23:59:59-05:00",
        timezone: "America/New_York"
      };
    }
    return {
      start: new Date(now - 7 * DAY_MS).toISOString(),
      end: new Date(now + 14 * DAY_MS).toISOString(),
      timezone: "America/New_York"
    };
  }

  function buildFallbackDefaultActivity() {
    return {
      activity_id: "demo_ootd_blackfriday_2026",
      gameplay: "quiz",
      region: "US",
      locales: ["en"],
      default_locale: "en",
      time_window: getActiveDefaultTimeWindow(),
      limits: {
        per_user_draws: 3,
        per_user_wins: 1,
        reset_period: "none"
      },
      tiers: [
        {
          prize_id: "T1_COUPON_50",
          probability: 0.05,
          stock_total: 20,
          issued: 3,
          remaining: 17,
          reward: { type: "coupon", value: 50, currency: "USD", min_spend: 99 },
          i18n: { en: { name: "USD 50 虚构大促满减券" } }
        },
        {
          prize_id: "T2_COUPON_15",
          probability: 0.20,
          stock_total: 150,
          issued: 42,
          remaining: 108,
          reward: { type: "coupon", value: 15, currency: "USD", min_spend: 49 },
          i18n: { en: { name: "USD 15 虚构无门槛体验券" } }
        },
        {
          prize_id: "T3_FREESHIP",
          probability: 0.35,
          stock_total: 800,
          issued: 120,
          remaining: 680,
          reward: { type: "free_shipping", value: 1 },
          i18n: { en: { name: "虚构免邮权益一次" } }
        }
      ],
      ruleSummary: "【美国站 · 黑五穿搭季】每位模拟用户整场可参与 3 次、最多中奖 1 次；奖池共 3 档，综合中奖率 60%（其余 40% 为未中奖），各档名额抢完即止、不回落。",
      h5_config: {
        templateType: "ootd_price_box",
        challengeTitle: "黑五派对穿搭 · 选一套 OOTD 并猜大促折后总价",
        challengeHint: "拖衣猜价有机会赢大促券",
        theme: {
          primaryColor: "#FF2D6F",
          secondaryColor: "#1A1A2E",
          bgStyle: "gradient-dark"
        },
        pickCount: 2,
        featuredItems: [],
        outfitSets: []
      }
    };
  }

  function createBaselineMockActivity() {
    var ns = getAppNamespace();
    var base = null;
    if (ns && ns.MockData && ns.MockData.DEFAULT_ACTIVITY_DETAIL) {
      base = cloneDeep(ns.MockData.DEFAULT_ACTIVITY_DETAIL);
    } else {
      base = buildFallbackDefaultActivity();
    }
    base.time_window = getActiveDefaultTimeWindow();
    if (!base.limits || typeof base.limits !== "object") {
      base.limits = { per_user_draws: 3, per_user_wins: 1, reset_period: "none" };
    }
    if (!Array.isArray(base.tiers)) {
      base.tiers = [];
    }
    for (var i = 0; i < base.tiers.length; i++) {
      var t = base.tiers[i];
      if (!t) continue;
      var total = Math.max(0, Number(t.stock_total || 0));
      var issued = Math.max(0, Number(t.issued || 0));
      t.stock_total = total;
      t.issued = issued;
      t.remaining = t.remaining != null ? Math.max(0, Number(t.remaining)) : Math.max(0, total - issued);
    }
    return base;
  }

  function resolveTierNameSafe(tier, defaultLocale) {
    if (!tier) return "奖品";
    var ns = getAppNamespace();
    if (ns && ns.H5ConfigAdapter && typeof ns.H5ConfigAdapter.resolveTierName === "function") {
      return ns.H5ConfigAdapter.resolveTierName(tier, defaultLocale);
    }
    if (typeof tier.prize_name === "string" && tier.prize_name.trim()) {
      return tier.prize_name.trim();
    }
    if (tier.i18n && typeof tier.i18n === "object") {
      if (defaultLocale && tier.i18n[defaultLocale] && tier.i18n[defaultLocale].name) {
        return String(tier.i18n[defaultLocale].name);
      }
      if (tier.i18n.en && tier.i18n.en.name) {
        return String(tier.i18n.en.name);
      }
      var locales = Object.keys(tier.i18n);
      for (var i = 0; i < locales.length; i++) {
        var entry = tier.i18n[locales[i]];
        if (entry && entry.name) {
          return String(entry.name);
        }
      }
    }
    return tier.prize_id ? String(tier.prize_id) : "奖品";
  }

  function normalizeActivityTiers(activity) {
    if (!activity || !Array.isArray(activity.tiers)) return activity;
    for (var i = 0; i < activity.tiers.length; i++) {
      var tier = activity.tiers[i];
      if (!tier) continue;
      var stockTotal = Math.max(0, Number(tier.stock_total || 0));
      var issued = tier.issued != null
        ? Math.max(0, Number(tier.issued) || 0)
        : (tier.remaining != null ? Math.max(0, stockTotal - (Number(tier.remaining) || 0)) : 0);
      var remaining = tier.remaining != null
        ? Math.max(0, Number(tier.remaining) || 0)
        : Math.max(0, stockTotal - issued);
      tier.stock_total = stockTotal;
      tier.issued = issued;
      tier.remaining = remaining;
    }
    return activity;
  }

  function reconcileActivityWithStats(activity, stats) {
    if (!activity || !Array.isArray(activity.tiers)) return activity;
    var statsTierMap = Object.create(null);
    if (stats && Array.isArray(stats.tiers)) {
      for (var i = 0; i < stats.tiers.length; i++) {
        var st = stats.tiers[i];
        if (st && st.prize_id) {
          statsTierMap[st.prize_id] = st;
        }
      }
    }
    for (var j = 0; j < activity.tiers.length; j++) {
      var tier = activity.tiers[j];
      if (!tier) continue;
      var matched = tier.prize_id ? statsTierMap[tier.prize_id] : null;
      var stockTotal = Math.max(
        0,
        Number(matched && matched.stock_total != null ? matched.stock_total : tier.stock_total) || 0
      );
      var actIssued = tier.issued != null
        ? Math.max(0, Number(tier.issued) || 0)
        : (tier.remaining != null ? Math.max(0, stockTotal - (Number(tier.remaining) || 0)) : 0);
      var statsIssued = Math.max(0, Number(matched && matched.issued != null ? matched.issued : 0));
      var issued = Math.max(actIssued, statsIssued);
      var remaining = Math.max(0, stockTotal - issued);
      tier.stock_total = stockTotal;
      tier.issued = issued;
      tier.remaining = remaining;
    }
    return activity;
  }

  // Runtime state
  var urlConfig = parseUrlConfig();
  var currentActivity = null;
  var currentActivityId = urlConfig.gameId || "";

  // Mock engine state
  var mockInitializedFromMockData = false;
  var mockActivity = null;
  var mockUsersById = Object.create(null);
  var mockTotalDraws = 320;
  var mockUniqueUsers = 140;
  var mockScenario = "normal";
  var mockStableScenario = "normal";
  var mockNextDrawError = false;

  // API local user state mirror (keyed by activityId + "_" + userId)
  var apiUserRecords = Object.create(null);

  // Server-authoritative rewards cache (keyed by activityId + userId)
  var rewardsCacheByActivity = Object.create(null);

  function ensureMockInitialized() {
    var ns = getAppNamespace();
    var hasMockData = Boolean(ns && ns.MockData && ns.MockData.DEFAULT_ACTIVITY_DETAIL);
    if (!mockActivity || (!mockInitializedFromMockData && hasMockData)) {
      var prevWindow = mockActivity ? cloneDeep(mockActivity.time_window) : null;
      var prevTiers = mockActivity ? cloneDeep(mockActivity.tiers) : null;
      mockActivity = createBaselineMockActivity();
      if (mockInitializedFromMockData === false && hasMockData && prevWindow && mockStableScenario !== "normal") {
        mockActivity.time_window = prevWindow;
        if (prevTiers) {
          mockActivity.tiers = prevTiers;
        }
      }
      mockInitializedFromMockData = hasMockData;
      currentActivityId = mockActivity.activity_id || "demo_ootd_blackfriday_2026";
    }
    return mockActivity;
  }

  function getMockUserRecord(userId) {
    if (!mockUsersById[userId]) {
      mockUsersById[userId] = {
        userId: userId,
        drawsUsed: 0,
        winsUsed: 0,
        bonusDraws: 0,
        firstShareClaimed: false,
        titleMilestoneClaimed: false,
        winHistory: []
      };
    }
    return mockUsersById[userId];
  }

  function getMockStatsSnapshot() {
    var act = ensureMockInitialized();
    var tiers = [];
    for (var i = 0; i < act.tiers.length; i++) {
      var t = act.tiers[i];
      tiers.push({
        prize_id: t.prize_id,
        stock_total: Number(t.stock_total || 0),
        issued: Number(t.issued || 0)
      });
    }
    return {
      activity_id: act.activity_id,
      tiers: tiers,
      total_draws: mockTotalDraws,
      unique_users: mockUniqueUsers
    };
  }

  function getApiChancesKey(activityId, userId) {
    var aid = activityId || currentActivityId || DataService.gameId || "active";
    return CHANCES_KEY_PREFIX + aid + "_" + userId;
  }

  function getApiChancesLimitKey(activityId, userId) {
    var aid = activityId || currentActivityId || DataService.gameId || "active";
    return CHANCES_LIMIT_KEY_PREFIX + aid + "_" + userId;
  }

  function getApiUserRecord(activityId, userId, forceFresh) {
    var aid = activityId || currentActivityId || DataService.gameId || "active";
    var key = API_USER_STATE_PREFIX + aid + "_" + userId;
    if (forceFresh || !apiUserRecords[key]) {
      var raw = forceFresh ? readFreshStorage(key) : safeGetStorage(key);
      var parsedRec = null;
      if (raw) {
        try {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            parsedRec = {
              drawsUsed: Math.max(0, Number(parsed.drawsUsed || 0)),
              winsUsed: Math.max(0, Number(parsed.winsUsed || 0)),
              winHistory: Array.isArray(parsed.winHistory) ? parsed.winHistory : []
            };
          }
        } catch (_err) {
          // Ignore malformed local JSON
        }
      }
      if (parsedRec) {
        apiUserRecords[key] = parsedRec;
      } else if (forceFresh || !apiUserRecords[key]) {
        apiUserRecords[key] = {
          drawsUsed: 0,
          winsUsed: 0,
          winHistory: []
        };
      }
    }
    return apiUserRecords[key];
  }

  function makeCouponInstanceId() {
    return "cpn_" + Date.now().toString(36) + "_" + randomHex(4);
  }

  function extractNumericAmount(text) {
    var s = String(text || "");
    var m = s.match(/(\d+(?:\.\d+)?)/);
    if (!m) return 0;
    var num = Number(m[1]);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }

  function findActivityTierById(act, prizeId) {
    if (!prizeId || !act || !Array.isArray(act.tiers)) return null;
    for (var i = 0; i < act.tiers.length; i += 1) {
      var t = act.tiers[i];
      if (t && t.prize_id === prizeId) return t;
    }
    return null;
  }

  function resolveCouponRecord(entry, index, act) {
    if (!entry || typeof entry !== "object") return null;
    var prizeId = entry.prize_id ? String(entry.prize_id).trim() : "";
    if (!prizeId) return null;
    var wonAt = entry.won_at ? String(entry.won_at).trim() : "";
    var rawInstanceId = entry.coupon_instance_id ? String(entry.coupon_instance_id).trim() : "";
    var instanceId = rawInstanceId || (prizeId + "|" + wonAt + "|" + index);
    var tier = findActivityTierById(act, prizeId);
    var reward = tier && tier.reward && typeof tier.reward === "object" ? tier.reward : null;
    var defaultLocale = (act && act.default_locale) || "zh";
    var name = entry.prize_name && String(entry.prize_name).trim()
      ? String(entry.prize_name).trim()
      : (tier ? resolveTierNameSafe(tier, defaultLocale) : prizeId);

    var type = reward && reward.type ? String(reward.type).trim().toLowerCase() : "";
    if (!type) {
      var upperId = prizeId.toUpperCase();
      if (upperId.indexOf("FREESHIP") !== -1 || name.indexOf("免邮") !== -1) {
        type = "free_shipping";
      } else if (upperId.indexOf("COUPON") !== -1 || name.indexOf("券") !== -1) {
        type = "coupon";
      } else {
        type = "other";
      }
    }

    var value = 0;
    if (reward && reward.value !== undefined && reward.value !== null && Number.isFinite(Number(reward.value))) {
      value = Math.max(0, Number(reward.value));
    } else if (type === "coupon") {
      value = extractNumericAmount(prizeId) || extractNumericAmount(name);
    }

    var currency = (reward && reward.currency) ? String(reward.currency).trim().toUpperCase() : "USD";
    var minSpend = 0;
    if (reward && reward.min_spend !== undefined && reward.min_spend !== null && Number.isFinite(Number(reward.min_spend))) {
      minSpend = Math.max(0, Number(reward.min_spend));
    }

    return {
      instanceId: instanceId,
      prizeId: prizeId,
      name: name,
      type: type,
      value: value,
      currency: currency,
      minSpend: minSpend,
      wonAt: wonAt,
      used: Boolean(entry.used),
      usedAt: entry.used_at ? String(entry.used_at).trim() : null,
      usedOrderNo: entry.used_order_no ? String(entry.used_order_no).trim() : null,
      _sortTime: wonAt ? (Date.parse(wonAt) || 0) : 0,
      _origIndex: index
    };
  }

  function persistApiUserRecord(activityId, userId, record) {
    var aid = activityId || currentActivityId || DataService.gameId || "active";
    var key = API_USER_STATE_PREFIX + aid + "_" + userId;
    apiUserRecords[key] = record;
    try {
      safeSetStorage(key, JSON.stringify(record));
    } catch (_err) {
      // Ignore serialization failures
    }
  }

  function readStoredApiChances(activityId, userId) {
    var key = getApiChancesKey(activityId, userId);
    var raw = safeGetStorage(key);
    if (raw === null || raw === undefined || raw === "") {
      return null;
    }
    var num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      return Math.floor(num);
    }
    return null;
  }

  function writeStoredApiChances(activityId, userId, chances) {
    var key = getApiChancesKey(activityId, userId);
    var safeChances = Math.max(0, Math.floor(Number(chances) || 0));
    safeSetStorage(key, String(safeChances));
    return safeChances;
  }

  function readStoredApiLimit(activityId, userId) {
    var key = getApiChancesLimitKey(activityId, userId);
    var raw = safeGetStorage(key);
    if (raw === null || raw === undefined || raw === "") {
      return null;
    }
    var num = Number(raw);
    if (Number.isFinite(num) && num >= 0) {
      return Math.floor(num);
    }
    return null;
  }

  function writeStoredApiLimit(activityId, userId, limit) {
    var key = getApiChancesLimitKey(activityId, userId);
    var safeLimit = Math.max(0, Math.floor(Number(limit) || 0));
    safeSetStorage(key, String(safeLimit));
    return safeLimit;
  }

  function getRewardsCacheKey(activityId, userId) {
    var aid = activityId || currentActivityId || DataService.gameId || "active";
    return String(aid) + String(userId || "");
  }

  function getCachedRewards(activityId, userId) {
    var key = getRewardsCacheKey(activityId, userId);
    if (!Object.prototype.hasOwnProperty.call(rewardsCacheByActivity, key)) {
      return null;
    }
    var rec = rewardsCacheByActivity[key];
    return rec && typeof rec === "object" ? rec : null;
  }

  function setCachedRewards(activityId, userId, rewards) {
    if (!rewards || typeof rewards !== "object") return;
    rewardsCacheByActivity[getRewardsCacheKey(activityId, userId)] = {
      remainingChances: rewards.remainingChances,
      bonusDraws: rewards.bonusDraws,
      effectiveLimit: rewards.effectiveLimit,
      perUserDraws: rewards.perUserDraws,
      drawsUsed: rewards.drawsUsed,
      activityId: rewards.activityId
    };
  }

  function resolveCurrentApiLimit(activityId, userId) {
    var cachedRewards = getCachedRewards(activityId, userId);
    if (
      cachedRewards &&
      cachedRewards.effectiveLimit !== undefined &&
      cachedRewards.effectiveLimit !== null
    ) {
      var cachedLimit = Number(cachedRewards.effectiveLimit);
      if (Number.isFinite(cachedLimit) && cachedLimit >= 0) {
        return Math.floor(cachedLimit);
      }
    }
    if (currentActivity && currentActivity.limits && currentActivity.limits.per_user_draws != null) {
      var raw = Number(currentActivity.limits.per_user_draws);
      if (Number.isFinite(raw) && raw >= 0) {
        return Math.floor(raw);
      }
    }
    return readStoredApiLimit(activityId, userId);
  }

  function syncApiChancesWithLimit(activity, userId) {
    if (!activity) return;
    var aid = activity.activity_id || currentActivityId || DataService.gameId || "active";
    var cachedRewards = getCachedRewards(aid, userId);
    if (cachedRewards) {
      var cachedRemainingRaw = Number(cachedRewards.remainingChances);
      var cachedRemaining = Number.isFinite(cachedRemainingRaw) && cachedRemainingRaw >= 0
        ? Math.floor(cachedRemainingRaw)
        : 0;
      writeStoredApiChances(aid, userId, cachedRemaining);
      if (
        cachedRewards.effectiveLimit !== undefined &&
        cachedRewards.effectiveLimit !== null
      ) {
        var cachedLimitRaw = Number(cachedRewards.effectiveLimit);
        if (Number.isFinite(cachedLimitRaw) && cachedLimitRaw >= 0) {
          writeStoredApiLimit(aid, userId, Math.floor(cachedLimitRaw));
        }
      }
      return;
    }
    var rawLimit = activity.limits && activity.limits.per_user_draws != null
      ? Number(activity.limits.per_user_draws)
      : 3;
    var newLimit = (Number.isFinite(rawLimit) && rawLimit >= 0) ? Math.floor(rawLimit) : 3;

    var existingChances = readStoredApiChances(aid, userId);
    var prevLimit = readStoredApiLimit(aid, userId);
    var userRec = getApiUserRecord(aid, userId);

    if (existingChances === null) {
      var initialSpent = Math.max(0, Math.floor(Number(userRec.drawsUsed || 0)));
      var initialChances = Math.max(0, newLimit - initialSpent);
      writeStoredApiChances(aid, userId, initialChances);
      writeStoredApiLimit(aid, userId, newLimit);
      return;
    }

    if (prevLimit === null || prevLimit !== newLimit) {
      var inferredSpent = prevLimit !== null ? Math.max(0, prevLimit - existingChances) : 0;
      var spent = Math.max(Math.floor(Number(userRec.drawsUsed || 0)), inferredSpent);
      var calibrated = Math.max(0, Math.min(newLimit, newLimit - spent));
      userRec.drawsUsed = spent;
      persistApiUserRecord(aid, userId, userRec);
      writeStoredApiChances(aid, userId, calibrated);
      writeStoredApiLimit(aid, userId, newLimit);
      return;
    }

    if (existingChances > newLimit) {
      writeStoredApiChances(aid, userId, newLimit);
    }
  }

  var DataService = {
    DEFAULT_API_BASE: DEFAULT_API_BASE,
    mode: urlConfig.mode,
    apiBase: urlConfig.apiBase,
    gameId: urlConfig.gameId,
    refInviter: urlConfig.refInviter,
    debugEnabled: urlConfig.debugEnabled,
    debugExpanded: urlConfig.debugExpanded,

    getConfig: function () {
      return {
        mode: this.mode,
        apiBase: this.apiBase,
        gameId: this.gameId,
        refInviter: this.refInviter,
        debugEnabled: this.debugEnabled,
        debugExpanded: this.debugExpanded
      };
    },

    resolveAssetUrl: function (rawUrl) {
      if (typeof rawUrl !== "string") {
        return "";
      }
      var trimmed = rawUrl.trim();
      if (!trimmed) {
        return "";
      }
      if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) {
        return trimmed;
      }
      var base = (this && typeof this.apiBase === "string") ? this.apiBase : DataService.apiBase;
      if (trimmed.charAt(0) === "/" && trimmed.charAt(1) !== "/") {
        return base ? (base + trimmed) : trimmed;
      }
      return trimmed;
    },

    getOrCreateUserId: function () {
      var existing = safeGetStorage(USER_ID_STORAGE_KEY);
      if (typeof existing === "string" && existing.length >= 1 && existing.length <= 128) {
        return existing;
      }
      var generated = "ootd_guest_" + randomHex(8);
      safeSetStorage(USER_ID_STORAGE_KEY, generated);
      return generated;
    },

    getTimeWindowStatus: function (timeWindow) {
      if (!timeWindow || typeof timeWindow !== "object") {
        return "active";
      }
      var now = Date.now();
      var startMs = timeWindow.start ? Date.parse(timeWindow.start) : NaN;
      var endMs = timeWindow.end ? Date.parse(timeWindow.end) : NaN;

      if (Number.isFinite(startMs) && now < startMs) {
        return "before_start";
      }
      if (Number.isFinite(endMs) && now > endMs) {
        return "ended";
      }
      return "active";
    },

    fetchWithTimeout: function (url, options, timeoutMs) {
      var effectiveTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
        ? Number(timeoutMs)
        : DEFAULT_TIMEOUT_MS;
      var fetchFn = (globalScope && globalScope.fetch) || (typeof fetch === "function" ? fetch : null);
      if (!fetchFn) {
        return Promise.reject(new Error("fetch is not available in this environment"));
      }

      var opts = options ? Object.assign({}, options) : {};
      var AbortCtrl = (globalScope && globalScope.AbortController) ||
        (typeof AbortController !== "undefined" ? AbortController : null);
      var controller = AbortCtrl ? new AbortCtrl() : null;
      var timerId = null;

      if (controller) {
        opts.signal = controller.signal;
        timerId = setTimeout(function () {
          try {
            controller.abort();
          } catch (_err) {
            // Ignore abort errors
          }
        }, effectiveTimeout);
      }

      return fetchFn(url, opts).finally(function () {
        if (timerId !== null) {
          clearTimeout(timerId);
        }
      });
    },

    loadActivity: function (gameId) {
      var self = this;
      var targetId = typeof gameId === "string" && gameId.trim() ? gameId.trim() : self.gameId;

      if (self.mode !== "api") {
        var act = ensureMockInitialized();
        currentActivity = cloneDeep(act);
        currentActivityId = currentActivity.activity_id || "demo_ootd_blackfriday_2026";
        return Promise.resolve({
          ok: true,
          status: 200,
          activity: cloneDeep(act),
          statsSnapshot: getMockStatsSnapshot(),
          timeWindowStatus: self.getTimeWindowStatus(act.time_window)
        });
      }

      var path = targetId
        ? "/api/activities/" + encodeURIComponent(targetId)
        : "/api/activities/active";
      var url = self.apiBase + path;

      return self.fetchWithTimeout(url, {
        method: "GET",
        headers: {
          Accept: "application/json"
        }
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          return res.text().then(function (text) {
            var body = null;
            if (text) {
              try {
                body = JSON.parse(text);
              } catch (_err) {
                body = null;
              }
            }

            if (!res.ok || !body || body.code !== 0 || !body.data) {
              var code = body && body.code != null ? body.code : null;
              if (code === 40003 || res.status === 404) {
                return {
                  ok: false,
                  status: res.status || 404,
                  code: code || 40003,
                  error: "activity_not_found",
                  message: (body && body.message) || "活动不存在或尚未发布生效"
                };
              }
              if (code === 40001) {
                return {
                  ok: false,
                  status: res.status || 400,
                  code: 40001,
                  error: "invalid_param",
                  message: (body && body.message) || "请求参数非法"
                };
              }
              return {
                ok: false,
                status: res.status || 500,
                code: code,
                error: res.status >= 500 ? "network_or_server" : "api_error",
                message: (body && body.message) || ("活动加载失败（HTTP " + res.status + "）")
              };
            }

            var activity = normalizeActivityTiers(cloneDeep(body.data));
            currentActivity = cloneDeep(activity);
            currentActivityId = activity.activity_id || targetId || "active";

            var uid = self.getOrCreateUserId();
            syncApiChancesWithLimit(activity, uid);
            if (typeof self.refreshRewards === "function") {
              self.refreshRewards(uid)
                .then(function () {
                  syncApiChancesWithLimit(activity, uid);
                })
                .catch(function () {
                  // Rewards refresh is best-effort and must never block activity loading
                });
            }

            return {
              ok: true,
              status: res.status,
              activity: activity,
              timeWindowStatus: self.getTimeWindowStatus(activity.time_window)
            };
          });
        })
        .catch(function (err) {
          var isTimeout = Boolean(err && err.name === "AbortError");
          return {
            ok: false,
            status: 0,
            error: "network_or_server",
            message: isTimeout
              ? "连接服务器超时，请确认后端服务已启动后重试"
              : "无法连接活动服务器，请检查网络或切换离线体验模式"
          };
        });
    },

    loadTryonWardrobe: function (gender, timeoutMs) {
      var self = this;
      var normalizedGender = typeof gender === "string" && gender.trim().toLowerCase() === "male"
        ? "male"
        : "female";

      if (self.mode !== "api") {
        return Promise.resolve(null);
      }

      var effectiveTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
        ? Number(timeoutMs)
        : WARDROBE_TIMEOUT_MS;
      var url = self.apiBase + "/api/tryon/wardrobe?gender=" + encodeURIComponent(normalizedGender);

      return self.fetchWithTimeout(url, {
        method: "GET",
        cache: "no-store",
        headers: {
          Accept: "application/json"
        }
      }, effectiveTimeout)
        .then(function (res) {
          if (!res || !res.ok || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            if (!text) {
              return null;
            }
            var body = null;
            try {
              body = JSON.parse(text);
            } catch (_err) {
              return null;
            }
            if (
              !body ||
              typeof body !== "object" ||
              !Array.isArray(body.tops) ||
              !Array.isArray(body.bottoms) ||
              !body.matrixMap ||
              typeof body.matrixMap !== "object"
            ) {
              return null;
            }
            var maxCustom = Number(body.maxCustomItems);
            var customCount = Number(body.customCount);
            return {
              gender: body.gender === "male" ? "male" : normalizedGender,
              maxCustomItems: Number.isFinite(maxCustom) ? maxCustom : 5,
              customCount: Number.isFinite(customCount) ? customCount : 0,
              tops: body.tops,
              bottoms: body.bottoms,
              customItems: Array.isArray(body.customItems) ? body.customItems : [],
              matrixMap: body.matrixMap,
              hiddenSets: Array.isArray(body.hiddenSets) ? body.hiddenSets : []
            };
          });
        })
        .catch(function () {
          return null;
        });
    },

    loadCartItems: function (gender) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var normalizedGender = "all";
      if (typeof gender === "string") {
        var lowerGender = gender.trim().toLowerCase();
        if (lowerGender === "female" || lowerGender === "male") {
          normalizedGender = lowerGender;
        }
      }
      var url = self.apiBase + "/api/cart/items?gender=" + encodeURIComponent(normalizedGender);
      return self.fetchWithTimeout(url, {
        method: "GET",
        headers: {
          Accept: "application/json"
        }
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!isSuccessStatus(res) || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (!body || typeof body !== "object" || !Array.isArray(body.items)) {
              return null;
            }
            var rawMax = body.maxItems;
            var maxItems = (rawMax !== undefined && rawMax !== null && rawMax !== "" && Number.isFinite(Number(rawMax)))
              ? Number(rawMax)
              : null;
            return {
              items: body.items,
              maxItems: maxItems
            };
          });
        })
        .catch(function () {
          return null;
        });
    },

    importCartItem: function (payload) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var data = payload && typeof payload === "object" ? payload : {};
      var formData = null;
      try {
        if (typeof FormData !== "undefined") {
          formData = new FormData();
        }
      } catch (_err) {
        formData = null;
      }
      if (!formData) {
        return Promise.resolve({ ok: false, status: 0, message: "当前环境不支持文件上传" });
      }

      var appendIfPresent = function (key, value) {
        if (value === undefined || value === null || value === "") {
          return;
        }
        try {
          formData.append(key, value);
        } catch (_err2) {
          // Ignore individual field append errors
        }
      };

      if (data.file !== undefined && data.file !== null && data.file !== "") {
        try {
          formData.append("file", data.file);
        } catch (_err3) {
          // Let the server reject missing/unreadable file payloads
        }
      }
      appendIfPresent("nameZh", data.nameZh);
      appendIfPresent("gender", data.gender);
      appendIfPresent("slot", data.slot);
      appendIfPresent("priceUsd", data.priceUsd);
      appendIfPresent("origPriceUsd", data.origPriceUsd);
      appendIfPresent("colorHex", data.colorHex);

      var url = self.apiBase + "/api/cart/import";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          Accept: "application/json"
        },
        body: formData
      }, CART_IMPORT_TIMEOUT_MS)
        .then(function (res) {
          if (!res || typeof res.text !== "function") {
            return {
              ok: false,
              status: res && res.status ? res.status : 0,
              message: "导入失败"
            };
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (isSuccessStatus(res) && body && typeof body === "object" && body.itemId) {
              return { ok: true, item: body };
            }
            return {
              ok: false,
              status: res.status || 0,
              message: (body && (body.message || body.code)) || "导入失败"
            };
          });
        })
        .catch(function (err) {
          var isTimeout = Boolean(err && err.name === "AbortError");
          return {
            ok: false,
            status: 0,
            message: isTimeout ? "图片导入超时，请稍后重试" : "导入失败，请检查网络连接"
          };
        });
    },

    checkoutMock: function (payload) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var data = payload && typeof payload === "object" ? payload : {};
      var requestBody = {
        userId: data.userId,
        items: data.items,
        appliedCouponId: data.appliedCouponId !== undefined ? data.appliedCouponId : null
      };
      var url = self.apiBase + "/api/cart/checkout-mock";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(requestBody)
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!res || typeof res.text !== "function") {
            return {
              ok: false,
              status: res && res.status ? res.status : 0,
              message: "结算失败"
            };
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (isSuccessStatus(res) && body && typeof body === "object" && body.orderNo) {
              return { ok: true, receipt: body };
            }
            return {
              ok: false,
              status: res.status || 0,
              message: (body && (body.message || body.code)) || "结算失败"
            };
          });
        })
        .catch(function () {
          return {
            ok: false,
            status: 0,
            message: "结算失败，请检查网络连接"
          };
        });
    },

    analyzeOutfit: function (payload) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var data = payload && typeof payload === "object" ? payload : {};
      var requestBody = {
        gender: data.gender !== undefined ? data.gender : null,
        topId: data.topId !== undefined ? data.topId : null,
        bottomId: data.bottomId !== undefined ? data.bottomId : null,
        unlockedHiddenSetId: data.unlockedHiddenSetId !== undefined ? data.unlockedHiddenSetId : null
      };
      var url = self.apiBase + "/api/outfit/analyze";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(requestBody)
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!res || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (
              isSuccessStatus(res) &&
              body &&
              typeof body === "object" &&
              body.styleTitle &&
              Array.isArray(body.highlights)
            ) {
              return body;
            }
            return null;
          });
        })
        .catch(function () {
          return null;
        });
    },

    claimReferral: function (inviterId, visitorId) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var url = self.apiBase + "/api/referral/claim";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          inviterId: inviterId,
          visitorId: visitorId
        })
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!res || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (isSuccessStatus(res)) {
              var safeBody = body && typeof body === "object" ? body : {};
              var rawInviterRemaining = safeBody.inviterRemainingChances;
              if (rawInviterRemaining === undefined) {
                rawInviterRemaining = safeBody.inviter_remaining_chances;
              }
              return {
                ok: true,
                granted: Boolean(safeBody.granted),
                reason: safeBody.reason || null,
                inviterRemainingChances: rawInviterRemaining !== undefined && rawInviterRemaining !== null
                  ? rawInviterRemaining
                  : null
              };
            }
            var statusNum = Number(res.status);
            var isSelfLike = false;
            if (body && typeof body === "object") {
              var candidates = [
                body.code,
                body.error,
                body.reason,
                body.message,
                body.data && body.data.code,
                body.data && body.data.error,
                body.data && body.data.reason
              ];
              for (var ci = 0; ci < candidates.length; ci += 1) {
                if (candidates[ci] === undefined || candidates[ci] === null || candidates[ci] === "") {
                  continue;
                }
                var upperCandidate = String(candidates[ci]).trim().toUpperCase();
                if (upperCandidate === "SELF_LIKE" || upperCandidate === "SELF_REFERRAL") {
                  isSelfLike = true;
                  break;
                }
              }
            }
            if (statusNum === 400 && isSelfLike) {
              return { ok: false, reason: "self_referral" };
            }
            return null;
          });
        })
        .catch(function () {
          return null;
        });
    },

    claimShareBonus: function (userId) {
      var self = this;
      var uid = userId !== undefined && userId !== null ? String(userId).trim() : self.getOrCreateUserId();
      if (!uid) {
        return Promise.resolve({ ok: false, reason: "invalid_user" });
      }
      if (self.mode !== "api") {
        var act = ensureMockInitialized();
        var perUserDraws = act.limits && act.limits.per_user_draws != null
          ? Math.max(0, Number(act.limits.per_user_draws))
          : 3;
        var userRec = getMockUserRecord(uid);
        var granted = !userRec.firstShareClaimed;
        if (granted) {
          userRec.firstShareClaimed = true;
          userRec.bonusDraws = Math.max(0, Number(userRec.bonusDraws || 0)) + 1;
        }
        var mockRemaining = Math.max(0, perUserDraws + Number(userRec.bonusDraws || 0) - Number(userRec.drawsUsed || 0));
        return Promise.resolve({
          ok: true,
          granted: granted,
          reason: granted ? null : "already_claimed",
          bonusTotal: Number(userRec.bonusDraws || 0),
          remainingChances: mockRemaining
        });
      }
      var url = self.apiBase + "/api/referral/share-bonus";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          userId: uid
        })
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!res || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (isSuccessStatus(res)) {
              var safeBody = body && typeof body === "object" ? body : {};
              var rawRemaining = safeBody.inviterRemainingChances;
              if (rawRemaining === undefined) {
                rawRemaining = safeBody.inviter_remaining_chances;
              }
              if (rawRemaining === undefined) {
                rawRemaining = safeBody.remainingChances;
              }
              var rawBonus = safeBody.inviterBonusTotal;
              if (rawBonus === undefined) {
                rawBonus = safeBody.inviter_bonus_total;
              }
              var remNum = rawRemaining !== undefined && rawRemaining !== null ? Number(rawRemaining) : NaN;
              if (Number.isFinite(remNum) && remNum >= 0) {
                writeStoredApiChances(currentActivityId, uid, Math.floor(remNum));
              }
              return {
                ok: true,
                granted: Boolean(safeBody.granted),
                reason: safeBody.reason || null,
                bonusTotal: rawBonus !== undefined && rawBonus !== null ? Number(rawBonus) : null,
                remainingChances: Number.isFinite(remNum) && remNum >= 0 ? Math.floor(remNum) : null
              };
            }
            return {
              ok: false,
              status: Number(res.status),
              reason: (body && typeof body === "object" && (body.code || body.reason)) || null
            };
          });
        })
        .catch(function () {
          return null;
        });
    },

    claimTitleMilestone: function (userId, unlockedCount) {
      var self = this;
      var uid = userId !== undefined && userId !== null ? String(userId).trim() : self.getOrCreateUserId();
      var count = Math.floor(Number(unlockedCount || 0));
      if (!uid || !Number.isFinite(count) || count < 3) {
        return Promise.resolve({ ok: false, reason: "invalid_param" });
      }
      if (self.mode !== "api") {
        var act = ensureMockInitialized();
        var perUserDraws = act.limits && act.limits.per_user_draws != null
          ? Math.max(0, Number(act.limits.per_user_draws))
          : 3;
        var userRec = getMockUserRecord(uid);
        var granted = !userRec.titleMilestoneClaimed;
        if (granted) {
          userRec.titleMilestoneClaimed = true;
          userRec.bonusDraws = Math.max(0, Number(userRec.bonusDraws || 0)) + 1;
        }
        var mockRemaining = Math.max(0, perUserDraws + Number(userRec.bonusDraws || 0) - Number(userRec.drawsUsed || 0));
        return Promise.resolve({
          ok: true,
          granted: granted,
          reason: granted ? null : "already_claimed",
          bonusTotal: Number(userRec.bonusDraws || 0),
          remainingChances: mockRemaining
        });
      }
      var url = self.apiBase + "/api/rewards/title-milestone";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({
          userId: uid,
          unlockedCount: count
        })
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!res || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (isSuccessStatus(res)) {
              var safeBody = body && typeof body === "object" ? body : {};
              var rawRemaining = safeBody.inviterRemainingChances;
              if (rawRemaining === undefined) {
                rawRemaining = safeBody.inviter_remaining_chances;
              }
              if (rawRemaining === undefined) {
                rawRemaining = safeBody.remainingChances;
              }
              var rawBonus = safeBody.inviterBonusTotal;
              if (rawBonus === undefined) {
                rawBonus = safeBody.inviter_bonus_total;
              }
              var remNum = rawRemaining !== undefined && rawRemaining !== null ? Number(rawRemaining) : NaN;
              if (Number.isFinite(remNum) && remNum >= 0) {
                writeStoredApiChances(currentActivityId, uid, Math.floor(remNum));
              }
              return {
                ok: true,
                granted: Boolean(safeBody.granted),
                reason: safeBody.reason || null,
                bonusTotal: rawBonus !== undefined && rawBonus !== null ? Number(rawBonus) : null,
                remainingChances: Number.isFinite(remNum) && remNum >= 0 ? Math.floor(remNum) : null
              };
            }
            return {
              ok: false,
              status: Number(res.status),
              reason: (body && typeof body === "object" && (body.code || body.reason)) || null
            };
          });
        })
        .catch(function () {
          return null;
        });
    },

    loadRewardsChances: function (userId) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var uid = userId !== undefined && userId !== null ? userId : self.getOrCreateUserId();
      var url = self.apiBase + "/api/rewards/chances?userId=" + encodeURIComponent(String(uid));
      return self.fetchWithTimeout(url, {
        method: "GET",
        headers: {
          Accept: "application/json"
        }
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          if (!isSuccessStatus(res) || typeof res.text !== "function") {
            return null;
          }
          return res.text().then(function (text) {
            var body = parseJsonSafe(text);
            if (!body || typeof body !== "object" || Array.isArray(body)) {
              return null;
            }
            var source = body;
            if (
              source.remainingChances === undefined &&
              source.remaining_chances === undefined &&
              source.data &&
              typeof source.data === "object" &&
              !Array.isArray(source.data)
            ) {
              source = source.data;
            }
            var rawRemaining = source.remainingChances !== undefined
              ? source.remainingChances
              : source.remaining_chances;
            if (rawRemaining === undefined || rawRemaining === null || rawRemaining === "") {
              return null;
            }
            var remainingNum = Number(rawRemaining);
            if (!Number.isFinite(remainingNum)) {
              return null;
            }
            var toNum = function (raw) {
              if (raw === undefined || raw === null || raw === "") {
                return 0;
              }
              var num = Number(raw);
              if (!Number.isFinite(num) || num < 0) {
                return 0;
              }
              return Math.floor(num);
            };
            var rawBonus = source.bonusDraws !== undefined ? source.bonusDraws : source.bonus_draws;
            var rawEffective = source.effectiveLimit !== undefined ? source.effectiveLimit : source.effective_limit;
            var rawPerUser = source.perUserDraws !== undefined ? source.perUserDraws : source.per_user_draws;
            var rawDrawsUsed = source.drawsUsed !== undefined ? source.drawsUsed : source.draws_used;
            var rawActivityId = source.activityId !== undefined ? source.activityId : source.activity_id;
            var activityId = rawActivityId !== undefined && rawActivityId !== null && String(rawActivityId).trim()
              ? String(rawActivityId).trim()
              : (currentActivityId || "");
            return {
              remainingChances: toNum(rawRemaining),
              bonusDraws: toNum(rawBonus),
              effectiveLimit: toNum(rawEffective),
              perUserDraws: toNum(rawPerUser),
              drawsUsed: toNum(rawDrawsUsed),
              activityId: activityId
            };
          });
        })
        .catch(function () {
          return null;
        });
    },

    refreshRewards: function (userId) {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve(null);
      }
      var uid = userId !== undefined && userId !== null ? userId : self.getOrCreateUserId();
      return self.loadRewardsChances(uid)
        .then(function (rewards) {
          if (rewards && typeof rewards === "object") {
            var primaryActivityId = currentActivityId || rewards.activityId || "active";
            setCachedRewards(primaryActivityId, uid, rewards);
            if (rewards.activityId && rewards.activityId !== primaryActivityId) {
              setCachedRewards(rewards.activityId, uid, rewards);
            }
          }
          return rewards;
        })
        .catch(function () {
          return null;
        });
    },

    draw: function (userId) {
      var self = this;
      var uid = userId !== undefined && userId !== null ? userId : self.getOrCreateUserId();

      if (self.mode !== "api") {
        return self._mockDraw(uid);
      }

      if (typeof uid !== "string" || uid.trim().length === 0 || uid.length > 128) {
        return Promise.resolve({
          ok: false,
          status: 400,
          error: "invalid_request",
          message: "user_id 必须为 1-128 位字符串"
        });
      }

      var url = self.apiBase + "/api/draw";
      return self.fetchWithTimeout(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ user_id: uid })
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          return res.text().then(function (text) {
            var data = null;
            if (text) {
              try {
                data = JSON.parse(text);
              } catch (_err) {
                data = null;
              }
            }

            if (res.status === 200 && data && typeof data.won === "boolean") {
              var rem = data.remaining_chances != null && Number.isFinite(Number(data.remaining_chances))
                ? Math.max(0, Math.floor(Number(data.remaining_chances)))
                : Math.max(0, self.getCurrentRemainingChances(uid) - 1);

              writeStoredApiChances(currentActivityId, uid, rem);
              var cachedRewardsAfterDraw = getCachedRewards(currentActivityId, uid);
              if (cachedRewardsAfterDraw) {
                cachedRewardsAfterDraw.remainingChances = rem;
              }

              var userRec = getApiUserRecord(currentActivityId, uid, true);
              var currentLimit = resolveCurrentApiLimit(currentActivityId, uid);
              var nextDrawsUsed = userRec.drawsUsed + 1;
              if (currentLimit !== null) {
                nextDrawsUsed = Math.max(nextDrawsUsed, Math.max(0, currentLimit - rem));
                writeStoredApiLimit(currentActivityId, uid, currentLimit);
              }
              userRec.drawsUsed = nextDrawsUsed;
              if (data.won) {
                userRec.winsUsed += 1;
                userRec.winHistory.push({
                  prize_id: data.prize_id || null,
                  prize_name: data.prize_name || null,
                  won_at: new Date().toISOString(),
                  coupon_instance_id: makeCouponInstanceId(),
                  used: false,
                  used_at: null,
                  used_order_no: null
                });
                if (currentActivity && Array.isArray(currentActivity.tiers) && data.prize_id) {
                  for (var i = 0; i < currentActivity.tiers.length; i++) {
                    var t = currentActivity.tiers[i];
                    if (t && t.prize_id === data.prize_id) {
                      t.issued = Number(t.issued || 0) + 1;
                      t.remaining = Math.max(0, Number(t.stock_total || 0) - t.issued);
                      break;
                    }
                  }
                }
              }
              persistApiUserRecord(currentActivityId, uid, userRec);

              return {
                ok: true,
                status: 200,
                prize_id: data.prize_id !== undefined ? data.prize_id : null,
                remaining_chances: rem,
                won: Boolean(data.won),
                prize_name: data.prize_name !== undefined ? data.prize_name : null
              };
            }

            if (res.status === 400) {
              return {
                ok: false,
                status: 400,
                error: (data && data.error) || "invalid_request",
                message: (data && data.message) || "user_id 必须为 1-128 位字符串"
              };
            }

            if (res.status === 403) {
              return {
                ok: false,
                status: 403,
                error: (data && data.error) || "activity_not_active",
                message: (data && data.message) || "活动未开始或已结束"
              };
            }

            if (res.status === 429) {
              var zeroRem = data && data.remaining_chances != null && Number.isFinite(Number(data.remaining_chances))
                ? Math.max(0, Math.floor(Number(data.remaining_chances)))
                : 0;
              writeStoredApiChances(currentActivityId, uid, zeroRem);
              var limit429 = resolveCurrentApiLimit(currentActivityId, uid);
              if (limit429 !== null) {
                var userRec429 = getApiUserRecord(currentActivityId, uid);
                userRec429.drawsUsed = Math.max(userRec429.drawsUsed || 0, limit429);
                persistApiUserRecord(currentActivityId, uid, userRec429);
                writeStoredApiLimit(currentActivityId, uid, limit429);
              }
              return {
                ok: false,
                status: 429,
                error: (data && data.error) || "no_chances_left",
                remaining_chances: zeroRem,
                message: (data && data.message) || "本场参与机会已用完"
              };
            }

            // 5xx or malformed response: never deduct chances or fabricate a win
            return {
              ok: false,
              status: res.status || 500,
              error: "network_or_server",
              message: "网络开小差了，请点击重试（不会误扣次数或虚报中奖）"
            };
          });
        })
        .catch(function (_err) {
          // Network failure or AbortController timeout: never deduct chances or fabricate a win
          return {
            ok: false,
            status: 0,
            error: "network_or_server",
            message: "网络开小差了，请点击重试（不会误扣次数或虚报中奖）"
          };
        });
    },

    _mockDraw: function (userId) {
      var self = this;
      var act = ensureMockInitialized();

      if (mockNextDrawError) {
        mockNextDrawError = false;
        mockScenario = mockStableScenario;
        return Promise.resolve({
          ok: false,
          status: 503,
          error: "network_or_server",
          message: "网络开小差了，请点击重试（不会误扣次数或虚报中奖）"
        });
      }

      if (typeof userId !== "string" || userId.trim().length === 0 || userId.length > 128) {
        return Promise.resolve({
          ok: false,
          status: 400,
          error: "invalid_request",
          message: "user_id 必须为 1-128 位字符串"
        });
      }

      var windowStatus = self.getTimeWindowStatus(act.time_window);
      if (windowStatus !== "active") {
        return Promise.resolve({
          ok: false,
          status: 403,
          error: "activity_not_active",
          message: windowStatus === "before_start" ? "活动未开始，暂不可拆礼盒" : "活动已结束"
        });
      }

      var perUserDraws = act.limits && act.limits.per_user_draws != null
        ? Math.max(0, Number(act.limits.per_user_draws))
        : 3;
      var perUserWins = act.limits && act.limits.per_user_wins != null
        ? Number(act.limits.per_user_wins)
        : null;

      var userRec = getMockUserRecord(userId);
      if (userRec.drawsUsed >= perUserDraws) {
        return Promise.resolve({
          ok: false,
          status: 429,
          error: "no_chances_left",
          remaining_chances: 0,
          message: "本场参与机会已用完"
        });
      }

      if (userRec.drawsUsed === 0) {
        mockUniqueUsers += 1;
      }
      userRec.drawsUsed += 1;
      mockTotalDraws += 1;

      var remainingChances = Math.max(0, perUserDraws - userRec.drawsUsed);

      // Single uniform [0, 1) roll over cumulative tier probabilities (strictly no normalization)
      var roll = Math.random();
      var cumulative = 0;
      var hitTier = null;
      for (var i = 0; i < act.tiers.length; i++) {
        var tier = act.tiers[i];
        if (!tier) continue;
        cumulative += Number(tier.probability || 0);
        if (roll < cumulative) {
          hitTier = tier;
          break;
        }
      }

      var reachedWinCap = perUserWins !== null && Number.isFinite(perUserWins) && userRec.winsUsed >= perUserWins;
      if (!hitTier || Number(hitTier.remaining) <= 0 || reachedWinCap) {
        // Strictly no fallback to lower tiers
        return Promise.resolve({
          ok: true,
          status: 200,
          prize_id: null,
          remaining_chances: remainingChances,
          won: false,
          prize_name: null
        });
      }

      // Atomic stock & win update
      hitTier.remaining = Math.max(0, Number(hitTier.remaining) - 1);
      hitTier.issued = Number(hitTier.issued || 0) + 1;
      userRec.winsUsed += 1;

      var prizeName = resolveTierNameSafe(hitTier, act.default_locale);
      userRec.winHistory.push({
        prize_id: hitTier.prize_id,
        prize_name: prizeName,
        won_at: new Date().toISOString(),
        coupon_instance_id: makeCouponInstanceId(),
        used: false,
        used_at: null,
        used_order_no: null
      });

      currentActivity = cloneDeep(act);

      return Promise.resolve({
        ok: true,
        status: 200,
        prize_id: hitTier.prize_id,
        remaining_chances: remainingChances,
        won: true,
        prize_name: prizeName
      });
    },

    getStats: function () {
      var self = this;
      if (self.mode !== "api") {
        return Promise.resolve({
          ok: true,
          status: 200,
          stats: getMockStatsSnapshot()
        });
      }

      var url = self.apiBase + "/api/stats";
      return self.fetchWithTimeout(url, {
        method: "GET",
        headers: {
          Accept: "application/json"
        }
      }, DEFAULT_TIMEOUT_MS)
        .then(function (res) {
          return res.text().then(function (text) {
            var data = null;
            if (text) {
              try {
                data = JSON.parse(text);
              } catch (_err) {
                data = null;
              }
            }
            if (!res.ok || !data || typeof data !== "object") {
              return {
                ok: false,
                status: res.status || 500,
                error: "network_or_server",
                message: "获取实时统计失败"
              };
            }
            return {
              ok: true,
              status: res.status,
              stats: data
            };
          });
        })
        .catch(function (_err) {
          return {
            ok: false,
            status: 0,
            error: "network_or_server",
            message: "获取实时统计失败，请检查网络连接"
          };
        });
    },

    refreshState: function (gameId) {
      var self = this;

      if (self.mode !== "api") {
        // Clear any armed next_draw_error fault while preserving active edge scenarios
        mockNextDrawError = false;
        mockScenario = mockStableScenario;
      }

      return Promise.all([self.loadActivity(gameId), self.getStats()]).then(function (results) {
        var actRes = results[0];
        var statsRes = results[1];
        var stats = statsRes && statsRes.ok ? statsRes.stats : null;

        if (!actRes || !actRes.ok) {
          if (currentActivity && stats && stats.activity_id === currentActivity.activity_id) {
            reconcileActivityWithStats(currentActivity, stats);
          }
          return {
            ok: false,
            status: actRes ? actRes.status : 0,
            error: actRes ? actRes.error : "network_or_server",
            message: actRes ? actRes.message : "刷新状态失败",
            activity: currentActivity ? cloneDeep(currentActivity) : null,
            stats: stats,
            timeWindowStatus: currentActivity ? self.getTimeWindowStatus(currentActivity.time_window) : "active",
            userState: self.getUserState()
          };
        }

        var activity = reconcileActivityWithStats(actRes.activity, stats);
        currentActivity = cloneDeep(activity);
        currentActivityId = activity.activity_id || currentActivityId;

        return {
          ok: true,
          status: 200,
          activity: activity,
          stats: stats,
          timeWindowStatus: self.getTimeWindowStatus(activity.time_window),
          userState: self.getUserState()
        };
      });
    },

    setMockScenario: function (scenarioName) {
      if (!VALID_SCENARIOS[scenarioName]) {
        return {
          ok: false,
          scenario: mockScenario,
          message: "未知的模拟场景: " + String(scenarioName)
        };
      }

      var act = ensureMockInitialized();
      var uid = this.getOrCreateUserId();
      var userRec = getMockUserRecord(uid);
      var perUserDraws = act.limits && act.limits.per_user_draws != null
        ? Math.max(0, Number(act.limits.per_user_draws))
        : 3;
      var now = Date.now();
      var tz = (act.time_window && act.time_window.timezone) || "America/New_York";

      if (scenarioName === "normal") {
        mockActivity = createBaselineMockActivity();
        mockUsersById[uid] = {
          userId: uid,
          drawsUsed: 0,
          winsUsed: 0,
          winHistory: []
        };
        mockNextDrawError = false;
        mockStableScenario = "normal";
        mockScenario = "normal";
      } else if (scenarioName === "exhaust_chances") {
        act.time_window = getActiveDefaultTimeWindow();
        userRec.drawsUsed = perUserDraws;
        mockNextDrawError = false;
        mockStableScenario = "exhaust_chances";
        mockScenario = "exhaust_chances";
      } else if (scenarioName === "before_start") {
        act.time_window = {
          start: new Date(now + 2 * DAY_MS).toISOString(),
          end: new Date(now + 9 * DAY_MS).toISOString(),
          timezone: tz
        };
        mockNextDrawError = false;
        mockStableScenario = "before_start";
        mockScenario = "before_start";
      } else if (scenarioName === "ended") {
        act.time_window = {
          start: new Date(now - 10 * DAY_MS).toISOString(),
          end: new Date(now - 3 * DAY_MS).toISOString(),
          timezone: tz
        };
        mockNextDrawError = false;
        mockStableScenario = "ended";
        mockScenario = "ended";
      } else if (scenarioName === "tier_sold_out") {
        act.time_window = getActiveDefaultTimeWindow();
        var targetTier = null;
        for (var i = 0; i < act.tiers.length; i++) {
          if (act.tiers[i] && act.tiers[i].prize_id === "T1_COUPON_50") {
            targetTier = act.tiers[i];
            break;
          }
        }
        if (!targetTier && act.tiers.length > 0) {
          targetTier = act.tiers[0];
        }
        if (targetTier) {
          targetTier.issued = Number(targetTier.stock_total || 0);
          targetTier.remaining = 0;
        }
        mockNextDrawError = false;
        mockStableScenario = "tier_sold_out";
        mockScenario = "tier_sold_out";
      } else if (scenarioName === "next_draw_error") {
        if (this.getTimeWindowStatus(act.time_window) !== "active") {
          act.time_window = getActiveDefaultTimeWindow();
          mockStableScenario = "normal";
        }
        mockNextDrawError = true;
        mockScenario = "next_draw_error";
      }

      currentActivity = cloneDeep(mockActivity);

      return {
        ok: true,
        scenario: mockScenario,
        remainingChances: this.getCurrentRemainingChances(uid),
        timeWindowStatus: this.getTimeWindowStatus(mockActivity.time_window)
      };
    },

    getMockScenario: function () {
      return mockScenario;
    },

    getCurrentRemainingChances: function (userId) {
      var uid = userId || this.getOrCreateUserId();
      if (this.mode !== "api") {
        var act = ensureMockInitialized();
        var perUserDraws = act.limits && act.limits.per_user_draws != null
          ? Math.max(0, Number(act.limits.per_user_draws))
          : 3;
        var userRec = getMockUserRecord(uid);
        return Math.max(0, perUserDraws + Number(userRec.bonusDraws || 0) - userRec.drawsUsed);
      }

      var stored = readStoredApiChances(currentActivityId, uid);
      if (stored !== null) {
        return stored;
      }
      if (currentActivity && currentActivity.limits && currentActivity.limits.per_user_draws != null) {
        return Math.max(0, Math.floor(Number(currentActivity.limits.per_user_draws) || 0));
      }
      return 3;
    },

    getActiveActivity: function () {
      return currentActivity ? cloneDeep(currentActivity) : null;
    },

    getUserCoupons: function (activity, userId) {
      var uid = userId || this.getOrCreateUserId();
      var act = activity || currentActivity || (this.mode !== "api" ? ensureMockInitialized() : null);
      var aid = (act && act.activity_id) ? act.activity_id : currentActivityId;
      var history;
      if (this.mode !== "api") {
        var mockRec = getMockUserRecord(uid);
        history = Array.isArray(mockRec.winHistory) ? mockRec.winHistory : [];
      } else {
        var apiRec = getApiUserRecord(aid, uid, true);
        history = Array.isArray(apiRec.winHistory) ? apiRec.winHistory : [];
      }
      var list = [];
      for (var i = 0; i < history.length; i += 1) {
        var resolved = resolveCouponRecord(history[i], i, act);
        if (resolved) list.push(resolved);
      }
      list.sort(function (a, b) {
        if (b._sortTime !== a._sortTime) return b._sortTime - a._sortTime;
        return b._origIndex - a._origIndex;
      });
      for (var j = 0; j < list.length; j += 1) {
        delete list[j]._sortTime;
        delete list[j]._origIndex;
      }
      return list;
    },

    pickBestAvailableCoupon: function (coupons, promoTotalUsd) {
      if (!Array.isArray(coupons) || coupons.length === 0) return null;
      var promo = Number(promoTotalUsd);
      if (!Number.isFinite(promo) || promo < 0) return null;
      promo = Math.round(promo * 100) / 100;

      var best = null;
      var bestSaved = 0;
      var bestMinSpend = Infinity;
      var bestWonTime = -1;

      for (var i = 0; i < coupons.length; i += 1) {
        var c = coupons[i];
        if (!c || c.used) continue;
        if (String(c.type || "").toLowerCase() !== "coupon") continue;
        var val = Math.max(0, Number(c.value) || 0);
        if (val <= 0) continue;
        var minSpend = Math.max(0, Number(c.minSpend) || 0);
        if (promo < minSpend) continue;
        var saved = Math.round(Math.min(val, promo) * 100) / 100;
        var wonTime = c.wonAt ? (Date.parse(c.wonAt) || 0) : 0;
        if (
          saved > bestSaved ||
          (saved === bestSaved && minSpend < bestMinSpend) ||
          (saved === bestSaved && minSpend === bestMinSpend && wonTime > bestWonTime)
        ) {
          best = c;
          bestSaved = saved;
          bestMinSpend = minSpend;
          bestWonTime = wonTime;
        }
      }
      if (!best) return null;
      return { coupon: best, savedUsd: bestSaved };
    },

    markCouponUsed: function (idOrInstanceId, orderNo, userId, activityId) {
      var target = typeof idOrInstanceId === "string" ? idOrInstanceId.trim() : "";
      if (!target) return false;
      var uid = userId || this.getOrCreateUserId();
      var aid = activityId || currentActivityId || (currentActivity && currentActivity.activity_id) || DataService.gameId || "active";
      var rec;
      if (this.mode !== "api") {
        rec = getMockUserRecord(uid);
      } else {
        rec = getApiUserRecord(aid, uid, true);
      }
      var history = rec && Array.isArray(rec.winHistory) ? rec.winHistory : [];
      var matchIdx = -1;
      for (var i = 0; i < history.length; i += 1) {
        var entry = history[i];
        if (!entry || entry.used) continue;
        var pid = entry.prize_id ? String(entry.prize_id).trim() : "";
        var wonAt = entry.won_at ? String(entry.won_at).trim() : "";
        var rawInst = entry.coupon_instance_id ? String(entry.coupon_instance_id).trim() : "";
        var derivedInst = rawInst || (pid + "|" + wonAt + "|" + i);
        if (rawInst === target || derivedInst === target) {
          matchIdx = i;
          break;
        }
      }
      if (matchIdx === -1) {
        for (var j = history.length - 1; j >= 0; j -= 1) {
          var fallbackEntry = history[j];
          if (!fallbackEntry || fallbackEntry.used) continue;
          if (fallbackEntry.prize_id && String(fallbackEntry.prize_id).trim() === target) {
            matchIdx = j;
            break;
          }
        }
      }
      if (matchIdx === -1) return false;

      var matched = history[matchIdx];
      if (!matched.coupon_instance_id) {
        matched.coupon_instance_id = makeCouponInstanceId();
      }
      matched.used = true;
      matched.used_at = new Date().toISOString();
      matched.used_order_no = orderNo ? String(orderNo).trim() : null;
      if (this.mode === "api") {
        persistApiUserRecord(aid, uid, rec);
      }
      return true;
    },

    getUserState: function (userId) {
      var uid = userId || this.getOrCreateUserId();
      if (this.mode !== "api") {
        var rec = getMockUserRecord(uid);
        return {
          userId: uid,
          remainingChances: this.getCurrentRemainingChances(uid),
          drawsUsed: rec.drawsUsed,
          winsUsed: rec.winsUsed,
          winHistory: cloneDeep(rec.winHistory)
        };
      }

      var apiRec = getApiUserRecord(currentActivityId, uid, true);
      return {
        userId: uid,
        remainingChances: this.getCurrentRemainingChances(uid),
        drawsUsed: apiRec.drawsUsed,
        winsUsed: apiRec.winsUsed,
        winHistory: cloneDeep(apiRec.winHistory)
      };
    }
  };

  if (globalScope) {
    globalScope.OOTDApp = globalScope.OOTDApp || {};
    globalScope.OOTDApp.DataService = DataService;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = DataService;
  }
})(typeof window !== "undefined" ? window : globalThis);

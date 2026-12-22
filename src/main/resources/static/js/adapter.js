(function (global) {
  "use strict";

  var root = global.OOTDApp = global.OOTDApp || {};

  var COLOR_MAP = {
    "燕麦色": { colorHex: "#E6DEC8", shadeHex: "#CFC3A8" },
    "酒红": { colorHex: "#722F37", shadeHex: "#531F26" },
    "墨绿": { colorHex: "#1F5C4A", shadeHex: "#154134" },
    "薰衣草紫": { colorHex: "#B8A4D6", shadeHex: "#957EB8" },
    "藏青": { colorHex: "#1D2D50", shadeHex: "#131E38" },
    "焦糖": { colorHex: "#C67D3B", shadeHex: "#9A5D26" },
    "浅粉": { colorHex: "#F2C6CE", shadeHex: "#D9A1AC" },
    "雾霾蓝": { colorHex: "#6C8EAD", shadeHex: "#4E6F8E" },
    "象牙白": { colorHex: "#F7F4EA", shadeHex: "#DED8C8" },
    "黑色": { colorHex: "#22252A", shadeHex: "#121418" },
    "浅灰": { colorHex: "#C5C8CE", shadeHex: "#9EA3AB" },
    "芥末黄": { colorHex: "#D4A024", shadeHex: "#A67B16" }
  };

  var ENGLISH_COLOR_ALIASES = {
    "oatmeal": "燕麦色",
    "burgundy": "酒红",
    "forest green": "墨绿",
    "lavender": "薰衣草紫",
    "navy": "藏青",
    "caramel": "焦糖",
    "blush": "浅粉",
    "dusty blue": "雾霾蓝",
    "ivory": "象牙白",
    "black": "黑色",
    "light grey": "浅灰",
    "light gray": "浅灰",
    "mustard": "芥末黄"
  };

  var FALLBACK_COLOR = { colorHex: "#8E9AAF", shadeHex: "#6B788E" };

  var NON_CLOTHING_CATEGORIES = [
    "配饰", "饰品", "鞋", "包", "美妆", "个护", "家纺", "家居", "餐具", "装饰",
    "电子", "数码", "电器",
    "shoe", "footwear", "bag", "accessor", "jewelry", "beauty", "cosmetic",
    "hat", "belt", "home", "textile", "bedding", "storage", "kitchen", "decor", "furniture",
    "electronics", "digital", "tech", "appliance"
  ];

  var NON_WEARABLE_KEYWORD_RE = /露营椅|水杯|保温杯|椅|杯|托特包|斜挎|行李箱|手表|耳环|围巾|方巾|毛线帽|运动鞋|休闲鞋|跑步鞋|短靴|凉鞋|拖鞋|单鞋|抱枕|浴袍|浴巾|盖毯|窗帘|收纳|餐盘|餐垫|蜡烛|灯串|电子|数码|电器|充电器|chair|bottle|cup|mug|shoe|sneaker|boot|sandal|slipper|pump|bag|tote|suitcase|watch|earring|scarf|beanie|hat|belt|cosmetic|cushion|blanket|towel|bathrobe|curtain|organizer|plate|mat|candle|lights|\belectronics?\b|\bdigital\b|\btech\b|\bappliances?\b|\bdesktop\b|\blaptop\b|\bcharger\b/i;

  var OUTERWEAR_KEYWORD_RE = /大衣|开衫|夹克|羽绒服|外套|防晒|风衣|皮肤衣|coat|cardigan|jacket|puffer|bomber|windbreaker|outerwear/i;
  var DRESS_KEYWORD_RE = /连衣裙|纱裙|裙装|度假套装|睡衣套装|卫衣套装|连体衣|套装|dress|set|jumpsuit|romper/i;
  var BOTTOM_KEYWORD_RE = /半身裙|长裙|短裙|百褶裙|裤|trousers|pants|skirt|jeans|jogger|leggings|shorts/i;
  var TOP_KEYWORD_RE = /衬衫|上衣|T恤|卫衣|毛衣|文胸|Polo|shirt|\btop\b|\btops\b|\btee\b|\btees\b|hoodie|\bpolo\b|sweater|\bbra\b|\bbras\b|blouse/i;

  var VALID_WEARABLE_SLOTS = {
    top: true,
    bottom: true,
    dress: true,
    outerwear: true
  };

  var VALID_SILHOUETTES_BY_SLOT = {
    top: { shirt: true, sequin_top: true, tee: true, hoodie: true, polo: true },
    bottom: { trousers: true, pleated_skirt: true, jogger: true, jeans: true, leggings: true },
    dress: { midi_dress: true, knit_dress: true, linen_set: true },
    outerwear: { coat: true, cardigan: true, puffer: true, bomber: true, windbreaker: true }
  };

  function roundUsd(n) {
    if (n === null || n === undefined || n === "") {
      return 0;
    }
    var num = Number(n);
    if (!Number.isFinite(num)) {
      return 0;
    }
    var rounded = Math.round(num * 100) / 100;
    return rounded === 0 ? 0 : rounded;
  }

  function darkenHex(hex, factor) {
    var clean = hex.slice(1);
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    var scale = typeof factor === "number" ? factor : 0.8;
    var dr = Math.max(0, Math.min(255, Math.round(r * scale)));
    var dg = Math.max(0, Math.min(255, Math.round(g * scale)));
    var db = Math.max(0, Math.min(255, Math.round(b * scale)));
    var toHex = function (v) {
      var s = v.toString(16).toUpperCase();
      return s.length === 1 ? "0" + s : s;
    };
    return "#" + toHex(dr) + toHex(dg) + toHex(db);
  }

  function findKnownColorByHex(hex) {
    var upper = hex.toUpperCase();
    var keys = Object.keys(COLOR_MAP);
    for (var i = 0; i < keys.length; i += 1) {
      var entry = COLOR_MAP[keys[i]];
      if (entry.colorHex.toUpperCase() === upper) {
        return entry;
      }
    }
    return null;
  }

  function resolveColor(colorName, existingColorHex) {
    if (typeof existingColorHex === "string" && /^#[0-9A-Fa-f]{6}$/.test(existingColorHex.trim())) {
      var normalizedHex = existingColorHex.trim().toUpperCase();
      var known = findKnownColorByHex(normalizedHex);
      if (known) {
        return { colorHex: known.colorHex, shadeHex: known.shadeHex };
      }
      return {
        colorHex: normalizedHex,
        shadeHex: darkenHex(normalizedHex, 0.8)
      };
    }

    if (typeof colorName === "string" && colorName.trim()) {
      var trimmed = colorName.trim();
      if (COLOR_MAP[trimmed]) {
        return {
          colorHex: COLOR_MAP[trimmed].colorHex,
          shadeHex: COLOR_MAP[trimmed].shadeHex
        };
      }
      var lower = trimmed.toLowerCase();
      var aliasKey = ENGLISH_COLOR_ALIASES[lower];
      if (aliasKey && COLOR_MAP[aliasKey]) {
        return {
          colorHex: COLOR_MAP[aliasKey].colorHex,
          shadeHex: COLOR_MAP[aliasKey].shadeHex
        };
      }
      var keys = Object.keys(COLOR_MAP);
      for (var i = 0; i < keys.length; i += 1) {
        if (trimmed.indexOf(keys[i]) !== -1) {
          return {
            colorHex: COLOR_MAP[keys[i]].colorHex,
            shadeHex: COLOR_MAP[keys[i]].shadeHex
          };
        }
      }
      var enKeys = Object.keys(ENGLISH_COLOR_ALIASES);
      for (var j = 0; j < enKeys.length; j += 1) {
        if (lower.indexOf(enKeys[j]) !== -1) {
          var mapped = COLOR_MAP[ENGLISH_COLOR_ALIASES[enKeys[j]]];
          return { colorHex: mapped.colorHex, shadeHex: mapped.shadeHex };
        }
      }
    }

    return {
      colorHex: FALLBACK_COLOR.colorHex,
      shadeHex: FALLBACK_COLOR.shadeHex
    };
  }

  function isNonClothingCategory(category) {
    if (typeof category !== "string" || !category.trim()) {
      return false;
    }
    var lower = category.trim().toLowerCase();
    for (var i = 0; i < NON_CLOTHING_CATEGORIES.length; i += 1) {
      if (lower.indexOf(NON_CLOTHING_CATEGORIES[i]) !== -1) {
        return true;
      }
    }
    return false;
  }

  function inferSilhouetteForSlot(slot, text) {
    if (slot === "outerwear") {
      if (/大衣|风衣|coat|trench/i.test(text)) return "coat";
      if (/开衫|cardigan/i.test(text)) return "cardigan";
      if (/羽绒|puffer/i.test(text)) return "puffer";
      if (/防晒|防风|皮肤衣|windbreaker|\buv\b/i.test(text)) return "windbreaker";
      return "bomber";
    }
    if (slot === "dress") {
      if (/针织|knit/i.test(text)) return "knit_dress";
      if (/亚麻|度假|睡衣|卫衣套装|linen|pajama|\bset\b/i.test(text)) return "linen_set";
      return "midi_dress";
    }
    if (slot === "bottom") {
      if (/百褶|半身裙|长裙|短裙|skirt|pleated/i.test(text)) return "pleated_skirt";
      if (/束脚|工装裤|jogger/i.test(text)) return "jogger";
      if (/牛仔|jeans/i.test(text)) return "jeans";
      if (/瑜伽|打底|leggings/i.test(text)) return "leggings";
      return "trousers";
    }
    if (slot === "top") {
      if (/亮片|派对|sequin/i.test(text)) return "sequin_top";
      if (/卫衣|连帽|hoodie/i.test(text)) return "hoodie";
      if (/polo/i.test(text)) return "polo";
      if (/t恤|tee|文胸|bra/i.test(text)) return "tee";
      return "shirt";
    }
    return null;
  }

  function inferSlotAndSilhouette(item) {
    if (!item || typeof item !== "object") {
      return { wearable: false, slot: "accessory", silhouette: null };
    }

    var explicitSlot = typeof item.slot === "string" ? item.slot.trim().toLowerCase() : "";
    if (explicitSlot === "outer") {
      explicitSlot = "outerwear";
    }

    if (explicitSlot === "shoes" || explicitSlot === "accessory" || explicitSlot === "other") {
      return {
        wearable: false,
        slot: explicitSlot === "other" ? "other" : "accessory",
        silhouette: null
      };
    }

    if (isNonClothingCategory(item.category)) {
      return { wearable: false, slot: "accessory", silhouette: null };
    }

    var text = (
      (item.nameZh || item.name_zh || "") + " " +
      (item.nameEn || item.name_en || "") + " " +
      (item.name || item.title || "")
    ).trim();

    if (VALID_WEARABLE_SLOTS[explicitSlot]) {
      var explicitSil = typeof item.silhouette === "string" ? item.silhouette.trim() : "";
      var validSils = VALID_SILHOUETTES_BY_SLOT[explicitSlot];
      var resolvedSil = (explicitSil && validSils[explicitSil])
        ? explicitSil
        : inferSilhouetteForSlot(explicitSlot, text);
      return {
        wearable: true,
        slot: explicitSlot,
        silhouette: resolvedSil
      };
    }

    if (text && NON_WEARABLE_KEYWORD_RE.test(text)) {
      return { wearable: false, slot: "accessory", silhouette: null };
    }

    if (OUTERWEAR_KEYWORD_RE.test(text)) {
      return { wearable: true, slot: "outerwear", silhouette: inferSilhouetteForSlot("outerwear", text) };
    }
    if (DRESS_KEYWORD_RE.test(text)) {
      return { wearable: true, slot: "dress", silhouette: inferSilhouetteForSlot("dress", text) };
    }
    if (BOTTOM_KEYWORD_RE.test(text)) {
      return { wearable: true, slot: "bottom", silhouette: inferSilhouetteForSlot("bottom", text) };
    }
    if (TOP_KEYWORD_RE.test(text)) {
      return { wearable: true, slot: "top", silhouette: inferSilhouetteForSlot("top", text) };
    }

    return { wearable: false, slot: "accessory", silhouette: null };
  }

  function clonePlain(obj) {
    if (obj === null || typeof obj !== "object") {
      return obj;
    }
    if (Array.isArray(obj)) {
      var arr = [];
      for (var i = 0; i < obj.length; i += 1) {
        arr.push(clonePlain(obj[i]));
      }
      return arr;
    }
    var out = {};
    var keys = Object.keys(obj);
    for (var j = 0; j < keys.length; j += 1) {
      out[keys[j]] = clonePlain(obj[keys[j]]);
    }
    return out;
  }

  function normalizeItem(rawItem) {
    var base = rawItem && typeof rawItem === "object" ? clonePlain(rawItem) : {};
    var colorInfo = resolveColor(base.color, base.colorHex);
    var slotInfo = inferSlotAndSilhouette(base);
    var rawOrig = base.origPriceUsd !== undefined && base.origPriceUsd !== null ? base.origPriceUsd : base.priceUsd;
    var rawPrice = base.priceUsd !== undefined && base.priceUsd !== null ? base.priceUsd : base.origPriceUsd;
    var origPriceUsd = Math.max(0, roundUsd(rawOrig));
    var priceUsd = Math.max(0, roundUsd(rawPrice));
    if (origPriceUsd < priceUsd) {
      origPriceUsd = priceUsd;
    }

    base.itemId = String(base.itemId || base.item_id || "");
    base.nameZh = String(base.nameZh || base.name_zh || base.name || base.nameEn || base.itemId || "时尚单品");
    base.nameEn = String(base.nameEn || base.name_en || base.nameZh || "");
    base.category = String(base.category || "");
    base.color = String(base.color || "");
    base.colorHex = colorInfo.colorHex;
    base.shadeHex = colorInfo.shadeHex;
    base.wearable = slotInfo.wearable;
    base.slot = slotInfo.slot;
    base.silhouette = slotInfo.silhouette;
    base.origPriceUsd = origPriceUsd;
    base.priceUsd = priceUsd;
    base.thumbUrl = typeof base.thumbUrl === "string" ? base.thumbUrl.trim() : "";
    base.custom = Boolean(base.custom);
    base.status = typeof base.status === "string" ? base.status.trim() : "";
    base.gender = typeof base.gender === "string" ? base.gender.trim().toLowerCase() : "";
    base.tags = Array.isArray(base.tags) ? base.tags.slice() : [];
    base.rating = Number.isFinite(Number(base.rating)) ? Number(base.rating) : 4.5;
    return base;
  }

  function getDefaultCatalogPool(catalogFallbackPool) {
    var basePool = [];
    if (Array.isArray(catalogFallbackPool) && catalogFallbackPool.length > 0) {
      basePool = catalogFallbackPool;
    } else if (root.MockData && Array.isArray(root.MockData.CATALOG_ITEMS)) {
      basePool = root.MockData.CATALOG_ITEMS;
    }

    var supplemental = (root.MockData && Array.isArray(root.MockData.SUPPLEMENTAL_ITEMS))
      ? root.MockData.SUPPLEMENTAL_ITEMS
      : [];
    if (supplemental.length === 0) {
      return basePool;
    }

    var merged = [];
    var seenIds = {};
    for (var i = 0; i < basePool.length; i += 1) {
      var entry = basePool[i];
      var id = entry && (entry.itemId || entry.item_id) ? String(entry.itemId || entry.item_id) : "";
      if (id) {
        if (seenIds[id]) continue;
        seenIds[id] = true;
      }
      merged.push(entry);
    }
    for (var j = 0; j < supplemental.length; j += 1) {
      var sup = supplemental[j];
      var supId = sup && (sup.itemId || sup.item_id) ? String(sup.itemId || sup.item_id) : "";
      if (supId && seenIds[supId]) continue;
      if (supId) seenIds[supId] = true;
      merged.push(sup);
    }
    return merged;
  }

  function filterWearableItems(rawItems) {
    var list = Array.isArray(rawItems) ? rawItems : [];
    var result = [];
    var seen = {};
    for (var i = 0; i < list.length; i += 1) {
      var norm = normalizeItem(list[i]);
      if (norm.wearable === true && norm.itemId && !seen[norm.itemId]) {
        seen[norm.itemId] = true;
        result.push(norm);
      }
    }
    return result;
  }

  function buildSetSignature(slots) {
    var keys = ["top", "bottom", "dress", "outerwear"];
    var parts = [];
    for (var i = 0; i < keys.length; i += 1) {
      if (slots[keys[i]]) {
        parts.push(keys[i] + ":" + slots[keys[i]]);
      }
    }
    return parts.join("|");
  }

  function normalizeOutfitSet(rawSet, itemsById) {
    if (!rawSet || typeof rawSet !== "object") {
      return null;
    }
    var itemMap = (itemsById && typeof itemsById === "object") ? itemsById : {};
    var copy = clonePlain(rawSet);
    var slots = {};
    var resolvedBySlot = {};
    var itemIds = [];

    function resolveCandidate(ref) {
      if (!ref) return null;
      if (typeof ref === "string") {
        var trimmedId = ref.trim();
        var mapped = trimmedId ? itemMap[trimmedId] : null;
        return (mapped && mapped.wearable) ? mapped : null;
      }
      if (typeof ref === "object") {
        var refId = (ref.itemId || ref.item_id) ? String(ref.itemId || ref.item_id).trim() : "";
        if (refId && itemMap[refId] && itemMap[refId].wearable) {
          return itemMap[refId];
        }
        var norm = normalizeItem(ref);
        if (norm && norm.wearable && norm.itemId) {
          return norm;
        }
      }
      return null;
    }

    if (copy.slots && typeof copy.slots === "object") {
      var slotOrder = ["top", "bottom", "dress", "outerwear"];
      for (var i = 0; i < slotOrder.length; i += 1) {
        var s = slotOrder[i];
        var slotItem = resolveCandidate(copy.slots[s]);
        if (slotItem && slotItem.wearable && slotItem.itemId) {
          slots[s] = slotItem.itemId;
          resolvedBySlot[s] = slotItem;
        }
      }
    } else if (copy.topItem || copy.bottomItem || copy.dressItem || copy.outerwearItem) {
      var backendRefs = {
        top: copy.topItem,
        bottom: copy.bottomItem,
        dress: copy.dressItem,
        outerwear: copy.outerwearItem
      };
      var backendOrder = ["top", "bottom", "dress", "outerwear"];
      for (var b = 0; b < backendOrder.length; b += 1) {
        var bSlot = backendOrder[b];
        var bItem = resolveCandidate(backendRefs[bSlot]);
        if (bItem && bItem.wearable && bItem.itemId) {
          var targetSlot = VALID_WEARABLE_SLOTS[bItem.slot] ? bItem.slot : bSlot;
          slots[targetSlot] = bItem.itemId;
          resolvedBySlot[targetSlot] = bItem;
        }
      }
    } else if (Array.isArray(copy.itemIds)) {
      for (var j = 0; j < copy.itemIds.length; j += 1) {
        var item = resolveCandidate(copy.itemIds[j]);
        if (item && item.wearable && item.itemId && !slots[item.slot]) {
          slots[item.slot] = item.itemId;
          resolvedBySlot[item.slot] = item;
        }
      }
    }

    if (slots.dress) {
      delete slots.top;
      delete slots.bottom;
      delete resolvedBySlot.top;
      delete resolvedBySlot.bottom;
    }

    var resolvedKeys = Object.keys(slots);
    if (resolvedKeys.length === 0) {
      return null;
    }

    var sumOrig = 0;
    var sumPromo = 0;
    var itemNames = [];
    var order = ["top", "bottom", "dress", "outerwear"];
    for (var k = 0; k < order.length; k += 1) {
      var slotKey = order[k];
      if (slots[slotKey] && resolvedBySlot[slotKey]) {
        var resolvedItem = resolvedBySlot[slotKey];
        itemIds.push(slots[slotKey]);
        sumOrig += Number(resolvedItem.origPriceUsd || 0);
        sumPromo += Number(resolvedItem.priceUsd || 0);
        if (resolvedItem.nameZh) {
          itemNames.push(resolvedItem.nameZh);
        }
      }
    }

    var canonicalSetId = String(copy.setId || copy.outfitId || "");
    var canonicalTitle = String(copy.title || copy.outfitName || "精选 OOTD 搭配");
    var styleTags;
    if (Array.isArray(copy.styleTags) && copy.styleTags.length > 0) {
      styleTags = copy.styleTags.filter(function (tag) {
        return typeof tag === "string" && tag.trim().length > 0;
      }).map(function (tag) {
        return tag.trim();
      });
    } else if (typeof copy.styleTag === "string" && copy.styleTag.trim()) {
      styleTags = copy.styleTag.split(/\s*\/\s*/).filter(Boolean);
    } else {
      styleTags = ["大促精选", "自由叠穿"];
    }
    if (styleTags.length === 0) {
      styleTags = ["大促精选", "自由叠穿"];
    }
    var canonicalStyleTag = String(copy.styleTag || styleTags.join(" / "));

    copy.setId = canonicalSetId;
    copy.outfitId = String(copy.outfitId || canonicalSetId);
    copy.title = canonicalTitle;
    copy.outfitName = String(copy.outfitName || canonicalTitle);
    copy.styleTags = styleTags;
    copy.styleTag = canonicalStyleTag;
    copy.slots = slots;
    copy.itemIds = itemIds;
    if (resolvedBySlot.top && copy.topItem) copy.topItem = resolvedBySlot.top;
    if (resolvedBySlot.bottom && copy.bottomItem) copy.bottomItem = resolvedBySlot.bottom;
    if (resolvedBySlot.dress && copy.dressItem) copy.dressItem = resolvedBySlot.dress;
    if (resolvedBySlot.outerwear && copy.outerwearItem) copy.outerwearItem = resolvedBySlot.outerwear;
    copy.origTotalUsd = Number.isFinite(Number(copy.origTotalUsd)) && Number(copy.origTotalUsd) > 0
      ? roundUsd(copy.origTotalUsd)
      : roundUsd(sumOrig);
    copy.promoTotalUsd = Number.isFinite(Number(copy.promoTotalUsd)) && Number(copy.promoTotalUsd) > 0
      ? roundUsd(copy.promoTotalUsd)
      : roundUsd(sumPromo);
    copy.matchHint = String(
      copy.matchHint ||
      (itemNames.length > 0 ? (canonicalStyleTag + " · " + itemNames.join(" + ")) : "精选配色与廓形组合，轻松解锁大促性价比穿搭")
    );
    return copy;
  }

  function generateAutoOutfitSets(existingSets, wearableItems, itemsById, fallbackPool) {
    var sets = existingSets.slice();
    var seen = {};
    for (var i = 0; i < sets.length; i += 1) {
      seen[buildSetSignature(sets[i].slots)] = true;
    }

    var poolWearables = wearableItems.slice();
    var ensureFromFallback = function () {
      for (var f = 0; f < fallbackPool.length; f += 1) {
        var norm = normalizeItem(fallbackPool[f]);
        if (norm.wearable && norm.itemId && !itemsById[norm.itemId]) {
          itemsById[norm.itemId] = norm;
          poolWearables.push(norm);
        }
      }
    };

    var splitBySlot = function (list) {
      var groups = { top: [], bottom: [], dress: [], outerwear: [] };
      for (var idx = 0; idx < list.length; idx += 1) {
        if (groups[list[idx].slot]) {
          groups[list[idx].slot].push(list[idx]);
        }
      }
      return groups;
    };

    var groups = splitBySlot(poolWearables);
    var possiblePairs = (groups.top.length * groups.bottom.length) +
      (groups.dress.length * Math.max(1, groups.outerwear.length));
    if (possiblePairs + sets.length < 6) {
      ensureFromFallback();
      groups = splitBySlot(poolWearables);
    }

    var nextNum = sets.length + 1;
    var makeSetId = function () {
      var s = nextNum < 10 ? "0" + nextNum : String(nextNum);
      nextNum += 1;
      return "AUTO_SET_" + s;
    };

    var pushCandidate = function (slots, items) {
      var sig = buildSetSignature(slots);
      if (seen[sig]) {
        return false;
      }
      seen[sig] = true;
      var origTotal = 0;
      var promoTotal = 0;
      var ids = [];
      var tagPool = [];
      var names = [];
      for (var idx = 0; idx < items.length; idx += 1) {
        origTotal += items[idx].origPriceUsd;
        promoTotal += items[idx].priceUsd;
        ids.push(items[idx].itemId);
        names.push(items[idx].nameZh);
        if (items[idx].tags && items[idx].tags.length > 0) {
          tagPool.push(items[idx].tags[0]);
        }
      }
      sets.push({
        setId: makeSetId(),
        title: items.length >= 2 ? (items[0].color + " × " + items[1].color + " 时尚搭配") : items[0].nameZh,
        styleTag: tagPool.length > 0 ? tagPool.slice(0, 3).join(" / ") : "大促精选 / 百搭",
        itemIds: ids,
        slots: slots,
        origTotalUsd: roundUsd(origTotal),
        promoTotalUsd: roundUsd(promoTotal),
        matchHint: names.join(" 搭配 ")
      });
      return true;
    };

    var targetCount = 6;
    var maxCount = 7;

    // Interleave dress+outerwear and top+bottom combinations for variety
    var tIdx = 0;
    var bIdx = 0;
    var dIdx = 0;
    var oIdx = 0;
    var maxIter = 50;

    while (sets.length < targetCount && maxIter > 0) {
      maxIter -= 1;
      var addedThisRound = false;

      if (groups.top.length > 0 && groups.bottom.length > 0 && sets.length < maxCount) {
        for (var ti = 0; ti < groups.top.length && sets.length < maxCount; ti += 1) {
          for (var bi = 0; bi < groups.bottom.length && sets.length < maxCount; bi += 1) {
            var tItem = groups.top[(tIdx + ti) % groups.top.length];
            var bItem = groups.bottom[(bIdx + bi) % groups.bottom.length];
            if (pushCandidate({ top: tItem.itemId, bottom: bItem.itemId }, [tItem, bItem])) {
              addedThisRound = true;
              tIdx += 1;
              bIdx += 1;
              break;
            }
          }
          if (addedThisRound) break;
        }
      }

      if (sets.length >= targetCount) break;

      if (groups.dress.length > 0 && groups.outerwear.length > 0 && sets.length < maxCount) {
        for (var di = 0; di < groups.dress.length && sets.length < maxCount; di += 1) {
          for (var oi = 0; oi < groups.outerwear.length && sets.length < maxCount; oi += 1) {
            var dItem = groups.dress[(dIdx + di) % groups.dress.length];
            var oItem = groups.outerwear[(oIdx + oi) % groups.outerwear.length];
            if (pushCandidate({ dress: dItem.itemId, outerwear: oItem.itemId }, [dItem, oItem])) {
              addedThisRound = true;
              dIdx += 1;
              oIdx += 1;
              break;
            }
          }
          if (addedThisRound) break;
        }
      }

      if (!addedThisRound) {
        // Try top + bottom + outerwear or standalone dress as fallback
        if (groups.top.length > 0 && groups.bottom.length > 0 && groups.outerwear.length > 0) {
          for (var a = 0; a < groups.top.length && sets.length < targetCount; a += 1) {
            for (var b = 0; b < groups.bottom.length && sets.length < targetCount; b += 1) {
              for (var c = 0; c < groups.outerwear.length && sets.length < targetCount; c += 1) {
                var tp = groups.top[a];
                var bt = groups.bottom[b];
                var ow = groups.outerwear[c];
                if (pushCandidate({ top: tp.itemId, bottom: bt.itemId, outerwear: ow.itemId }, [tp, bt, ow])) {
                  addedThisRound = true;
                  break;
                }
              }
              if (addedThisRound) break;
            }
            if (addedThisRound) break;
          }
        }
        if (!addedThisRound && groups.dress.length > 0) {
          for (var ds = 0; ds < groups.dress.length && sets.length < targetCount; ds += 1) {
            var soloDress = groups.dress[ds];
            if (pushCandidate({ dress: soloDress.itemId }, [soloDress])) {
              addedThisRound = true;
              break;
            }
          }
        }
        if (!addedThisRound) {
          ensureFromFallback();
          groups = splitBySlot(poolWearables);
          if (sets.length >= targetCount) break;
        }
      }

      if (!addedThisRound && poolWearables.length === wearableItems.length) {
        break;
      }
    }

    return sets;
  }

  function adaptH5Config(rawH5Config, catalogFallbackPool) {
    var source = (rawH5Config && typeof rawH5Config === "object" && !Array.isArray(rawH5Config))
      ? clonePlain(rawH5Config)
      : {};
    var fallbackPool = getDefaultCatalogPool(catalogFallbackPool);

    var rawFeatured = Array.isArray(source.featuredItems) ? source.featuredItems : [];
    var normalizedFeatured = [];
    var itemsById = {};
    var wearableItems = [];
    var accessoryItems = [];

    function registerNormalizedItem(normItem) {
      if (!normItem || !normItem.itemId || itemsById[normItem.itemId]) {
        return;
      }
      itemsById[normItem.itemId] = normItem;
      normalizedFeatured.push(normItem);
      if (normItem.wearable) {
        wearableItems.push(normItem);
      } else {
        accessoryItems.push(normItem);
      }
    }

    for (var i = 0; i < rawFeatured.length; i += 1) {
      registerNormalizedItem(normalizeItem(rawFeatured[i]));
    }

    // Build fallback lookup map so existing outfitSets can resolve items even if omitted from featuredItems
    var fallbackById = {};
    for (var k = 0; k < fallbackPool.length; k += 1) {
      var fbNorm = normalizeItem(fallbackPool[k]);
      if (fbNorm.itemId) {
        fallbackById[fbNorm.itemId] = fbNorm;
      }
    }

    function registerSetItemRef(ref) {
      if (!ref) return;
      if (typeof ref === "string") {
        var strId = ref.trim();
        if (strId && !itemsById[strId] && fallbackById[strId]) {
          registerNormalizedItem(clonePlain(fallbackById[strId]));
        }
        return;
      }
      if (typeof ref === "object") {
        var objId = (ref.itemId || ref.item_id) ? String(ref.itemId || ref.item_id).trim() : "";
        if (!objId) return;
        if (itemsById[objId]) return;
        var hasDetails = Boolean(
          ref.nameZh || ref.name_zh || ref.nameEn || ref.name_en ||
          ref.slot || ref.priceUsd != null || ref.origPriceUsd != null
        );
        if (hasDetails) {
          var normObj = normalizeItem(ref);
          if (normObj.itemId) {
            registerNormalizedItem(normObj);
            return;
          }
        }
        if (fallbackById[objId]) {
          registerNormalizedItem(clonePlain(fallbackById[objId]));
        }
      }
    }

    var rawSets = Array.isArray(source.outfitSets) ? source.outfitSets : [];
    var validSets = [];
    for (var s = 0; s < rawSets.length; s += 1) {
      var candidate = rawSets[s];
      if (candidate && typeof candidate === "object") {
        registerSetItemRef(candidate.topItem);
        registerSetItemRef(candidate.bottomItem);
        registerSetItemRef(candidate.dressItem);
        registerSetItemRef(candidate.outerwearItem);
        if (candidate.slots && typeof candidate.slots === "object") {
          var sKeys = Object.keys(candidate.slots);
          for (var sk = 0; sk < sKeys.length; sk += 1) {
            registerSetItemRef(candidate.slots[sKeys[sk]]);
          }
        }
        if (Array.isArray(candidate.itemIds)) {
          for (var ri = 0; ri < candidate.itemIds.length; ri += 1) {
            registerSetItemRef(candidate.itemIds[ri]);
          }
        }
      }
      var normSet = normalizeOutfitSet(candidate, itemsById);
      if (normSet) {
        validSets.push(normSet);
      }
    }

    if (wearableItems.length === 0 && fallbackPool.length > 0) {
      for (var j = 0; j < fallbackPool.length; j += 1) {
        var fbItem = normalizeItem(fallbackPool[j]);
        if (fbItem.wearable) {
          registerNormalizedItem(fbItem);
        }
      }
    }

    if (validSets.length < 6) {
      validSets = generateAutoOutfitSets(validSets, wearableItems, itemsById, fallbackPool);
      // Sync normalizedFeatured with any newly added items in itemsById
      var existingFeaturedMap = {};
      for (var ef = 0; ef < normalizedFeatured.length; ef += 1) {
        existingFeaturedMap[normalizedFeatured[ef].itemId] = true;
      }
      var allIds = Object.keys(itemsById);
      for (var ai = 0; ai < allIds.length; ai += 1) {
        var added = itemsById[allIds[ai]];
        if (!existingFeaturedMap[added.itemId]) {
          normalizedFeatured.push(added);
          if (added.wearable) {
            wearableItems.push(added);
          } else {
            accessoryItems.push(added);
          }
        }
      }
    }

    // Build deduplicated topItems and bottomItems (6-7 each, prioritizing featuredItems & validSets first, then topping up)
    var topItems = [];
    var bottomItems = [];
    var topSeen = {};
    var bottomSeen = {};

    function pushPriorityRackItem(item) {
      if (!item || item.wearable !== true || !item.itemId) return;
      if (item.slot === "top" && !topSeen[item.itemId]) {
        topSeen[item.itemId] = true;
        topItems.push(item);
      } else if (item.slot === "bottom" && !bottomSeen[item.itemId]) {
        bottomSeen[item.itemId] = true;
        bottomItems.push(item);
      }
    }

    for (var vs = 0; vs < validSets.length; vs += 1) {
      var vSet = validSets[vs];
      if (vSet && vSet.slots) {
        if (vSet.slots.top && itemsById[vSet.slots.top]) {
          pushPriorityRackItem(itemsById[vSet.slots.top]);
        }
        if (vSet.slots.bottom && itemsById[vSet.slots.bottom]) {
          pushPriorityRackItem(itemsById[vSet.slots.bottom]);
        }
      }
    }

    for (var wi = 0; wi < wearableItems.length; wi += 1) {
      pushPriorityRackItem(wearableItems[wi]);
    }

    var ensureItemRegistered = function (normItem) {
      registerNormalizedItem(normItem);
    };

    if (topItems.length < 6) {
      for (var ft = 0; ft < fallbackPool.length && topItems.length < 7; ft += 1) {
        var rawTopCand = fallbackPool[ft];
        var rawTopId = rawTopCand && (rawTopCand.itemId || rawTopCand.item_id) ? String(rawTopCand.itemId || rawTopCand.item_id) : "";
        var topCand = (rawTopId && fallbackById[rawTopId]) ? clonePlain(fallbackById[rawTopId]) : normalizeItem(rawTopCand);
        if (topCand && topCand.itemId && topCand.wearable === true && topCand.slot === "top" && !topSeen[topCand.itemId]) {
          topSeen[topCand.itemId] = true;
          ensureItemRegistered(topCand);
          topItems.push(itemsById[topCand.itemId]);
        }
      }
    }

    if (bottomItems.length < 6) {
      for (var fb = 0; fb < fallbackPool.length && bottomItems.length < 7; fb += 1) {
        var rawBotCand = fallbackPool[fb];
        var rawBotId = rawBotCand && (rawBotCand.itemId || rawBotCand.item_id) ? String(rawBotCand.itemId || rawBotCand.item_id) : "";
        var botCand = (rawBotId && fallbackById[rawBotId]) ? clonePlain(fallbackById[rawBotId]) : normalizeItem(rawBotCand);
        if (botCand && botCand.itemId && botCand.wearable === true && botCand.slot === "bottom" && !bottomSeen[botCand.itemId]) {
          bottomSeen[botCand.itemId] = true;
          ensureItemRegistered(botCand);
          bottomItems.push(itemsById[botCand.itemId]);
        }
      }
    }

    topItems = topItems.slice(0, 7);
    bottomItems = bottomItems.slice(0, 7);

    // Build pure womenswear 11x11 realistic try-on catalog (leaves male topItems/bottomItems/itemsById untouched)
    var FEMALE_TRYON_TOP_IDS = ["C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112"];
    var FEMALE_TRYON_BOTTOM_IDS = ["C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122"];
    var TRYON_THUMB_BASE = "assets/tryon/thumbs/";

    function resolveFemaleTryonItem(itemId, targetSlot) {
      var raw = itemsById[itemId] || fallbackById[itemId];
      if (!raw) return null;
      var cloned = clonePlain(raw);
      cloned.wearable = true;
      cloned.slot = targetSlot;
      if (itemId === "C003") {
        cloned.silhouette = "cardigan";
      }
      cloned.thumbUrl = TRYON_THUMB_BASE + itemId + ".webp";
      return cloned;
    }

    var femaleItemsById = {};
    var femaleTopItems = [];
    var femaleBottomItems = [];

    for (var fti = 0; fti < FEMALE_TRYON_TOP_IDS.length; fti += 1) {
      var fTop = resolveFemaleTryonItem(FEMALE_TRYON_TOP_IDS[fti], "top");
      if (fTop) {
        femaleItemsById[fTop.itemId] = fTop;
        femaleTopItems.push(fTop);
      }
    }
    for (var fbi = 0; fbi < FEMALE_TRYON_BOTTOM_IDS.length; fbi += 1) {
      var fBot = resolveFemaleTryonItem(FEMALE_TRYON_BOTTOM_IDS[fbi], "bottom");
      if (fBot) {
        femaleItemsById[fBot.itemId] = fBot;
        femaleBottomItems.push(fBot);
      }
    }

    function buildFemaleSet(setId, title, styleTag, topId, bottomId, matchHint) {
      var topObj = femaleItemsById[topId];
      var botObj = femaleItemsById[bottomId];
      if (!topObj || !botObj) return null;
      return {
        setId: setId,
        title: title,
        styleTag: styleTag,
        itemIds: [topId, bottomId],
        slots: { top: topId, bottom: bottomId },
        origTotalUsd: roundUsd(Number(topObj.origPriceUsd || 0) + Number(botObj.origPriceUsd || 0)),
        promoTotalUsd: roundUsd(Number(topObj.priceUsd || 0) + Number(botObj.priceUsd || 0)),
        matchHint: matchHint
      };
    }

    var femaleOutfitSets = [
      buildFemaleSet("F_SET_01", "黑五派对吸睛装", "派对 / 闪耀 / 爆款", "C008", "C006", "焦糖亮片碰撞墨绿百褶，派对氛围直接拉满"),
      buildFemaleSet("F_SET_02", "摩登通勤气场装", "通勤 / 显瘦 / 爆款", "C004", "C002", "墨绿缎面光泽搭配酒红高腰西装裤，复古显瘦"),
      buildFemaleSet("F_SET_03", "温柔学院通勤装", "日常 / 质感 / 显高", "C003", "C062", "燕麦针织开衫搭配黑色高腰 A 字半裙，松弛又减龄")
    ].filter(Boolean);

    // Build pure menswear 3x3 realistic try-on catalog (leaves generic topItems/bottomItems/itemsById untouched)
    var MALE_TRYON_TOP_IDS = ["C013", "C014", "C018"];
    var MALE_TRYON_BOTTOM_IDS = ["M002", "C012", "C016"];
    var TRYON_MALE_THUMB_BASE = "assets/tryon-male/thumbs/";

    var MALE_TRYON_VIRTUAL_ITEMS = {
      M002: {
        itemId: "M002",
        nameZh: "酒红高腰西装裤（男款）",
        nameEn: "Burgundy Straight Trousers (Men)",
        category: "男装",
        slot: "bottom",
        silhouette: "trousers",
        priceUsd: 22.99,
        origPriceUsd: 29.99,
        colorHex: "#722F37",
        shadeHex: "#531F26",
        wearable: true,
        tags: ["通勤", "四季"],
        rating: 4
      }
    };

    function resolveMaleTryonItem(itemId, targetSlot) {
      var raw = itemsById[itemId] || fallbackById[itemId] || MALE_TRYON_VIRTUAL_ITEMS[itemId];
      if (!raw) return null;
      var cloned = clonePlain(raw);
      cloned.wearable = true;
      cloned.slot = targetSlot;
      cloned.thumbUrl = TRYON_MALE_THUMB_BASE + itemId + ".webp";
      return cloned;
    }

    var maleItemsById = {};
    var maleTopItems = [];
    var maleBottomItems = [];

    for (var mti = 0; mti < MALE_TRYON_TOP_IDS.length; mti += 1) {
      var mTop = resolveMaleTryonItem(MALE_TRYON_TOP_IDS[mti], "top");
      if (mTop) {
        maleItemsById[mTop.itemId] = mTop;
        maleTopItems.push(mTop);
      }
    }
    for (var mbi = 0; mbi < MALE_TRYON_BOTTOM_IDS.length; mbi += 1) {
      var mBot = resolveMaleTryonItem(MALE_TRYON_BOTTOM_IDS[mbi], "bottom");
      if (mBot) {
        maleItemsById[mBot.itemId] = mBot;
        maleBottomItems.push(mBot);
      }
    }

    function buildMaleSet(setId, title, styleTag, topId, bottomId, matchHint) {
      var topObj = maleItemsById[topId];
      var botObj = maleItemsById[bottomId];
      if (!topObj || !botObj) return null;
      return {
        setId: setId,
        title: title,
        styleTag: styleTag,
        itemIds: [topId, bottomId],
        slots: { top: topId, bottom: bottomId },
        origTotalUsd: roundUsd(Number(topObj.origPriceUsd || 0) + Number(botObj.origPriceUsd || 0)),
        promoTotalUsd: roundUsd(Number(topObj.priceUsd || 0) + Number(botObj.priceUsd || 0)),
        matchHint: matchHint
      };
    }

    var maleOutfitSets = [
      buildMaleSet("M_SET_01", "街头通勤卫衣装", "街头 / 通勤 / 百搭", "C014", "C012", "藏青连帽卫衣搭配藏青工装束脚裤，同色系轻松出街"),
      buildMaleSet("M_SET_02", "商务休闲衬衫装", "通勤 / 商务休闲 / 质感", "C013", "C016", "雾霾蓝牛津纺衬衫搭配焦糖直筒牛仔裤，清爽又显精神"),
      buildMaleSet("M_SET_03", "轻奢针织 Polo 装", "商务休闲 / 质感 / 四季", "C018", "M002", "象牙白针织 Polo 搭配酒红高腰西装裤，低调有型")
    ].filter(Boolean);

    var result = clonePlain(source);
    result.templateType = source.templateType || "ootd_price_box";
    result.challengeTitle = source.challengeTitle || "黑五派对穿搭 · 选一套 OOTD 并猜大促折后总价";
    result.challengeHint = source.challengeHint || "拖衣猜价有机会赢大促券";
    result.theme = (source.theme && typeof source.theme === "object")
      ? clonePlain(source.theme)
      : { primaryColor: "#FF2D6F", secondaryColor: "#1A1A2E", bgStyle: "gradient-dark" };
    result.pickCount = Number.isFinite(Number(source.pickCount)) ? Number(source.pickCount) : 2;
    result.featuredItems = normalizedFeatured;
    result.outfitSets = validSets;
    result.itemsById = itemsById;
    result.wearableItems = wearableItems;
    result.accessoryItems = accessoryItems;
    result.topItems = topItems;
    result.bottomItems = bottomItems;
    result.femaleTopItems = femaleTopItems;
    result.femaleBottomItems = femaleBottomItems;
    result.femaleItemsById = femaleItemsById;
    result.femaleOutfitSets = femaleOutfitSets;
    result.maleTopItems = maleTopItems;
    result.maleBottomItems = maleBottomItems;
    result.maleItemsById = maleItemsById;
    result.maleOutfitSets = maleOutfitSets;
    result.baseTryonCatalog = {
      female: {
        topItems: clonePlain(femaleTopItems),
        bottomItems: clonePlain(femaleBottomItems),
        itemsById: clonePlain(femaleItemsById),
        outfitSets: clonePlain(femaleOutfitSets)
      },
      male: {
        topItems: clonePlain(maleTopItems),
        bottomItems: clonePlain(maleBottomItems),
        itemsById: clonePlain(maleItemsById),
        outfitSets: clonePlain(maleOutfitSets)
      }
    };
    return result;
  }

  function mergeTryonWardrobe(h5Config, gender, wardrobeData) {
    if (!h5Config || typeof h5Config !== "object") {
      return h5Config;
    }
    var g = (typeof gender === "string" && gender.trim().toLowerCase() === "male") ? "male" : "female";
    var baseCatalog = h5Config.baseTryonCatalog && h5Config.baseTryonCatalog[g]
      ? h5Config.baseTryonCatalog[g]
      : {
        topItems: clonePlain(g === "male" ? (h5Config.maleTopItems || []) : (h5Config.femaleTopItems || [])),
        bottomItems: clonePlain(g === "male" ? (h5Config.maleBottomItems || []) : (h5Config.femaleBottomItems || [])),
        itemsById: clonePlain(g === "male" ? (h5Config.maleItemsById || {}) : (h5Config.femaleItemsById || {})),
        outfitSets: clonePlain(g === "male" ? (h5Config.maleOutfitSets || []) : (h5Config.femaleOutfitSets || []))
      };

    if (!wardrobeData || typeof wardrobeData !== "object") {
      if (g === "male") {
        h5Config.maleTopItems = clonePlain(baseCatalog.topItems || []);
        h5Config.maleBottomItems = clonePlain(baseCatalog.bottomItems || []);
        h5Config.maleItemsById = clonePlain(baseCatalog.itemsById || {});
        h5Config.maleOutfitSets = clonePlain(baseCatalog.outfitSets || []);
      } else {
        h5Config.femaleTopItems = clonePlain(baseCatalog.topItems || []);
        h5Config.femaleBottomItems = clonePlain(baseCatalog.bottomItems || []);
        h5Config.femaleItemsById = clonePlain(baseCatalog.itemsById || {});
        h5Config.femaleOutfitSets = clonePlain(baseCatalog.outfitSets || []);
      }
      return h5Config;
    }

    h5Config.hiddenSetsByGender = h5Config.hiddenSetsByGender || {};
    h5Config.hiddenSetsByGender[g] = Array.isArray(wardrobeData.hiddenSets) ? wardrobeData.hiddenSets : [];

    var baseById = baseCatalog.itemsById || {};

    function buildMergedList(remoteItems, expectedSlot, baseList) {
      if (!Array.isArray(remoteItems) || remoteItems.length === 0) {
        return clonePlain(baseList || []);
      }
      var list = [];
      var seen = {};
      for (var i = 0; i < remoteItems.length; i += 1) {
        var raw = remoteItems[i];
        if (!raw || typeof raw !== "object") continue;
        var hasRawOrig = raw.origPriceUsd !== undefined && raw.origPriceUsd !== null && raw.origPriceUsd !== "" &&
          Number.isFinite(Number(raw.origPriceUsd)) && Number(raw.origPriceUsd) > 0;
        var hasRawPrice = raw.priceUsd !== undefined && raw.priceUsd !== null && raw.priceUsd !== "" &&
          Number.isFinite(Number(raw.priceUsd)) && Number(raw.priceUsd) > 0;
        var norm = normalizeItem(raw);
        if (!norm.itemId || seen[norm.itemId]) continue;
        seen[norm.itemId] = true;

        norm.wearable = true;
        norm.slot = expectedSlot;
        norm.gender = g;

        var builtin = baseById[norm.itemId];
        if (builtin) {
          norm.custom = false;
          norm.status = norm.status || "COMPLETED";
          if (!norm.color && builtin.color) norm.color = builtin.color;
          if ((!norm.tags || norm.tags.length === 0) && Array.isArray(builtin.tags)) {
            norm.tags = builtin.tags.slice();
          }
          if (builtin.rating) norm.rating = builtin.rating;
          if (builtin.silhouette) norm.silhouette = builtin.silhouette;
          if (!norm.nameEn && builtin.nameEn) norm.nameEn = builtin.nameEn;
          if (!norm.nameZh && builtin.nameZh) norm.nameZh = builtin.nameZh;
          if (!norm.thumbUrl && builtin.thumbUrl) norm.thumbUrl = builtin.thumbUrl;
          if (!norm.colorHex && builtin.colorHex) norm.colorHex = builtin.colorHex;
          if (!norm.shadeHex && builtin.shadeHex) norm.shadeHex = builtin.shadeHex;
          if ((!hasRawOrig || !(norm.origPriceUsd > 0)) && builtin.origPriceUsd > 0) {
            norm.origPriceUsd = builtin.origPriceUsd;
          }
          if ((!hasRawPrice || !(norm.priceUsd > 0)) && builtin.priceUsd > 0) {
            norm.priceUsd = builtin.priceUsd;
          }
          if (norm.origPriceUsd < norm.priceUsd) {
            norm.origPriceUsd = norm.priceUsd;
          }
        } else {
          norm.custom = raw.custom !== undefined ? Boolean(raw.custom) : true;
          norm.status = norm.status || "BASE_READY";
          if (!hasRawOrig) {
            norm.origPriceUsd = 39.99;
          }
          if (!hasRawPrice) {
            norm.priceUsd = roundUsd(Math.min(27.99, norm.origPriceUsd));
          }
          if (!(norm.origPriceUsd > 0)) {
            norm.origPriceUsd = 39.99;
          }
          if (!(norm.priceUsd > 0)) {
            norm.priceUsd = roundUsd(Math.min(27.99, norm.origPriceUsd));
          }
          if (norm.origPriceUsd < norm.priceUsd) {
            norm.origPriceUsd = norm.priceUsd;
          }
        }
        list.push(norm);
      }

      if (Array.isArray(baseList)) {
        for (var j = 0; j < baseList.length; j += 1) {
          var bItem = baseList[j];
          if (bItem && bItem.itemId && !seen[bItem.itemId]) {
            seen[bItem.itemId] = true;
            list.push(clonePlain(bItem));
          }
        }
      }
      return list;
    }

    var mergedTops = buildMergedList(wardrobeData.tops, "top", baseCatalog.topItems);
    var mergedBottoms = buildMergedList(wardrobeData.bottoms, "bottom", baseCatalog.bottomItems);
    var mergedById = {};

    for (var ti = 0; ti < mergedTops.length; ti += 1) {
      mergedById[mergedTops[ti].itemId] = mergedTops[ti];
    }
    for (var bi = 0; bi < mergedBottoms.length; bi += 1) {
      mergedById[mergedBottoms[bi].itemId] = mergedBottoms[bi];
    }

    if (g === "male") {
      h5Config.maleTopItems = mergedTops;
      h5Config.maleBottomItems = mergedBottoms;
      h5Config.maleItemsById = mergedById;
      h5Config.maleOutfitSets = clonePlain(baseCatalog.outfitSets || []);
    } else {
      h5Config.femaleTopItems = mergedTops;
      h5Config.femaleBottomItems = mergedBottoms;
      h5Config.femaleItemsById = mergedById;
      h5Config.femaleOutfitSets = clonePlain(baseCatalog.outfitSets || []);
    }
    return h5Config;
  }

  function resolveTierName(tier, defaultLocale) {
    if (!tier || typeof tier !== "object") {
      return "奖品";
    }
    if (typeof tier.prize_name === "string" && tier.prize_name.trim()) {
      return tier.prize_name.trim();
    }
    var i18n = tier.i18n;
    if (i18n && typeof i18n === "object") {
      if (defaultLocale && i18n[defaultLocale] && typeof i18n[defaultLocale].name === "string" && i18n[defaultLocale].name.trim()) {
        return i18n[defaultLocale].name.trim();
      }
      if (i18n.en && typeof i18n.en.name === "string" && i18n.en.name.trim()) {
        return i18n.en.name.trim();
      }
      var locales = Object.keys(i18n);
      for (var i = 0; i < locales.length; i += 1) {
        var entry = i18n[locales[i]];
        if (entry && typeof entry.name === "string" && entry.name.trim()) {
          return entry.name.trim();
        }
      }
    }
    if (typeof tier.prize_id === "string" && tier.prize_id.trim()) {
      return tier.prize_id.trim();
    }
    return "奖品";
  }

  function getTopRewardLabel(activity) {
    var tiers = activity && Array.isArray(activity.tiers) ? activity.tiers : [];
    if (tiers.length === 0) {
      return "丰厚大促好礼";
    }
    var topTier = tiers[0];
    var bestVal = Number.NEGATIVE_INFINITY;
    var hasNumericValue = false;
    for (var i = 0; i < tiers.length; i += 1) {
      var val = tiers[i] && tiers[i].reward ? Number(tiers[i].reward.value) : NaN;
      if (Number.isFinite(val)) {
        if (!hasNumericValue || val > bestVal) {
          hasNumericValue = true;
          bestVal = val;
          topTier = tiers[i];
        }
      }
    }
    return resolveTierName(topTier, activity ? activity.default_locale : undefined);
  }

  function getNoPrizePct(tiers) {
    if (!Array.isArray(tiers) || tiers.length === 0) {
      return 100;
    }
    var sum = 0;
    for (var i = 0; i < tiers.length; i += 1) {
      var prob = tiers[i] ? Number(tiers[i].probability) : 0;
      if (Number.isFinite(prob) && prob > 0) {
        sum += prob * 100;
      }
    }
    return Math.max(0, roundUsd(100 - sum));
  }

  function getGuessRange(origTotalUsd) {
    var raw = Number(origTotalUsd);
    var safeOrig = (Number.isFinite(raw) && raw > 0) ? roundUsd(raw) : 10;
    var step = 0.5;
    var targetMin = Math.max(0.5, safeOrig * 0.45);
    var stepCount = Math.max(1, Math.round((safeOrig - targetMin) / step));
    var maxGuess = roundUsd(Math.max(step * 2, safeOrig));
    var minGuess = roundUsd(Math.max(0.5, maxGuess - stepCount * step));
    if (safeOrig < 1) {
      maxGuess = roundUsd(Math.max(minGuess + step, safeOrig));
    }
    var initialGuess = maxGuess;
    return {
      minGuess: minGuess,
      maxGuess: maxGuess,
      step: step,
      initialGuess: initialGuess
    };
  }

  var GUESS_TITLE_CATALOG = [
    {
      id: "SNIPER_GOD",
      title: "天选定价之神",
      shortLabel: "🎯 定价之神",
      emoji: "🎯",
      rarity: "SSR",
      rarityLabel: "SSR · 传说",
      isSpecial: true,
      gradeHint: "S",
      hint: "猜价与折后价误差 ≤ $0.50 一发入魂解锁"
    },
    {
      id: "HIDDEN_CONNOISSEUR",
      title: "秘境高定鉴赏家",
      shortLabel: "🌟 秘境鉴赏",
      emoji: "🌟",
      rarity: "SSR",
      rarityLabel: "SSR · 传说",
      isSpecial: true,
      gradeHint: "隐藏",
      hint: "穿着任意隐藏羁绊套装完成猜价解锁"
    },
    {
      id: "STREAK_MASTER",
      title: "连击估价大师",
      shortLabel: "⚡ 连击大师",
      emoji: "⚡",
      rarity: "SSR",
      rarityLabel: "SSR · 传说",
      isSpecial: true,
      gradeHint: "连击",
      hint: "连续 2 次猜出 S/A 级解锁"
    },
    {
      id: "BARGAIN_SLAYER",
      title: "刀法如神砍价宗师",
      shortLabel: "✂️ 砍价宗师",
      emoji: "✂️",
      rarity: "SR",
      rarityLabel: "SR · 史诗",
      isSpecial: true,
      gradeHint: "砍价",
      hint: "猜价 ≤ 真实折后价的 50% 解锁"
    },
    {
      id: "LUXURY_APPRAISER",
      title: "豪横高奢鉴定官",
      shortLabel: "💎 高奢鉴定",
      emoji: "💎",
      rarity: "SR",
      rarityLabel: "SR · 史诗",
      isSpecial: true,
      gradeHint: "高奢",
      hint: "猜价 ≥ 原价 98% 且直省 ≥ $10 解锁"
    },
    {
      id: "CALC_PRO",
      title: "省钱人形计算器",
      shortLabel: "👑 人形计算",
      emoji: "👑",
      rarity: "SR",
      rarityLabel: "SR · 史诗",
      isSpecial: false,
      gradeHint: "S",
      hint: "误差 ≤ 5% 达到 S 级解锁"
    },
    {
      id: "GOLD_BUYER",
      title: "大促金牌买手",
      shortLabel: "✨ 金牌买手",
      emoji: "✨",
      rarity: "R",
      rarityLabel: "R · 稀有",
      isSpecial: false,
      gradeHint: "A",
      hint: "误差 ≤ 15% 达到 A 级解锁"
    },
    {
      id: "KOI_BARGAIN",
      title: "天选砍价锦鲤",
      shortLabel: "🔥 砍价锦鲤",
      emoji: "🔥",
      rarity: "R",
      rarityLabel: "R · 稀有",
      isSpecial: false,
      gradeHint: "B",
      hint: "猜价比折后价偏低（B 级）解锁"
    },
    {
      id: "STEAL_HUNTER",
      title: "惊喜捡漏发现官",
      shortLabel: "🎁 捡漏达人",
      emoji: "🎁",
      rarity: "R",
      rarityLabel: "R · 稀有",
      isSpecial: false,
      gradeHint: "B",
      hint: "猜价比折后价偏高（B 级）解锁"
    },
    {
      id: "VIBE_PIONEER",
      title: "气氛组时尚先驱",
      shortLabel: "💫 气氛先驱",
      emoji: "💫",
      rarity: "R",
      rarityLabel: "R · 稀有",
      isSpecial: false,
      gradeHint: "C",
      hint: "完成一次随性估价（C 级）解锁"
    }
  ];

  function getGuessTitleMeta(idOrTitle) {
    var key = String(idOrTitle || "").trim();
    if (!key) return null;
    for (var i = 0; i < GUESS_TITLE_CATALOG.length; i += 1) {
      var item = GUESS_TITLE_CATALOG[i];
      if (item.id === key || item.title === key) {
        return item;
      }
    }
    return null;
  }

  function getGuessTitleShortLabel(idOrTitle) {
    var meta = getGuessTitleMeta(idOrTitle);
    if (meta) return meta.shortLabel;
    var text = String(idOrTitle || "").trim();
    return text.length > 6 ? text.slice(0, 6) : text;
  }

  function computeGuessBeatPct(grade, errorRate, absDiffUsd) {
    if (absDiffUsd <= 0.5) return 99;
    if (grade === "S") {
      return Math.max(92, Math.min(98, Math.round(98 - errorRate * 120)));
    }
    if (grade === "A") {
      return Math.max(80, Math.min(91, Math.round(91 - (errorRate - 0.05) * 110)));
    }
    if (grade === "B") {
      return Math.max(62, Math.min(79, Math.round(79 - (errorRate - 0.15) * 48)));
    }
    return Math.max(51, Math.min(61, Math.round(61 - Math.min(10, (errorRate - 0.5) * 10))));
  }

  function evaluateGuess(guessPrice, origTotalUsd, promoTotalUsd, options) {
    var opts = (options && typeof options === "object") ? options : {};
    var rawOrig = Number(origTotalUsd);
    var safeOrig = (Number.isFinite(rawOrig) && rawOrig >= 0) ? rawOrig : 0;

    var rawPromo = Number(promoTotalUsd);
    var safePromo = (Number.isFinite(rawPromo) && rawPromo >= 0) ? rawPromo : 0;

    var rawGuess = Number(guessPrice);
    var safeGuess = (Number.isFinite(rawGuess) && rawGuess >= 0) ? rawGuess : 0;

    var denom = (Number.isFinite(rawPromo) && rawPromo > 0)
      ? rawPromo
      : (safeOrig > 0 ? safeOrig : 1);

    var absDiffUsd = roundUsd(Math.abs(safeGuess - safePromo));
    var rawError = Math.abs(safeGuess - safePromo) / denom;
    var errorRate = Number.isFinite(rawError) ? Math.max(0, rawError) : 0;
    var errorPct = roundUsd(errorRate * 100);
    var savingsUsd = roundUsd(Math.max(0, safeOrig - safePromo));

    var direction;
    if (safeGuess > safePromo) {
      direction = "high";
    } else if (safeGuess < safePromo) {
      direction = "low";
    } else {
      direction = "exact";
    }

    var grade;
    if (errorRate <= 0.05) {
      grade = "S";
    } else if (errorRate <= 0.15) {
      grade = "A";
    } else if (errorRate <= 0.5) {
      grade = "B";
    } else {
      grade = "C";
    }

    var prevGoodStreak = Math.max(0, Number(opts.prevGoodStreak || 0));
    var hasHiddenSet = Boolean(opts.hasHiddenSet);

    var titleMeta;
    var comment;

    if (safePromo > 0 && absDiffUsd <= 0.5) {
      titleMeta = getGuessTitleMeta("SNIPER_GOD");
      comment = "一发入魂！与真实折后价 $" + safePromo.toFixed(2) + " 仅差 $" + absDiffUsd.toFixed(2) + "，你的定价直觉堪比全站 AI 算法！";
    } else if (hasHiddenSet) {
      titleMeta = getGuessTitleMeta("HIDDEN_CONNOISSEUR");
      comment = "穿出隐藏羁绊还来精准估价，眼光稀缺度直接拉满！本套直省 $" + savingsUsd.toFixed(2) + "，快去拆盒领券叠加吧！";
    } else if ((grade === "S" || grade === "A") && prevGoodStreak >= 1) {
      titleMeta = getGuessTitleMeta("STREAK_MASTER");
      comment = "连续 " + (prevGoodStreak + 1) + " 局稳稳锁定超值区间！误差仅 " + errorPct.toFixed(1) + "%，大促买手界的新晋传说就是你！";
    } else if (safePromo > 0 && safeGuess <= safePromo * 0.5) {
      titleMeta = getGuessTitleMeta("BARGAIN_SLAYER");
      comment = "这刀法太狠了，直接对半再砍！真实折后价 $" + safePromo.toFixed(2) + " 已够划算，拆个盲盒叠券再冲一波最低价！";
    } else if (safeOrig > 0 && safeGuess >= safeOrig * 0.98 && savingsUsd >= 10) {
      titleMeta = getGuessTitleMeta("LUXURY_APPRAISER");
      comment = "你以为这身高定值 $" + safeGuess.toFixed(2) + "，大促折后只要 $" + safePromo.toFixed(2) + "！一眼看穿贵气质感，直接帮你立省 $" + savingsUsd.toFixed(2) + "！";
    } else if (grade === "S") {
      titleMeta = getGuessTitleMeta("CALC_PRO");
      comment = "误差不到 5%！你的时尚定价直觉比大数据还准，今天大促优惠绝对躲不过你的火眼金睛！";
    } else if (grade === "A") {
      titleMeta = getGuessTitleMeta("GOLD_BUYER");
      comment = "一眼锁定超值区间！你的估价稳稳超越大多数玩家，买好货的眼光持续在线！";
    } else if (grade === "B") {
      if (direction === "low") {
        titleMeta = getGuessTitleMeta("KOI_BARGAIN");
        comment = "你把价格砍得超果断！虽然大促价是 $" + safePromo.toFixed(2) + "，但敢出低价的人运气向来不会差，先去拆盒领券再砍一刀！";
      } else {
        titleMeta = getGuessTitleMeta("STEAL_HUNTER");
        comment = "你以为要 $" + safeGuess.toFixed(2) + "，其实大促折后只要 $" + safePromo.toFixed(2) + "！价格低到超乎你的想象——这一轮直接帮你多省 $" + Math.max(0, safeGuess - safePromo).toFixed(2) + "！";
      }
    } else {
      titleMeta = getGuessTitleMeta("VIBE_PIONEER");
      comment = "价格只是数字，你的这套搭配气质直接值 $999！放心去开礼盒，优惠券概率跟大神一模一样！";
    }

    var discountRatioText = "超值特惠";
    if (safeOrig > 0 && safePromo > 0) {
      var ratio = (safePromo / safeOrig) * 10;
      discountRatioText = ratio >= 9.95 ? "原价直选" : ratio.toFixed(1) + " 折";
    }

    var beatPct = computeGuessBeatPct(grade, errorRate, absDiffUsd);

    return {
      guessPrice: roundUsd(safeGuess),
      origTotalUsd: roundUsd(safeOrig),
      promoTotalUsd: roundUsd(safePromo),
      savingsUsd: savingsUsd,
      absDiffUsd: absDiffUsd,
      errorRate: errorRate,
      errorPct: errorPct,
      grade: grade,
      direction: direction,
      titleId: titleMeta.id,
      title: titleMeta.title,
      shortLabel: titleMeta.shortLabel,
      rarity: titleMeta.rarity,
      rarityLabel: titleMeta.rarityLabel,
      isSpecial: Boolean(titleMeta.isSpecial),
      hint: titleMeta.hint,
      beatPct: beatPct,
      comment: comment,
      emotionTag: titleMeta.emoji,
      discountRatioText: discountRatioText
    };
  }

  var H5ConfigAdapter = {
    roundUsd: roundUsd,
    COLOR_MAP: COLOR_MAP,
    FALLBACK_COLOR: FALLBACK_COLOR,
    GUESS_TITLE_CATALOG: GUESS_TITLE_CATALOG,
    getGuessTitleMeta: getGuessTitleMeta,
    getGuessTitleShortLabel: getGuessTitleShortLabel,
    resolveColor: resolveColor,
    inferSlotAndSilhouette: inferSlotAndSilhouette,
    normalizeItem: normalizeItem,
    normalizeOutfitSet: normalizeOutfitSet,
    filterWearableItems: filterWearableItems,
    adaptH5Config: adaptH5Config,
    mergeTryonWardrobe: mergeTryonWardrobe,
    resolveTierName: resolveTierName,
    getTopRewardLabel: getTopRewardLabel,
    getNoPrizePct: getNoPrizePct,
    getGuessRange: getGuessRange,
    evaluateGuess: evaluateGuess
  };

  root.H5ConfigAdapter = H5ConfigAdapter;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = H5ConfigAdapter;
  }
})(typeof window !== "undefined" ? window : globalThis);

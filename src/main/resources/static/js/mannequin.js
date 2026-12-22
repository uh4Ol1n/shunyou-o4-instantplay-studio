(function (globalScope) {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var LAYER_ORDER = [
    "layer-backdrop-glow",
    "mannequin-base",
    "layer-bottom",
    "layer-top",
    "layer-dress",
    "layer-outerwear",
    "layer-depth-shading"
  ];

  var COLOR_FALLBACKS = {
    "燕麦色": { colorHex: "#E6DEC8", shadeHex: "#CFC3A8" },
    "oatmeal": { colorHex: "#E6DEC8", shadeHex: "#CFC3A8" },
    "酒红": { colorHex: "#722F37", shadeHex: "#531F26" },
    "burgundy": { colorHex: "#722F37", shadeHex: "#531F26" },
    "墨绿": { colorHex: "#1F5C4A", shadeHex: "#154134" },
    "forest green": { colorHex: "#1F5C4A", shadeHex: "#154134" },
    "薰衣草紫": { colorHex: "#B8A4D6", shadeHex: "#957EB8" },
    "lavender": { colorHex: "#B8A4D6", shadeHex: "#957EB8" },
    "藏青": { colorHex: "#1D2D50", shadeHex: "#131E38" },
    "navy": { colorHex: "#1D2D50", shadeHex: "#131E38" },
    "焦糖": { colorHex: "#C67D3B", shadeHex: "#9A5D26" },
    "caramel": { colorHex: "#C67D3B", shadeHex: "#9A5D26" },
    "浅粉": { colorHex: "#F2C6CE", shadeHex: "#D9A1AC" },
    "blush": { colorHex: "#F2C6CE", shadeHex: "#D9A1AC" },
    "雾霾蓝": { colorHex: "#6C8EAD", shadeHex: "#4E6F8E" },
    "dusty blue": { colorHex: "#6C8EAD", shadeHex: "#4E6F8E" },
    "象牙白": { colorHex: "#F7F4EA", shadeHex: "#DED8C8" },
    "ivory": { colorHex: "#F7F4EA", shadeHex: "#DED8C8" },
    "黑色": { colorHex: "#22252A", shadeHex: "#121418" },
    "black": { colorHex: "#22252A", shadeHex: "#121418" },
    "浅灰": { colorHex: "#C5C8CE", shadeHex: "#9EA3AB" },
    "light grey": { colorHex: "#C5C8CE", shadeHex: "#9EA3AB" },
    "芥末黄": { colorHex: "#D4A024", shadeHex: "#A67B16" },
    "mustard": { colorHex: "#D4A024", shadeHex: "#A67B16" }
  };

  var DEFAULT_COLOR = { colorHex: "#8E9AAF", shadeHex: "#6B788E" };
  var VALID_SLOTS = { top: true, bottom: true, dress: true, outerwear: true };
  var THUMB_VIEWBOXES = {
    top: "72 86 176 156",
    bottom: "92 198 136 266",
    dress: "72 96 176 314",
    outerwear: "70 90 180 326"
  };
  var thumbCounter = 0;
  var boundStages = typeof WeakSet === "function" ? new WeakSet() : null;

  var TRYON_ASSET_VERSION = "20261221m";
  var TRYON_ASSET_BASE = "assets/tryon/";
  var TRYON_TOP_IDS = ["C004", "C008", "C003", "C071", "C072", "C073", "C074", "C075", "C091", "C111", "C112"];
  var TRYON_BOTTOM_IDS = ["C002", "C006", "C062", "C081", "C082", "C083", "C084", "C085", "C101", "C121", "C122"];

  var MALE_TRYON_ASSET_BASE = "assets/tryon-male/";
  var MALE_TRYON_TOP_IDS = ["C013", "C014", "C018", "T001", "T002", "T003", "T004", "T005", "T006", "T007", "T008"];
  var MALE_TRYON_BOTTOM_IDS = ["M002", "C012", "C016", "K001", "K002", "K003", "K004", "K005", "K006", "K007", "K008"];

  var DEFAULT_HIDDEN_SETS_BY_GENDER = {
    male: [
      {
        setId: "HS_MALE_STAGE",
        gender: "male",
        requiredTopId: "T007",
        requiredBottomId: "K008",
        requiredTraits: ["黑卫衣", "灰背带裤"],
        transformImageUrl: "assets/tryon-male/HIDDEN_STAGE.webp",
        setTitle: "练习生舞台 · 全能偶像",
        hairDesc: "雾感烟灰蓬松中分微卷发配极简银耳骨夹",
        shoesDesc: "黑色质感亮面皮质乐福鞋配黑袜",
        poseDesc: "黑高领银吊牌配烟灰纯白背带西裤聚光定格",
        analysisOverride: {
          styleTag: "🌟 隐藏限定 · 舞台王牌",
          highlights: ["黑色圆领卫衣与烟灰白背带西裤触发隐藏羁绊，造型师已为您换上烟灰蓬松中分、高领银吊牌、亮面黑皮乐福鞋与舞台聚光特效，瞬间开启全能偶像主场！"]
        },
        plazaBadgeText: "✨ 隐藏限定",
        placeholder: false
      },
      {
        setId: "HS_MALE_SUIT",
        gender: "male",
        requiredTopId: "T005",
        requiredBottomId: "K005",
        requiredTraits: ["黑西装", "阔腿西裤"],
        transformImageUrl: "assets/tryon-male/HIDDEN_SUIT.webp",
        setTitle: "午夜流金 · 摩登绅士",
        hairDesc: "微湿露额逗号背头配细金丝链条眼镜与黑金耳饰",
        shoesDesc: "镜面黑漆皮金扣德比皮鞋",
        poseDesc: "流金星芒胸针襟链与香槟金口袋巾绅士定格",
        analysisOverride: {
          styleTag: "🌟 隐藏限定 · 午夜流金",
          highlights: ["黑色单排扣西装与深灰阔腿西裤触发隐藏羁绊，造型师已为您换上露额背头、金丝链条眼镜、流金星芒胸针与黑漆皮德比鞋，气场全开化身暗夜摩登绅士！"]
        },
        plazaBadgeText: "✨ 隐藏限定",
        placeholder: false
      },
      {
        setId: "HS_MALE_CAMPUS",
        gender: "male",
        requiredTopId: "T002",
        requiredBottomId: "K007",
        requiredTraits: ["蓝白运动夹克", "宝蓝运动裤"],
        transformImageUrl: "assets/tryon-male/HIDDEN_CAMPUS.webp",
        setTitle: "盛夏晴空 · 青春返场",
        hairDesc: "浅栗棕蓬松微卷碎盖发配蓝白双杠运动发带",
        shoesDesc: "蓝白双杠中筒袜配蓝白银复古厚底潮鞋",
        poseDesc: "颈挂复古耳机、晴空校园卡与纸飞机徽章书包青春定格",
        analysisOverride: {
          styleTag: "🌟 隐藏限定 · 盛夏晴空",
          highlights: ["蓝白拼色运动校服外套与宝蓝校服裤触发隐藏羁绊，造型师已为您换上栗棕微卷发、运动发带、头戴式耳机、纸飞机徽章书包与复古潮鞋，一秒重返盛夏校园主场！"]
        },
        plazaBadgeText: "✨ 隐藏限定",
        placeholder: false
      }
    ],
    female: [
      {
        setId: "HS_FEMALE_COS",
        gender: "female",
        requiredTopId: "C091",
        requiredBottomId: "C101",
        requiredTraits: ["雾蓝胸衣", "六层蓬蓬裙"],
        transformImageUrl: "assets/tryon/HIDDEN_COS.webp",
        setTitle: "雾蓝瓷偶 · 珍珠茶会",
        hairDesc: "雾蓝蕾丝蝴蝶结珍珠发箍黑长直",
        shoesDesc: "白蕾丝短袜配雾蓝交叉绑带玛丽珍鞋",
        poseDesc: "双手轻提六层蓬蓬裙摆茶会 Pose",
        analysisOverride: {
          styleTag: "🌟 隐藏限定 · 雾蓝瓷偶",
          highlights: ["雾蓝珍珠蕾丝胸衣与六层蕾丝蓬蓬裙触发隐藏羁绊，造型师为您换上瓷偶茶会发型、玛丽珍鞋与轻旋 Pose！"]
        },
        plazaBadgeText: "✨ 隐藏限定",
        placeholder: false
      },
      {
        setId: "HS_FEMALE_HERON",
        gender: "female",
        requiredTopId: "C111",
        requiredBottomId: "C121",
        requiredTraits: ["交领披帛", "藏青流苏裙"],
        transformImageUrl: "assets/tryon/HIDDEN_HERON.webp",
        setTitle: "霜雪白鹭 · 绯樱雅舞",
        hairDesc: "银白高马尾配樱粉绳结发饰",
        shoesDesc: "纯白足袋配冰蓝系带浅木底履",
        poseDesc: "素袖垂立清雅雅舞定格 Pose",
        analysisOverride: {
          styleTag: "🌟 隐藏限定 · 霜雪白鹭",
          highlights: ["月白交领冰蓝披帛与藏青樱粉流苏长裙触发隐藏羁绊，造型师为您换上银白高马尾、浅木底履与清雅雅舞 Pose！"]
        },
        plazaBadgeText: "✨ 隐藏限定",
        placeholder: false
      },
      {
        setId: "HS_FEMALE_LETTER",
        gender: "female",
        requiredTopId: "C112",
        requiredBottomId: "C122",
        requiredTraits: ["冰蓝金边马甲", "云纹荷叶裙"],
        transformImageUrl: "assets/tryon/HIDDEN_LETTER.webp",
        setTitle: "花时来信 · 晴樱漫旅",
        hairDesc: "银白双麻花辫配樱粉丝带草帽",
        shoesDesc: "纯白连裤袜配复古深棕系带短靴",
        poseDesc: "轻扶云纹荷叶裙摆晴旅定格 Pose",
        analysisOverride: {
          styleTag: "🌟 隐藏限定 · 花时来信",
          highlights: ["冰蓝金边樱粉结马甲与云纹荷叶半裙触发隐藏羁绊，造型师为您换上樱粉草帽银发双辫、复古系带短靴与晴旅 Pose！"]
        },
        plazaBadgeText: "✨ 隐藏限定",
        placeholder: false
      }
    ]
  };

  function cloneHiddenSetRule(rule) {
    if (!rule || typeof rule !== "object") return null;
    var copy = {};
    var keys = Object.keys(rule);
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      var v = rule[k];
      if (Array.isArray(v)) {
        copy[k] = v.slice();
      } else if (v && typeof v === "object") {
        var nested = {};
        var nKeys = Object.keys(v);
        for (var j = 0; j < nKeys.length; j += 1) {
          var nk = nKeys[j];
          nested[nk] = Array.isArray(v[nk]) ? v[nk].slice() : v[nk];
        }
        copy[k] = nested;
      } else {
        copy[k] = v;
      }
    }
    return copy;
  }

  function cloneDefaultHiddenSets(gender) {
    var key = gender === "male" ? "male" : "female";
    var list = DEFAULT_HIDDEN_SETS_BY_GENDER[key] || [];
    var out = [];
    for (var i = 0; i < list.length; i += 1) {
      var cloned = cloneHiddenSetRule(list[i]);
      if (cloned) out.push(cloned);
    }
    return out;
  }

  var HIDDEN_UNLOCK_STORAGE_KEY = "ootd_hidden_unlocked";
  var HIDDEN_TRANSFORM_DURATION_MS = 1200;

  function createDefaultGenderWardrobe(gender) {
    var isMale = gender === "male";
    var baseUrl = isMale ? MALE_TRYON_ASSET_BASE : TRYON_ASSET_BASE;
    var topIds = isMale ? MALE_TRYON_TOP_IDS : TRYON_TOP_IDS;
    var bottomIds = isMale ? MALE_TRYON_BOTTOM_IDS : TRYON_BOTTOM_IDS;
    var topSet = {};
    var bottomSet = {};
    var matrixMap = {};
    var i;
    var j;

    for (i = 0; i < topIds.length; i += 1) {
      topSet[topIds[i]] = true;
    }
    for (j = 0; j < bottomIds.length; j += 1) {
      bottomSet[bottomIds[j]] = true;
    }

    var allTops = ["NONE"].concat(topIds);
    var allBottoms = ["NONE"].concat(bottomIds);
    for (i = 0; i < allTops.length; i += 1) {
      for (j = 0; j < allBottoms.length; j += 1) {
        var key = allTops[i] + "_" + allBottoms[j];
        matrixMap[key] = baseUrl + key + ".webp?v=" + TRYON_ASSET_VERSION;
      }
    }

    return {
      topSet: topSet,
      bottomSet: bottomSet,
      matrixMap: matrixMap,
      hiddenSets: cloneDefaultHiddenSets(gender)
    };
  }

  var wardrobeStore = {
    female: createDefaultGenderWardrobe("female"),
    male: createDefaultGenderWardrobe("male")
  };
  var preloadedUrlSet = {};
  var preloadedTryonUrls = false;
  var preloadedMaleTryonUrls = false;

  var state = {
    stageEl: null,
    cardEl: null,
    svgEl: null,
    tryonStageEl: null,
    photoLayers: [],
    activePhotoIdx: 0,
    currentPhotoSrc: "",
    targetPhotoSrc: "",
    photoSeq: 0,
    hitZones: { top: null, bottom: null },
    pendingPillEl: null,
    lastEquippedSlot: "",
    pendingTryonState: {
      pending: false,
      reason: "",
      gender: "female",
      topId: null,
      bottomId: null
    },
    pendingListeners: [],
    hiddenListeners: [],
    lastHiddenSetId: null,
    hiddenTransformTimer: null,
    layers: {},
    presetAngle: 0,
    gender: "female",
    changeTimer: null,
    outerwearVisible: false,
    equipped: {
      top: null,
      bottom: null,
      dress: null,
      outerwear: null
    }
  };

  function isValidHex(val) {
    return typeof val === "string" && /^#[0-9A-Fa-f]{6}$/.test(val.trim());
  }

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }

  function toHexByte(n) {
    var s = clampByte(n).toString(16);
    return s.length === 1 ? "0" + s : s;
  }

  function adjustHex(hex, factor) {
    var clean = hex.trim().slice(1);
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    if (factor < 0) {
      var scale = 1 + factor;
      r *= scale;
      g *= scale;
      b *= scale;
    } else {
      r = r + (255 - r) * factor;
      g = g + (255 - g) * factor;
      b = b + (255 - b) * factor;
    }
    return "#" + toHexByte(r) + toHexByte(g) + toHexByte(b);
  }

  function resolvePalette(itemOrColorHex, maybeShadeHex, fallbackName) {
    var rawColor = "";
    var rawShade = "";
    var colorName = "";

    if (itemOrColorHex && typeof itemOrColorHex === "object") {
      rawColor = itemOrColorHex.colorHex || "";
      rawShade = itemOrColorHex.shadeHex || "";
      colorName = itemOrColorHex.color || "";
    } else {
      rawColor = itemOrColorHex || "";
      rawShade = maybeShadeHex || "";
      colorName = fallbackName || "";
    }

    var colorHex = DEFAULT_COLOR.colorHex;
    var shadeHex = DEFAULT_COLOR.shadeHex;

    if (isValidHex(rawColor)) {
      colorHex = rawColor.trim();
      shadeHex = isValidHex(rawShade) ? rawShade.trim() : adjustHex(colorHex, -0.22);
    } else if (colorName) {
      var key = String(colorName).trim().toLowerCase();
      var mapped = COLOR_FALLBACKS[colorName.trim()] || COLOR_FALLBACKS[key];
      if (mapped) {
        colorHex = mapped.colorHex;
        shadeHex = mapped.shadeHex;
      }
    }

    return {
      colorHex: colorHex,
      shadeHex: shadeHex,
      tintHex: adjustHex(colorHex, 0.24)
    };
  }

  function cloneItem(item) {
    if (!item || typeof item !== "object") return null;
    var copy = {};
    var keys = Object.keys(item);
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      var v = item[k];
      copy[k] = Array.isArray(v) ? v.slice() : v;
    }
    return copy;
  }

  function isReducedMotion() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    try {
      return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (e) {
      return false;
    }
  }

  function createSvgEl(tag, attrs, children) {
    if (typeof document === "undefined") return null;
    var el = typeof document.createElementNS === "function"
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i += 1) {
        var key = keys[i];
        if (attrs[key] !== undefined && attrs[key] !== null) {
          el.setAttribute(key, String(attrs[key]));
        }
      }
    }
    if (Array.isArray(children)) {
      for (var j = 0; j < children.length; j += 1) {
        if (children[j]) el.appendChild(children[j]);
      }
    }
    return el;
  }

  function clearElement(el) {
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function createSequinPattern(id) {
    return createSvgEl("pattern", {
      id: id,
      width: "10",
      height: "10",
      patternUnits: "userSpaceOnUse"
    }, [
      createSvgEl("polygon", { points: "5,1 8.5,5 5,9 1.5,5", fill: "#FFFFFF", "fill-opacity": "0.34" }),
      createSvgEl("polygon", { points: "5,2.4 7,5 5,7.6 3,5", fill: "#FFF7DC", "fill-opacity": "0.42" }),
      createSvgEl("circle", { cx: "1", cy: "1", r: "0.9", fill: "#FFFFFF", "fill-opacity": "0.65" }),
      createSvgEl("circle", { cx: "9", cy: "9", r: "0.8", fill: "#FFFDF5", "fill-opacity": "0.5" })
    ]);
  }

  function createKnitRibPattern(id) {
    return createSvgEl("pattern", {
      id: id,
      width: "6",
      height: "12",
      patternUnits: "userSpaceOnUse"
    }, [
      createSvgEl("line", { x1: "2", y1: "0", x2: "2", y2: "12", stroke: "#FFFFFF", "stroke-width": "1", "stroke-opacity": "0.24" }),
      createSvgEl("line", { x1: "5", y1: "0", x2: "5", y2: "12", stroke: "#000000", "stroke-width": "1", "stroke-opacity": "0.10" })
    ]);
  }

  function createPleatPattern(id) {
    return createSvgEl("pattern", {
      id: id,
      width: "12",
      height: "20",
      patternUnits: "userSpaceOnUse"
    }, [
      createSvgEl("rect", { x: "0", y: "0", width: "5", height: "20", fill: "#FFFFFF", "fill-opacity": "0.14" }),
      createSvgEl("rect", { x: "6", y: "0", width: "4", height: "20", fill: "#000000", "fill-opacity": "0.10" })
    ]);
  }

  function buildDefs() {
    var defs = createSvgEl("defs");

    // Backdrop spotlight halo gradient
    var haloGrad = createSvgEl("radialGradient", { id: "stage-halo-grad", cx: "50%", cy: "44%", r: "54%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#FFF6FA", "stop-opacity": "0.95" }),
      createSvgEl("stop", { offset: "58%", "stop-color": "#F5ECF6", "stop-opacity": "0.48" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#F5ECF6", "stop-opacity": "0" })
    ]);

    // Ground elliptical shadow gradient
    var groundGrad = createSvgEl("radialGradient", { id: "ground-shadow-grad", cx: "50%", cy: "50%", r: "50%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#1E1B2E", "stop-opacity": "0.28" }),
      createSvgEl("stop", { offset: "65%", "stop-color": "#1E1B2E", "stop-opacity": "0.11" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#1E1B2E", "stop-opacity": "0" })
    ]);

    // Neutral mannequin sculptural shading
    var bodyGrad = createSvgEl("linearGradient", { id: "mannequin-body-grad", x1: "18%", y1: "0%", x2: "85%", y2: "100%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#F6F2EA" }),
      createSvgEl("stop", { offset: "52%", "stop-color": "#E6DFD3" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#CEC4B4" })
    ]);

    // Male mannequin sculptural shading
    var bodyGradMale = createSvgEl("linearGradient", { id: "mannequin-body-grad-male", x1: "18%", y1: "0%", x2: "85%", y2: "100%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#DDD9D0" }),
      createSvgEl("stop", { offset: "55%", "stop-color": "#C2BEB5" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#A8A49B" })
    ]);

    var limbGrad = createSvgEl("linearGradient", { id: "mannequin-limb-grad", x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#EFEAE0" }),
      createSvgEl("stop", { offset: "55%", "stop-color": "#DFD7CA" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#C7BDB0" })
    ]);

    var limbGradMale = createSvgEl("linearGradient", { id: "mannequin-limb-grad-male", x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#D6D2C9" }),
      createSvgEl("stop", { offset: "55%", "stop-color": "#BDB9B0" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#A09C93" })
    ]);

    var pedestalGrad = createSvgEl("linearGradient", { id: "mannequin-pedestal-grad", x1: "0%", y1: "0%", x2: "100%", y2: "0%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#3C404B" }),
      createSvgEl("stop", { offset: "48%", "stop-color": "#262932" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#171920" })
    ]);

    // Depth shading overlays
    var depthRimGrad = createSvgEl("linearGradient", { id: "depth-rim-grad", x1: "0%", y1: "15%", x2: "100%", y2: "65%" }, [
      createSvgEl("stop", { offset: "0%", "stop-color": "#FFFFFF", "stop-opacity": "0.24" }),
      createSvgEl("stop", { offset: "45%", "stop-color": "#FFFFFF", "stop-opacity": "0" }),
      createSvgEl("stop", { offset: "100%", "stop-color": "#141624", "stop-opacity": "0.14" })
    ]);

    // Sequin diamond shimmer pattern
    var sequinPattern = createSequinPattern("pattern-sequin-diamond");

    // Knit rib vertical texture pattern
    var ribPattern = createKnitRibPattern("pattern-knit-rib");

    // Pleat fold vertical stripe pattern
    var pleatPattern = createPleatPattern("pattern-pleat-stripe");

    // Soft garment drop-shadow filter
    var softShadow = createSvgEl("filter", {
      id: "garment-soft-shadow",
      x: "-12%",
      y: "-8%",
      width: "124%",
      height: "120%"
    }, [
      createSvgEl("feDropShadow", {
        dx: "0",
        dy: "3",
        stdDeviation: "2.2",
        "flood-color": "#191528",
        "flood-opacity": "0.18"
      })
    ]);

    defs.appendChild(haloGrad);
    defs.appendChild(groundGrad);
    defs.appendChild(bodyGrad);
    defs.appendChild(bodyGradMale);
    defs.appendChild(limbGrad);
    defs.appendChild(limbGradMale);
    defs.appendChild(pedestalGrad);
    defs.appendChild(depthRimGrad);
    defs.appendChild(sequinPattern);
    defs.appendChild(ribPattern);
    defs.appendChild(pleatPattern);
    defs.appendChild(softShadow);
    return defs;
  }

  function renderBackdropGlow(layer) {
    clearElement(layer);
    layer.appendChild(createSvgEl("ellipse", {
      id: "mannequin-halo",
      cx: "160",
      cy: "248",
      rx: "124",
      ry: "206",
      fill: "url(#stage-halo-grad)"
    }));
    layer.appendChild(createSvgEl("circle", {
      cx: "160",
      cy: "220",
      r: "98",
      fill: "none",
      stroke: "#E7DCEB",
      "stroke-width": "1.2",
      "stroke-opacity": "0.65",
      "stroke-dasharray": "4 4"
    }));
    layer.appendChild(createSvgEl("ellipse", {
      id: "mannequin-ground-shadow",
      cx: "160",
      cy: "494",
      rx: "76",
      ry: "11",
      fill: "url(#ground-shadow-grad)"
    }));
  }

  function buildLegsGroup(groupId, variant) {
    var isMale = variant === "male";
    var limbFill = isMale ? "url(#mannequin-limb-grad-male)" : "url(#mannequin-limb-grad)";
    var leftLegPath = isMale
      ? "M 118 246 C 117 284, 121 322, 125 352 C 127 382, 127 412, 134 452 L 128 474 Q 138 479 148 474 L 144 452 C 147 416, 149 384, 150 352 C 152 316, 155 282, 157 254 Z"
      : "M 118 246 C 117 284, 121 322, 125 352 C 127 382, 127 412, 134 452 L 130 473 Q 138 477 146 473 L 144 452 C 147 416, 149 384, 150 352 C 152 316, 155 282, 157 254 Z";
    var rightLegPath = isMale
      ? "M 202 246 C 203 284, 199 322, 195 352 C 193 382, 193 412, 186 452 L 192 474 Q 182 479 172 474 L 176 452 C 173 416, 171 384, 170 352 C 168 316, 165 282, 163 254 Z"
      : "M 202 246 C 203 284, 199 322, 195 352 C 193 382, 193 412, 186 452 L 190 473 Q 182 477 174 473 L 176 452 C 173 416, 171 384, 170 352 C 168 316, 165 282, 163 254 Z";
    return createSvgEl("g", { id: groupId }, [
      // Left leg (neutral elongated fashion mannequin form)
      createSvgEl("path", {
        d: leftLegPath,
        fill: limbFill,
        stroke: "#BEB3A3",
        "stroke-width": "0.9"
      }),
      // Right leg
      createSvgEl("path", {
        d: rightLegPath,
        fill: limbFill,
        stroke: "#BEB3A3",
        "stroke-width": "0.9"
      }),
      // Subtle knee joint sculpting lines
      createSvgEl("path", { d: "M 131 350 Q 138 353 145 350", fill: "none", stroke: "#C9BFB0", "stroke-width": "0.8" }),
      createSvgEl("path", { d: "M 175 350 Q 182 353 189 350", fill: "none", stroke: "#C9BFB0", "stroke-width": "0.8" })
    ]);
  }

  function buildArmsGroup(groupId, variant) {
    var isMale = variant === "male";
    var limbFill = isMale ? "url(#mannequin-limb-grad-male)" : "url(#mannequin-limb-grad)";
    var leftArmPath = isMale
      ? "M 103 121 C 94 134, 88 162, 85 188 C 81 206, 78 222, 76 234 L 71 250 C 72 260, 82 263, 87 255 L 92 235 C 96 220, 100 202, 103 186 C 106 168, 108 152, 111 144 Z"
      : "M 103 121 C 94 134, 88 162, 85 188 C 83 206, 82 222, 82 234 L 79 250 C 80 258, 86 260, 89 254 L 93 235 C 97 220, 100 202, 103 186 C 106 168, 108 152, 111 144 Z";
    var rightArmPath = isMale
      ? "M 217 121 C 226 134, 232 162, 235 188 C 239 206, 242 222, 244 234 L 249 250 C 248 260, 238 263, 233 255 L 228 235 C 224 220, 220 202, 217 186 C 214 168, 212 152, 209 144 Z"
      : "M 217 121 C 226 134, 232 162, 235 188 C 237 206, 238 222, 238 234 L 241 250 C 240 258, 234 260, 231 254 L 227 235 C 223 220, 220 202, 217 186 C 214 168, 212 152, 209 144 Z";
    return createSvgEl("g", { id: groupId }, [
      // Left arm & stylized hand (relaxed studio pose)
      createSvgEl("path", {
        d: leftArmPath,
        fill: limbFill,
        stroke: "#BEB3A3",
        "stroke-width": "0.9"
      }),
      // Right arm & stylized hand
      createSvgEl("path", {
        d: rightArmPath,
        fill: limbFill,
        stroke: "#BEB3A3",
        "stroke-width": "0.9"
      })
    ]);
  }

  function renderMannequinBase(layer) {
    clearElement(layer);

    // Pedestal & stand rod (shared by both body variants)
    var standGroup = createSvgEl("g", { id: "mannequin-stand" }, [
      createSvgEl("path", {
        d: "M 114 489 Q 160 480 206 489 L 210 496 Q 160 505 110 496 Z",
        fill: "url(#mannequin-pedestal-grad)"
      }),
      createSvgEl("ellipse", {
        cx: "160",
        cy: "488",
        rx: "46",
        ry: "6.5",
        fill: "#3E424D",
        stroke: "#5D6373",
        "stroke-width": "0.8"
      }),
      createSvgEl("rect", {
        x: "157",
        y: "452",
        width: "6",
        height: "36",
        rx: "2",
        fill: "#8A8F9B"
      }),
      createSvgEl("ellipse", {
        cx: "160",
        cy: "487",
        rx: "10",
        ry: "2.6",
        fill: "#A6ABB6"
      })
    ]);

    // Female body variant: legs + arms + torso, neck, and abstract geometric head
    var femaleBody = createSvgEl("g", { id: "mannequin-body-female", "class": "mannequin-body variant-female" }, [
      buildLegsGroup("mannequin-legs", "female"),
      buildArmsGroup("mannequin-arms", "female"),
      createSvgEl("g", { id: "mannequin-torso-female" }, [
        // Torso & hip shell
        createSvgEl("path", {
          d: "M 149 108 C 132 110, 112 114, 101 122 C 103 132, 107 139, 111 145 C 115 166, 124 190, 129 208 C 125 224, 119 236, 118 248 Q 160 264 202 248 C 201 236, 195 224, 191 208 C 196 190, 205 166, 209 145 C 213 139, 217 132, 219 122 C 208 114, 188 110, 171 108 Z",
          fill: "url(#mannequin-body-grad)",
          stroke: "#BEB3A3",
          "stroke-width": "1"
        }),
        // Atelier torso center & waist seams
        createSvgEl("line", { x1: "160", y1: "115", x2: "160", y2: "252", stroke: "#D5CCB9", "stroke-width": "0.8", "stroke-dasharray": "3 3" }),
        createSvgEl("path", { d: "M 129 208 Q 160 213 191 208", fill: "none", stroke: "#CEC4B2", "stroke-width": "0.9" }),
        // Neck
        createSvgEl("path", {
          d: "M 150 75 L 150 109 Q 160 116 170 109 L 170 75 Z",
          fill: "url(#mannequin-limb-grad)",
          stroke: "#BEB3A3",
          "stroke-width": "0.9"
        }),
        // Neck cap seam
        createSvgEl("path", { d: "M 148 109 Q 160 117 172 109", fill: "none", stroke: "#B5AA99", "stroke-width": "1" }),
        // Neutral geometric sculpted head (egg silhouette, zero facial features)
        createSvgEl("ellipse", {
          cx: "160",
          cy: "54",
          rx: "17.5",
          ry: "23.5",
          fill: "url(#mannequin-body-grad)",
          stroke: "#BEB3A3",
          "stroke-width": "1"
        }),
        // Minimalist sculptural plane highlight on head
        createSvgEl("path", {
          d: "M 150 38 C 146 46, 146 60, 151 70",
          fill: "none",
          stroke: "#FFFFFF",
          "stroke-width": "1.6",
          "stroke-opacity": "0.55",
          "stroke-linecap": "round"
        })
      ])
    ]);

    // Male body variant: broader shoulder shell with atelier seams
    var maleBody = createSvgEl("g", { id: "mannequin-body-male", "class": "mannequin-body variant-male" }, [
      buildLegsGroup("mannequin-legs-male", "male"),
      buildArmsGroup("mannequin-arms-male", "male"),
      createSvgEl("g", { id: "mannequin-torso-male" }, [
        // Broader torso & hip shell
        createSvgEl("path", {
          d: "M 149 108 C 130 109, 112 112, 101 122 C 104 133, 109 140, 113 148 C 117 168, 122 190, 124 208 C 122 224, 121 236, 122 248 Q 160 260 198 248 C 199 236, 198 224, 196 208 C 198 190, 203 168, 207 148 C 211 140, 216 133, 219 122 C 208 112, 190 109, 171 108 Z",
          fill: "url(#mannequin-body-grad-male)",
          stroke: "#BEB3A3",
          "stroke-width": "1"
        }),
        // Atelier torso center, waist, and chest seams
        createSvgEl("line", { x1: "160", y1: "115", x2: "160", y2: "250", stroke: "#D5CCB9", "stroke-width": "0.8", "stroke-dasharray": "3 3" }),
        createSvgEl("path", { d: "M 124 208 Q 160 210 196 208", fill: "none", stroke: "#CEC4B2", "stroke-width": "0.9" }),
        createSvgEl("path", { d: "M 132 152 Q 160 158 188 152", fill: "none", stroke: "#CEC4B2", "stroke-width": "0.9" }),
        // Neck
        createSvgEl("path", {
          d: "M 146 74 L 146 109 Q 160 118 174 109 L 174 74 Z",
          fill: "url(#mannequin-limb-grad-male)",
          stroke: "#BEB3A3",
          "stroke-width": "0.9"
        }),
        // Neck cap seam
        createSvgEl("path", { d: "M 144 109 Q 160 119 176 109", fill: "none", stroke: "#B5AA99", "stroke-width": "1" }),
        // Neutral geometric sculpted head (square jaw silhouette, zero facial features)
        createSvgEl("path", {
          d: "M 160 33 C 171 33, 178 41, 178 52 C 178 62, 174 70, 168 75 L 152 75 C 146 70, 142 62, 142 52 C 142 41, 149 33, 160 33 Z",
          fill: "url(#mannequin-body-grad-male)",
          stroke: "#BEB3A3",
          "stroke-width": "1"
        }),
        // Minimalist sculptural plane highlight on head
        createSvgEl("path", {
          d: "M 150 38 C 146 45, 146 57, 151 66",
          fill: "none",
          stroke: "#FFFFFF",
          "stroke-width": "1.6",
          "stroke-opacity": "0.55",
          "stroke-linecap": "round"
        })
      ])
    ]);

    layer.appendChild(standGroup);
    layer.appendChild(femaleBody);
    layer.appendChild(maleBody);
  }

  function renderDepthShading(layer) {
    clearElement(layer);
    layer.setAttribute("pointer-events", "none");

    // Female depth overlay
    var femaleDepth = createSvgEl("g", { id: "mannequin-depth-female", "class": "mannequin-depth variant-female" }, [
      createSvgEl("path", {
        id: "depth-body-overlay",
        d: "M 149 109 C 130 111, 108 116, 98 123 C 102 150, 118 190, 125 212 C 120 232, 115 248, 116 266 L 128 386 L 192 386 L 204 266 C 205 248, 200 232, 195 212 C 202 190, 218 150, 222 123 C 212 116, 190 111, 171 109 Z",
        fill: "url(#depth-rim-grad)",
        "fill-opacity": "0.42"
      }),
      // Subtle studio rim highlight along left shoulder & collarbone
      createSvgEl("path", {
        d: "M 145 113 C 128 115, 112 119, 103 126",
        fill: "none",
        stroke: "#FFFFFF",
        "stroke-width": "1.8",
        "stroke-opacity": "0.45",
        "stroke-linecap": "round"
      })
    ]);

    // Male depth overlay
    var maleDepth = createSvgEl("g", { id: "mannequin-depth-male", "class": "mannequin-depth variant-male" }, [
      createSvgEl("path", {
        id: "depth-body-overlay-male",
        d: "M 149 109 C 130 110, 110 114, 100 123 C 104 150, 118 190, 122 212 C 119 232, 118 248, 120 266 L 128 386 L 192 386 L 200 266 C 202 248, 201 232, 198 212 C 202 190, 216 150, 220 123 C 210 114, 190 110, 171 109 Z",
        fill: "url(#depth-rim-grad)",
        "fill-opacity": "0.42"
      }),
      // Subtle studio rim highlight along left shoulder & collarbone
      createSvgEl("path", {
        d: "M 145 113 C 128 115, 112 119, 103 126",
        fill: "none",
        stroke: "#FFFFFF",
        "stroke-width": "1.8",
        "stroke-opacity": "0.45",
        "stroke-linecap": "round"
      })
    ]);

    layer.appendChild(femaleDepth);
    layer.appendChild(maleDepth);
  }

  // =========================================================================
  // GARMENT VECTOR BUILDERS (18 SILHOUETTES, 3-TONE SHADING)
  // =========================================================================

  function addNodes(group, specs) {
    for (var i = 0; i < specs.length; i += 1) {
      var s = specs[i];
      group.appendChild(createSvgEl(s.tag, s.attrs));
    }
    return group;
  }

  function createGarmentRootGroup(slot, silhouette, options) {
    var attrs = {
      "data-slot": slot,
      "data-silhouette": silhouette
    };
    if (!options || !options.omitFilter) {
      attrs.filter = "url(#garment-soft-shadow)";
    }
    return createSvgEl("g", attrs);
  }

  function patternUrl(options, name) {
    var prefix = (options && options.patternPrefix) ? options.patternPrefix : "";
    return "url(#" + prefix + name + ")";
  }

  function buildTopGroup(silhouette, p, options) {
    var g = createGarmentRootGroup("top", silhouette, options);
    var c = p.colorHex;
    var sh = p.shadeHex;
    var hi = p.tintHex;

    if (silhouette === "sequin_top") {
      return addNodes(g, [
        // Sleeveless / structured cap-shoulder evening bodice
        { tag: "path", attrs: {
          d: "M 140 111 Q 160 128 180 111 L 216 121 L 209 149 C 204 170, 196 194, 193 218 Q 160 223 127 218 C 124 194, 116 170, 111 149 L 104 121 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Shade side darts for 3-tone depth
        { tag: "path", attrs: {
          d: "M 111 149 C 118 172, 124 194, 127 218 L 136 219 C 132 194, 126 168, 122 146 Z",
          fill: sh, "fill-opacity": "0.38"
        }},
        { tag: "path", attrs: {
          d: "M 209 149 C 202 172, 196 194, 193 218 L 184 219 C 188 194, 194 168, 198 146 Z",
          fill: sh, "fill-opacity": "0.45"
        }},
        // Sequin diamond pattern overlay
        { tag: "path", attrs: {
          d: "M 140 111 Q 160 128 180 111 L 216 121 L 209 149 C 204 170, 196 194, 193 218 Q 160 223 127 218 C 124 194, 116 170, 111 149 L 104 121 Z",
          fill: patternUrl(options, "pattern-sequin-diamond")
        }},
        // Crisp specular highlight fold & neckline trim
        { tag: "path", attrs: { d: "M 140 111 Q 160 128 180 111", fill: "none", stroke: hi, "stroke-width": "2" }},
        { tag: "path", attrs: { d: "M 146 138 Q 154 168 150 206", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.5", "stroke-opacity": "0.45", "stroke-linecap": "round" }}
      ]);
    }

    if (silhouette === "tee") {
      return addNodes(g, [
        // Main relaxed tee + short sleeves
        { tag: "path", attrs: {
          d: "M 143 109 Q 160 124 177 109 L 219 121 L 234 163 L 215 170 L 208 150 C 203 174, 197 198, 195 223 Q 160 228 125 223 C 123 198, 117 174, 112 150 L 105 170 L 86 163 L 101 121 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Side shadow fold
        { tag: "path", attrs: {
          d: "M 208 150 C 203 174, 197 198, 195 223 L 184 224 C 188 198, 193 170, 198 148 Z",
          fill: sh, "fill-opacity": "0.35"
        }},
        // Ribbed crew neckband
        { tag: "path", attrs: {
          d: "M 142 109 Q 160 126 178 109",
          fill: "none", stroke: sh, "stroke-width": "3.2", "stroke-linecap": "round"
        }},
        // Highlight folds
        { tag: "path", attrs: { d: "M 134 142 C 138 168, 141 190, 140 214", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.6", "stroke-opacity": "0.28", "stroke-linecap": "round" }},
        { tag: "path", attrs: { d: "M 103 126 L 93 158", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.4", "stroke-opacity": "0.25", "stroke-linecap": "round" }}
      ]);
    }

    if (silhouette === "hoodie") {
      return addNodes(g, [
        // Hood collar behind neck
        { tag: "path", attrs: {
          d: "M 136 112 C 134 94, 146 86, 160 86 C 174 86, 186 94, 184 112 Q 160 126 136 112 Z",
          fill: sh, stroke: sh, "stroke-width": "1"
        }},
        // Main body + long sleeves
        { tag: "path", attrs: {
          d: "M 140 110 Q 160 125 180 110 L 221 121 C 231 152, 237 192, 240 229 L 224 233 C 220 202, 215 172, 210 149 C 204 176, 199 202, 197 229 L 123 229 C 121 202, 116 176, 110 149 C 105 172, 100 202, 96 233 L 80 229 C 83 192, 89 152, 99 121 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Ribbed hem & cuffs
        { tag: "rect", attrs: { x: "123", y: "221", width: "74", height: "11", rx: "3", fill: sh }},
        { tag: "rect", attrs: { x: "79", y: "224", width: "17", height: "9", rx: "2", fill: sh, transform: "rotate(7 87 228)" }},
        { tag: "rect", attrs: { x: "224", y: "224", width: "17", height: "9", rx: "2", fill: sh, transform: "rotate(-7 232 228)" }},
        // Kangaroo pocket
        { tag: "path", attrs: {
          d: "M 138 179 L 182 179 L 188 214 L 132 214 Z",
          fill: sh, "fill-opacity": "0.26", stroke: sh, "stroke-width": "1"
        }},
        // Hood front rim & drawstrings
        { tag: "path", attrs: { d: "M 140 110 Q 160 128 180 110", fill: "none", stroke: hi, "stroke-width": "2.4" }},
        { tag: "line", attrs: { x1: "153", y1: "122", x2: "152", y2: "154", stroke: "#F7F4EA", "stroke-width": "1.8", "stroke-linecap": "round" }},
        { tag: "line", attrs: { x1: "167", y1: "122", x2: "168", y2: "154", stroke: "#F7F4EA", "stroke-width": "1.8", "stroke-linecap": "round" }},
        // Soft volume highlight
        { tag: "path", attrs: { d: "M 132 136 Q 134 166 130 204", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.6", "stroke-opacity": "0.28", "stroke-linecap": "round" }}
      ]);
    }

    if (silhouette === "polo") {
      return addNodes(g, [
        // Main knit polo + short sleeves
        { tag: "path", attrs: {
          d: "M 144 109 L 160 122 L 176 109 L 218 121 L 232 162 L 214 168 L 208 148 C 203 172, 196 196, 194 220 Q 160 224 126 220 C 124 196, 117 172, 112 148 L 106 168 L 88 162 L 102 121 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Knit texture subtle shading
        { tag: "path", attrs: {
          d: "M 144 109 L 160 122 L 176 109 L 218 121 L 208 148 C 203 172, 196 196, 194 220 Q 160 224 126 220 C 124 196, 117 172, 112 148 L 102 121 Z",
          fill: patternUrl(options, "pattern-knit-rib"), "fill-opacity": "0.45"
        }},
        // Polo collar flaps
        { tag: "polygon", attrs: { points: "144,108 159,122 147,131 139,115", fill: hi, stroke: sh, "stroke-width": "1" }},
        { tag: "polygon", attrs: { points: "176,108 161,122 173,131 181,115", fill: hi, stroke: sh, "stroke-width": "1" }},
        // Half placket + buttons
        { tag: "rect", attrs: { x: "156.5", y: "121", width: "7", height: "35", rx: "2", fill: sh, "fill-opacity": "0.38", stroke: sh, "stroke-width": "0.8" }},
        { tag: "circle", attrs: { cx: "160", cy: "133", r: "1.6", fill: "#FAF7F0" }},
        { tag: "circle", attrs: { cx: "160", cy: "147", r: "1.6", fill: "#FAF7F0" }},
        // Ribbed sleeve cuffs
        { tag: "path", attrs: { d: "M 88 160 L 106 166", stroke: sh, "stroke-width": "3", "stroke-linecap": "round" }},
        { tag: "path", attrs: { d: "M 232 160 L 214 166", stroke: sh, "stroke-width": "3", "stroke-linecap": "round" }}
      ]);
    }

    // Default top: "shirt" (Satin / Oxford tailored button-down)
    return addNodes(g, [
      // Shirt body + long sleeves
      { tag: "path", attrs: {
        d: "M 145 108 L 160 128 L 175 108 L 220 121 C 231 154, 237 192, 239 231 L 224 234 C 220 202, 214 172, 209 148 C 204 174, 197 198, 194 221 Q 160 227 126 221 C 123 198, 116 174, 111 148 C 106 172, 100 202, 96 234 L 81 231 C 83 192, 89 154, 100 121 Z",
        fill: c, stroke: sh, "stroke-width": "1.2"
      }},
      // Right-side shadow drape
      { tag: "path", attrs: {
        d: "M 209 148 C 204 174, 197 198, 194 221 L 182 223 C 186 196, 192 170, 197 146 Z",
        fill: sh, "fill-opacity": "0.32"
      }},
      // Pointed shirt collar
      { tag: "polygon", attrs: { points: "145,107 159,128 147,134 139,116", fill: hi, stroke: sh, "stroke-width": "1" }},
      { tag: "polygon", attrs: { points: "175,107 161,128 173,134 181,116", fill: hi, stroke: sh, "stroke-width": "1" }},
      // Center placket & buttons
      { tag: "rect", attrs: { x: "157", y: "128", width: "6", height: "94", fill: sh, "fill-opacity": "0.24" }},
      { tag: "circle", attrs: { cx: "160", cy: "142", r: "1.5", fill: "#FFFDF8" }},
      { tag: "circle", attrs: { cx: "160", cy: "162", r: "1.5", fill: "#FFFDF8" }},
      { tag: "circle", attrs: { cx: "160", cy: "182", r: "1.5", fill: "#FFFDF8" }},
      { tag: "circle", attrs: { cx: "160", cy: "202", r: "1.5", fill: "#FFFDF8" }},
      // Cuffs
      { tag: "path", attrs: { d: "M 81 226 L 97 229 L 96 235 L 80 232 Z", fill: hi, stroke: sh, "stroke-width": "0.9" }},
      { tag: "path", attrs: { d: "M 239 226 L 223 229 L 224 235 L 240 232 Z", fill: hi, stroke: sh, "stroke-width": "0.9" }},
      // Satin diagonal sheen folds
      { tag: "path", attrs: { d: "M 131 136 C 138 158, 144 182, 138 212", fill: "none", stroke: "#FFFFFF", "stroke-width": "2", "stroke-opacity": "0.34", "stroke-linecap": "round" }},
      { tag: "path", attrs: { d: "M 178 148 C 176 172, 179 192, 184 210", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.3", "stroke-opacity": "0.24", "stroke-linecap": "round" }}
    ]);
  }

  function buildBottomGroup(silhouette, p, options) {
    var g = createGarmentRootGroup("bottom", silhouette, options);
    var c = p.colorHex;
    var sh = p.shadeHex;
    var hi = p.tintHex;

    if (silhouette === "pleated_skirt") {
      return addNodes(g, [
        // A-line flowing skirt body
        { tag: "path", attrs: {
          d: "M 129 206 L 191 206 L 224 386 Q 160 398 96 386 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Pleat light/shadow stripes
        { tag: "path", attrs: {
          d: "M 129 206 L 191 206 L 224 386 Q 160 398 96 386 Z",
          fill: patternUrl(options, "pattern-pleat-stripe")
        }},
        // Radiating crisp accordion pleat lines
        { tag: "line", attrs: { x1: "136", y1: "216", x2: "112", y2: "387", stroke: sh, "stroke-width": "1", "stroke-opacity": "0.7" }},
        { tag: "line", attrs: { x1: "145", y1: "216", x2: "130", y2: "389", stroke: "#FFFFFF", "stroke-width": "1.1", "stroke-opacity": "0.32" }},
        { tag: "line", attrs: { x1: "153", y1: "216", x2: "146", y2: "391", stroke: sh, "stroke-width": "1", "stroke-opacity": "0.65" }},
        { tag: "line", attrs: { x1: "160", y1: "216", x2: "160", y2: "392", stroke: "#FFFFFF", "stroke-width": "1.2", "stroke-opacity": "0.36" }},
        { tag: "line", attrs: { x1: "167", y1: "216", x2: "174", y2: "391", stroke: sh, "stroke-width": "1", "stroke-opacity": "0.65" }},
        { tag: "line", attrs: { x1: "175", y1: "216", x2: "190", y2: "389", stroke: "#FFFFFF", "stroke-width": "1.1", "stroke-opacity": "0.3" }},
        { tag: "line", attrs: { x1: "184", y1: "216", x2: "208", y2: "387", stroke: sh, "stroke-width": "1", "stroke-opacity": "0.7" }},
        // High-waist band
        { tag: "rect", attrs: { x: "128", y: "204", width: "64", height: "12", rx: "2", fill: sh }}
      ]);
    }

    if (silhouette === "jogger") {
      return addNodes(g, [
        // Tapered relaxed cargo legs
        { tag: "path", attrs: {
          d: "M 127 207 L 193 207 C 204 242, 206 286, 198 342 L 191 444 L 171 444 L 166 346 L 160 272 L 154 346 L 149 444 L 129 444 L 122 342 C 114 286, 116 242, 127 207 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Elastic waistband + drawstring
        { tag: "rect", attrs: { x: "127", y: "205", width: "66", height: "12", rx: "3", fill: sh }},
        { tag: "path", attrs: { d: "M 155 212 Q 160 224 157 232 M 165 212 Q 162 224 164 231", fill: "none", stroke: "#F5F2EA", "stroke-width": "1.3", "stroke-linecap": "round" }},
        // Cargo side pockets
        { tag: "rect", attrs: { x: "118", y: "276", width: "16", height: "34", rx: "2.5", fill: sh, "fill-opacity": "0.35", stroke: sh, "stroke-width": "1" }},
        { tag: "rect", attrs: { x: "186", y: "276", width: "16", height: "34", rx: "2.5", fill: sh, "fill-opacity": "0.35", stroke: sh, "stroke-width": "1" }},
        // Elastic ankle cuffs
        { tag: "rect", attrs: { x: "129", y: "438", width: "20", height: "11", rx: "3", fill: sh }},
        { tag: "rect", attrs: { x: "171", y: "438", width: "20", height: "11", rx: "3", fill: sh }},
        // Knee fold highlights
        { tag: "path", attrs: { d: "M 131 336 Q 139 341 147 336", fill: "none", stroke: hi, "stroke-width": "1.4" }},
        { tag: "path", attrs: { d: "M 173 336 Q 181 341 189 336", fill: "none", stroke: hi, "stroke-width": "1.4" }}
      ]);
    }

    if (silhouette === "jeans") {
      return addNodes(g, [
        // Straight-leg denim silhouette
        { tag: "path", attrs: {
          d: "M 127 207 L 193 207 C 202 244, 200 290, 197 346 L 195 452 L 172 452 L 166 346 L 160 270 L 154 346 L 148 452 L 125 452 L 123 346 C 120 290, 118 244, 127 207 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Waistband & fly
        { tag: "rect", attrs: { x: "127", y: "205", width: "66", height: "11", rx: "2", fill: sh }},
        { tag: "circle", attrs: { cx: "160", cy: "210.5", r: "2", fill: "#D4B475" }},
        { tag: "path", attrs: { d: "M 160 216 L 160 248 Q 160 255 154 256", fill: "none", stroke: hi, "stroke-width": "1.2", "stroke-dasharray": "3 2" }},
        // Front 5-pocket curved arcs
        { tag: "path", attrs: { d: "M 125 224 Q 138 232 142 217", fill: "none", stroke: hi, "stroke-width": "1.2" }},
        { tag: "path", attrs: { d: "M 195 224 Q 182 232 178 217", fill: "none", stroke: hi, "stroke-width": "1.2" }},
        // Denim thigh sheen & inner shadow
        { tag: "path", attrs: { d: "M 136 254 L 135 344", fill: "none", stroke: "#FFFFFF", "stroke-width": "3.2", "stroke-opacity": "0.18", "stroke-linecap": "round" }},
        { tag: "path", attrs: { d: "M 184 254 L 185 344", fill: "none", stroke: "#FFFFFF", "stroke-width": "2.6", "stroke-opacity": "0.16", "stroke-linecap": "round" }}
      ]);
    }

    if (silhouette === "leggings") {
      return addNodes(g, [
        // Second-skin high-waist yoga leggings
        { tag: "path", attrs: {
          d: "M 128 198 L 192 198 C 202 238, 200 288, 195 348 L 187 450 L 175 450 L 168 348 L 160 264 L 152 348 L 145 450 L 133 450 L 125 348 C 120 288, 118 238, 128 198 Z",
          fill: c, stroke: sh, "stroke-width": "1.1"
        }},
        // High-rise contoured waistband
        { tag: "path", attrs: {
          d: "M 128 198 L 192 198 L 194 216 Q 160 221 126 216 Z",
          fill: sh, "fill-opacity": "0.55"
        }},
        // Sculpted athletic side-seam highlights
        { tag: "path", attrs: { d: "M 128 224 C 124 276, 128 326, 134 442", fill: "none", stroke: hi, "stroke-width": "1.2", "stroke-opacity": "0.65" }},
        { tag: "path", attrs: { d: "M 192 224 C 196 276, 192 326, 186 442", fill: "none", stroke: hi, "stroke-width": "1.2", "stroke-opacity": "0.55" }}
      ]);
    }

    // Default bottom: "trousers" (High-Waist Wide-Leg Tailored Trousers)
    return addNodes(g, [
      // Wide-leg flowing trousers
      { tag: "path", attrs: {
        d: "M 127 205 L 193 205 C 204 246, 207 302, 206 456 L 168 456 L 162 288 L 160 272 L 158 288 L 152 456 L 114 456 C 113 302, 116 246, 127 205 Z",
        fill: c, stroke: sh, "stroke-width": "1.2"
      }},
      // Inner leg shadow
      { tag: "path", attrs: {
        d: "M 160 272 L 152 456 L 144 456 L 153 272 Z",
        fill: sh, "fill-opacity": "0.35"
      }},
      { tag: "path", attrs: {
        d: "M 160 272 L 168 456 L 176 456 L 167 272 Z",
        fill: sh, "fill-opacity": "0.35"
      }},
      // Tailored waistband + belt tab
      { tag: "rect", attrs: { x: "127", y: "204", width: "66", height: "13", rx: "2", fill: sh }},
      { tag: "rect", attrs: { x: "154", y: "205", width: "12", height: "11", rx: "1.5", fill: hi, stroke: sh, "stroke-width": "0.8" }},
      // Crisp tailored center creases
      { tag: "line", attrs: { x1: "137", y1: "226", x2: "132", y2: "450", stroke: "#FFFFFF", "stroke-width": "1.3", "stroke-opacity": "0.28" }},
      { tag: "line", attrs: { x1: "183", y1: "226", x2: "188", y2: "450", stroke: "#FFFFFF", "stroke-width": "1.3", "stroke-opacity": "0.28" }}
    ]);
  }

  function buildDressGroup(silhouette, p, options) {
    var g = createGarmentRootGroup("dress", silhouette, options);
    var c = p.colorHex;
    var sh = p.shadeHex;
    var hi = p.tintHex;

    if (silhouette === "knit_dress") {
      return addNodes(g, [
        // Long-sleeve fitted column-to-A-line knit midi dress
        { tag: "path", attrs: {
          d: "M 146 105 Q 160 112 174 105 L 178 113 L 219 122 C 230 154, 236 192, 239 231 L 224 234 C 220 202, 214 172, 209 148 C 203 176, 195 198, 193 216 C 204 268, 208 326, 206 384 Q 160 393 114 384 C 112 326, 116 268, 127 216 C 125 198, 117 176, 111 148 C 106 172, 100 202, 96 234 L 81 231 C 84 192, 90 154, 101 122 L 142 113 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Knit vertical rib texture
        { tag: "path", attrs: {
          d: "M 142 113 L 178 113 L 209 148 C 203 176, 195 198, 193 216 C 204 268, 208 326, 206 384 Q 160 393 114 384 C 112 326, 116 268, 127 216 C 125 198, 117 176, 111 148 Z",
          fill: patternUrl(options, "pattern-knit-rib")
        }},
        // Mock turtleneck collar
        { tag: "rect", attrs: { x: "145", y: "102", width: "30", height: "12", rx: "4", fill: sh }},
        // Waist knit contour & side shadow
        { tag: "path", attrs: { d: "M 127 214 Q 160 222 193 214", fill: "none", stroke: sh, "stroke-width": "2" }},
        { tag: "path", attrs: { d: "M 136 226 C 132 276, 130 326, 131 376", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.8", "stroke-opacity": "0.26", "stroke-linecap": "round" }}
      ]);
    }

    if (silhouette === "linen_set") {
      return addNodes(g, [
        // Cropped sleeveless resort linen top
        { tag: "path", attrs: {
          d: "M 142 110 L 160 132 L 178 110 L 200 119 L 202 150 C 198 168, 194 182, 192 196 Q 160 201 128 196 C 126 182, 122 168, 118 150 L 120 119 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Wide-leg linen resort palazzo pants
        { tag: "path", attrs: {
          d: "M 127 204 L 193 204 C 206 246, 212 318, 212 428 L 168 428 L 161 284 L 160 272 L 159 284 L 152 428 L 108 428 C 108 318, 114 246, 127 204 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Waistband tie & resort detail
        { tag: "rect", attrs: { x: "127", y: "202", width: "66", height: "12", rx: "2", fill: sh }},
        { tag: "path", attrs: { d: "M 154 210 Q 160 226 155 240 M 166 210 Q 162 226 167 239", fill: "none", stroke: hi, "stroke-width": "1.6", "stroke-linecap": "round" }},
        // Linen fold highlights
        { tag: "path", attrs: { d: "M 134 234 L 124 416", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.6", "stroke-opacity": "0.3" }},
        { tag: "path", attrs: { d: "M 186 234 L 196 416", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.6", "stroke-opacity": "0.3" }}
      ]);
    }

    // Default dress: "midi_dress" (French Floral Midi Dress)
    var nodes = [
      // Romantic sweetheart bodice + puff short sleeves + flowing midi skirt
      { tag: "path", attrs: {
        d: "M 140 113 Q 152 126 160 120 Q 168 126 180 113 L 216 121 C 224 134, 226 150, 221 161 L 207 156 C 203 176, 196 196, 192 212 C 210 264, 222 326, 218 392 Q 160 406 102 392 C 98 326, 110 264, 128 212 C 124 196, 117 176, 113 156 L 99 161 C 94 150, 96 134, 104 121 Z",
        fill: c, stroke: sh, "stroke-width": "1.2"
      }},
      // Waist ruching + soft skirt fold shadows
      { tag: "path", attrs: { d: "M 128 212 Q 160 220 192 212", fill: "none", stroke: sh, "stroke-width": "2" }},
      { tag: "path", attrs: { d: "M 142 224 C 136 280, 126 334, 120 392", fill: "none", stroke: sh, "stroke-width": "1.2", "stroke-opacity": "0.45" }},
      { tag: "path", attrs: { d: "M 178 224 C 184 280, 194 334, 200 392", fill: "none", stroke: sh, "stroke-width": "1.2", "stroke-opacity": "0.45" }},
      { tag: "path", attrs: { d: "M 159 224 C 158 282, 159 338, 160 396", fill: "none", stroke: "#FFFFFF", "stroke-width": "2", "stroke-opacity": "0.3" }}
    ];
    addNodes(g, nodes);

    // Vector floral accents (tiny 5-petal blossoms scattered gracefully on bodice & skirt)
    var blooms = [
      [142, 154], [176, 166], [154, 192],
      [136, 250], [174, 246], [156, 286],
      [124, 314], [186, 304], [148, 344],
      [172, 356], [122, 368], [194, 366]
    ];
    for (var b = 0; b < blooms.length; b += 1) {
      var bx = blooms[b][0];
      var by = blooms[b][1];
      var bloom = createSvgEl("g", { transform: "translate(" + bx + "," + by + ")" }, [
        createSvgEl("circle", { cx: "0", cy: "-2.6", r: "1.6", fill: "#FFFDF8", "fill-opacity": "0.82" }),
        createSvgEl("circle", { cx: "2.5", cy: "-0.8", r: "1.6", fill: "#FFFDF8", "fill-opacity": "0.82" }),
        createSvgEl("circle", { cx: "1.6", cy: "2.2", r: "1.6", fill: "#FFFDF8", "fill-opacity": "0.82" }),
        createSvgEl("circle", { cx: "-1.6", cy: "2.2", r: "1.6", fill: "#FFFDF8", "fill-opacity": "0.82" }),
        createSvgEl("circle", { cx: "-2.5", cy: "-0.8", r: "1.6", fill: "#FFFDF8", "fill-opacity": "0.82" }),
        createSvgEl("circle", { cx: "0", cy: "0", r: "1.3", fill: sh })
      ]);
      g.appendChild(bloom);
    }
    return g;
  }

  function buildOuterwearGroup(silhouette, p, options) {
    var g = createGarmentRootGroup("outerwear", silhouette, options);
    var c = p.colorHex;
    var sh = p.shadeHex;
    var hi = p.tintHex;

    // ALL outerwear silhouettes keep a clear open center (x ~ 146..174) so inner top/bottom/dress shows cleanly!

    if (silhouette === "cardigan") {
      return addNodes(g, [
        // Left open panel + sleeve
        { tag: "path", attrs: {
          d: "M 145 107 L 100 120 C 88 154, 82 192, 79 233 L 96 236 C 100 202, 106 172, 111 148 C 116 186, 114 236, 110 290 L 146 290 L 146 154 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Right open panel + sleeve
        { tag: "path", attrs: {
          d: "M 175 107 L 220 120 C 232 154, 238 192, 241 233 L 224 236 C 220 202, 214 172, 209 148 C 204 186, 206 236, 210 290 L 174 290 L 174 154 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Knit texture overlay on left & right panels
        { tag: "path", attrs: { d: "M 111 148 C 116 186, 114 236, 110 290 L 146 290 L 146 154 L 145 107 Z", fill: patternUrl(options, "pattern-knit-rib"), "fill-opacity": "0.55" }},
        { tag: "path", attrs: { d: "M 209 148 C 204 186, 206 236, 210 290 L 174 290 L 174 154 L 175 107 Z", fill: patternUrl(options, "pattern-knit-rib"), "fill-opacity": "0.55" }},
        // Ribbed open placket trim & buttons
        { tag: "rect", attrs: { x: "140", y: "148", width: "6", height: "142", fill: sh, "fill-opacity": "0.3" }},
        { tag: "rect", attrs: { x: "174", y: "148", width: "6", height: "142", fill: sh, "fill-opacity": "0.3" }},
        { tag: "circle", attrs: { cx: "143", cy: "172", r: "2", fill: "#F7F3EA", stroke: sh, "stroke-width": "0.6" }},
        { tag: "circle", attrs: { cx: "143", cy: "204", r: "2", fill: "#F7F3EA", stroke: sh, "stroke-width": "0.6" }},
        { tag: "circle", attrs: { cx: "143", cy: "236", r: "2", fill: "#F7F3EA", stroke: sh, "stroke-width": "0.6" }},
        // Patch pockets
        { tag: "rect", attrs: { x: "118", y: "234", width: "19", height: "26", rx: "3", fill: sh, "fill-opacity": "0.26", stroke: sh, "stroke-width": "1" }},
        { tag: "rect", attrs: { x: "183", y: "234", width: "19", height: "26", rx: "3", fill: sh, "fill-opacity": "0.26", stroke: sh, "stroke-width": "1" }}
      ]);
    }

    if (silhouette === "puffer") {
      return addNodes(g, [
        // Plush open stand collar
        { tag: "path", attrs: { d: "M 142 98 L 150 98 L 150 116 L 136 116 Z", fill: sh }},
        { tag: "path", attrs: { d: "M 178 98 L 170 98 L 170 116 L 184 116 Z", fill: sh }},
        // Left quilted puffer panel + sleeve
        { tag: "path", attrs: {
          d: "M 145 109 L 97 119 C 83 152, 77 192, 75 232 L 95 236 C 99 204, 105 174, 110 150 C 115 178, 117 206, 116 236 L 146 236 L 146 112 Z",
          fill: c, stroke: sh, "stroke-width": "1.3"
        }},
        // Right quilted puffer panel + sleeve
        { tag: "path", attrs: {
          d: "M 175 109 L 223 119 C 237 152, 243 192, 245 232 L 225 236 C 221 204, 215 174, 210 150 C 205 178, 203 206, 204 236 L 174 236 L 174 112 Z",
          fill: c, stroke: sh, "stroke-width": "1.3"
        }},
        // Horizontal quilted baffle seams (left & right)
        { tag: "path", attrs: { d: "M 108 144 Q 127 148 146 144 M 112 174 Q 129 178 146 174 M 115 204 Q 130 208 146 204", fill: "none", stroke: sh, "stroke-width": "1.6" }},
        { tag: "path", attrs: { d: "M 174 144 Q 193 148 212 144 M 174 174 Q 191 178 208 174 M 174 204 Q 190 208 205 204", fill: "none", stroke: sh, "stroke-width": "1.6" }},
        // Sleeve baffles
        { tag: "path", attrs: { d: "M 88 152 L 106 157 M 82 188 L 101 193 M 232 152 L 214 157 M 238 188 L 219 193", fill: "none", stroke: sh, "stroke-width": "1.4" }},
        // Glossy puffer highlights
        { tag: "path", attrs: { d: "M 118 156 Q 130 159 142 156 M 178 156 Q 190 159 202 156", fill: "none", stroke: "#FFFFFF", "stroke-width": "1.8", "stroke-opacity": "0.3" }}
      ]);
    }

    if (silhouette === "bomber") {
      return addNodes(g, [
        // Left open bomber panel + sleeve
        { tag: "path", attrs: {
          d: "M 146 109 L 99 120 C 86 154, 80 192, 78 232 L 96 235 C 100 202, 106 172, 111 148 C 116 174, 120 198, 121 224 L 146 224 L 146 112 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Right open bomber panel + sleeve
        { tag: "path", attrs: {
          d: "M 174 109 L 221 120 C 234 154, 240 192, 242 232 L 224 235 C 220 202, 214 172, 209 148 C 204 174, 200 198, 199 224 L 174 224 L 174 112 Z",
          fill: c, stroke: sh, "stroke-width": "1.2"
        }},
        // Ribbed baseball collar, cuffs & hem
        { tag: "path", attrs: { d: "M 138 112 L 146 108 L 146 118 L 136 117 Z", fill: sh }},
        { tag: "path", attrs: { d: "M 182 112 L 174 108 L 174 118 L 184 117 Z", fill: sh }},
        { tag: "rect", attrs: { x: "121", y: "215", width: "25", height: "10", rx: "2", fill: sh }},
        { tag: "rect", attrs: { x: "174", y: "215", width: "25", height: "10", rx: "2", fill: sh }},
        { tag: "rect", attrs: { x: "78", y: "225", width: "18", height: "9", rx: "2", fill: sh, transform: "rotate(7 87 229)" }},
        { tag: "rect", attrs: { x: "224", y: "225", width: "18", height: "9", rx: "2", fill: sh, transform: "rotate(-7 233 229)" }},
        // Unzipped metallic zipper teeth along parted center edges
        { tag: "line", attrs: { x1: "145.5", y1: "114", x2: "145.5", y2: "222", stroke: "#E6E9EE", "stroke-width": "1.6", "stroke-dasharray": "2.5 2" }},
        { tag: "line", attrs: { x1: "174.5", y1: "114", x2: "174.5", y2: "222", stroke: "#E6E9EE", "stroke-width": "1.6", "stroke-dasharray": "2.5 2" }},
        // Raglan sleeve seams
        { tag: "path", attrs: { d: "M 135 114 L 111 148 M 185 114 L 209 148", fill: "none", stroke: hi, "stroke-width": "1.3" }}
      ]);
    }

    if (silhouette === "windbreaker") {
      return addNodes(g, [
        // Soft folded hood behind collar
        { tag: "path", attrs: { d: "M 136 111 C 136 96, 146 90, 152 93 L 150 112 Z", fill: sh, "fill-opacity": "0.85" }},
        { tag: "path", attrs: { d: "M 184 111 C 184 96, 174 90, 168 93 L 170 112 Z", fill: sh, "fill-opacity": "0.85" }},
        // Left open translucent-feel athletic shell
        { tag: "path", attrs: {
          d: "M 146 109 L 98 120 C 86 154, 80 192, 78 232 L 96 235 C 100 202, 106 172, 111 148 C 117 180, 118 214, 116 250 L 146 250 L 146 112 Z",
          fill: c, "fill-opacity": "0.92", stroke: sh, "stroke-width": "1.2"
        }},
        // Right open athletic shell
        { tag: "path", attrs: {
          d: "M 174 109 L 222 120 C 234 154, 240 192, 242 232 L 224 235 C 220 202, 214 172, 209 148 C 203 180, 202 214, 204 250 L 174 250 L 174 112 Z",
          fill: c, "fill-opacity": "0.92", stroke: sh, "stroke-width": "1.2"
        }},
        // Storm flaps & UV shell sheen
        { tag: "path", attrs: { d: "M 118 148 L 144 148 M 176 148 L 202 148", stroke: hi, "stroke-width": "1.5" }},
        { tag: "path", attrs: { d: "M 122 162 L 122 238 M 198 162 L 198 238", stroke: "#FFFFFF", "stroke-width": "1.6", "stroke-opacity": "0.32" }},
        // Unzipped front edge & drawcord hem
        { tag: "line", attrs: { x1: "145.5", y1: "112", x2: "145.5", y2: "249", stroke: "#FFFFFF", "stroke-width": "1.3", "stroke-opacity": "0.7" }},
        { tag: "line", attrs: { x1: "174.5", y1: "112", x2: "174.5", y2: "249", stroke: "#FFFFFF", "stroke-width": "1.3", "stroke-opacity": "0.7" }},
        { tag: "path", attrs: { d: "M 116 246 L 146 246 M 174 246 L 204 246", stroke: sh, "stroke-width": "2" }}
      ]);
    }

    // Default outerwear: "coat" (Open-front Tailored Wool-Blend Coat with Wide Parted Lapels)
    return addNodes(g, [
      // Left coat panel + sleeve
      { tag: "path", attrs: {
        d: "M 144 107 L 98 120 C 86 154, 80 192, 77 234 L 96 237 C 100 202, 106 172, 111 148 C 113 216, 105 314, 96 408 L 145 408 L 145 190 Z",
        fill: c, stroke: sh, "stroke-width": "1.2"
      }},
      // Right coat panel + sleeve
      { tag: "path", attrs: {
        d: "M 176 107 L 222 120 C 234 154, 240 192, 243 234 L 224 237 C 220 202, 214 172, 209 148 C 207 216, 215 314, 224 408 L 175 408 L 175 190 Z",
        fill: c, stroke: sh, "stroke-width": "1.2"
      }},
      // Wide parted notched lapels framing the open center
      { tag: "polygon", attrs: { points: "144,107 132,126 122,150 132,156 124,168 145,194", fill: hi, stroke: sh, "stroke-width": "1" }},
      { tag: "polygon", attrs: { points: "176,107 188,126 198,150 188,156 196,168 175,194", fill: hi, stroke: sh, "stroke-width": "1" }},
      // Coat inner edge shadow & double-breasted accent buttons on panels
      { tag: "line", attrs: { x1: "144", y1: "194", x2: "144", y2: "406", stroke: sh, "stroke-width": "1.6" }},
      { tag: "line", attrs: { x1: "176", y1: "194", x2: "176", y2: "406", stroke: sh, "stroke-width": "1.6" }},
      { tag: "circle", attrs: { cx: "132", cy: "210", r: "2.4", fill: sh }},
      { tag: "circle", attrs: { cx: "132", cy: "242", r: "2.4", fill: sh }},
      { tag: "circle", attrs: { cx: "188", cy: "210", r: "2.4", fill: sh }},
      { tag: "circle", attrs: { cx: "188", cy: "242", r: "2.4", fill: sh }},
      // Coat side pocket flaps & vertical drape highlights
      { tag: "path", attrs: { d: "M 114 260 L 134 264 M 206 260 L 186 264", stroke: sh, "stroke-width": "2", "stroke-linecap": "round" }},
      { tag: "path", attrs: { d: "M 122 282 L 114 396 M 198 282 L 206 396", stroke: "#FFFFFF", "stroke-width": "1.8", "stroke-opacity": "0.24" }}
    ]);
  }

  function buildGarmentSvgInternal(slot, silhouette, colorHex, shadeHex, options) {
    var palette = resolvePalette(colorHex, shadeHex);
    var safeSilhouette = typeof silhouette === "string" ? silhouette.trim() : "";

    if (slot === "top") {
      return buildTopGroup(safeSilhouette || "shirt", palette, options);
    }
    if (slot === "bottom") {
      return buildBottomGroup(safeSilhouette || "trousers", palette, options);
    }
    if (slot === "dress") {
      return buildDressGroup(safeSilhouette || "midi_dress", palette, options);
    }
    if (slot === "outerwear") {
      return buildOuterwearGroup(safeSilhouette || "coat", palette, options);
    }
    return null;
  }

  function buildGarmentSvg(slot, silhouette, colorHex, shadeHex) {
    return buildGarmentSvgInternal(slot, silhouette, colorHex, shadeHex, null);
  }

  function buildGarmentThumbnailSvg(item) {
    if (typeof document === "undefined" || !item || typeof item !== "object") {
      return null;
    }

    var slot = typeof item.slot === "string" ? item.slot.trim().toLowerCase() : "";
    var resolvedItem = item;
    if (!VALID_SLOTS[slot]) {
      if (slot === "accessory" || item.wearable === false) {
        return null;
      }
      var ns = (typeof window !== "undefined" && window.OOTDApp) || (globalScope && globalScope.OOTDApp);
      if (ns && ns.H5ConfigAdapter && typeof ns.H5ConfigAdapter.inferSlotAndSilhouette === "function") {
        var inferred = ns.H5ConfigAdapter.inferSlotAndSilhouette(item);
        if (!inferred || !inferred.wearable || !VALID_SLOTS[inferred.slot]) {
          return null;
        }
        var cInfo = typeof ns.H5ConfigAdapter.resolveColor === "function"
          ? ns.H5ConfigAdapter.resolveColor(item.color, item.colorHex)
          : null;
        resolvedItem = {
          slot: inferred.slot,
          silhouette: item.silhouette || inferred.silhouette,
          colorHex: item.colorHex || (cInfo ? cInfo.colorHex : ""),
          shadeHex: item.shadeHex || (cInfo ? cInfo.shadeHex : ""),
          color: item.color
        };
        slot = inferred.slot;
      } else {
        return null;
      }
    }

    thumbCounter += 1;
    var patPrefix = "thumb-" + thumbCounter + "-";
    var palette = resolvePalette(resolvedItem);
    var garmentGroup = buildGarmentSvgInternal(
      slot,
      resolvedItem.silhouette,
      palette.colorHex,
      palette.shadeHex,
      { omitFilter: true, patternPrefix: patPrefix }
    );
    if (!garmentGroup) {
      return null;
    }

    var svg = createSvgEl("svg", {
      xmlns: SVG_NS,
      viewBox: THUMB_VIEWBOXES[slot] || THUMB_VIEWBOXES.top,
      width: "100%",
      height: "100%",
      preserveAspectRatio: "xMidYMid meet",
      "aria-hidden": "true",
      class: "garment-thumb-svg"
    });
    if (!svg) return null;

    var defs = createSvgEl("defs");
    var sil = garmentGroup.getAttribute("data-silhouette") || "";
    if (sil === "sequin_top") {
      defs.appendChild(createSequinPattern(patPrefix + "pattern-sequin-diamond"));
    } else if (sil === "polo" || sil === "knit_dress" || sil === "cardigan") {
      defs.appendChild(createKnitRibPattern(patPrefix + "pattern-knit-rib"));
    } else if (sil === "pleated_skirt") {
      defs.appendChild(createPleatPattern(patPrefix + "pattern-pleat-stripe"));
    }
    if (defs.firstChild) {
      svg.appendChild(defs);
    }
    svg.appendChild(garmentGroup);
    return svg;
  }

  // =========================================================================
  // RENDERING & TILT ENGINE
  // =========================================================================

  function renderSlotLayer(slotName) {
    var layerId = "layer-" + slotName;
    var layerEl = state.layers[layerId];
    if (!layerEl) return;

    clearElement(layerEl);
    var item = state.equipped[slotName];
    if (!item) {
      if (slotName === "outerwear") {
        layerEl.removeAttribute("data-visible");
        layerEl.removeAttribute("aria-hidden");
        if (layerEl.style) layerEl.style.display = "";
      }
      return;
    }

    var palette = resolvePalette(item);
    var garmentEl = buildGarmentSvg(slotName, item.silhouette, palette.colorHex, palette.shadeHex);
    if (garmentEl) {
      layerEl.appendChild(garmentEl);
    }

    if (slotName === "outerwear") {
      applyOuterwearVisibility();
    }
  }

  function applyOuterwearVisibility() {
    var layerEl = state.layers["layer-outerwear"];
    if (!layerEl) return;
    var isVisible = Boolean(state.equipped.outerwear && state.outerwearVisible);
    layerEl.setAttribute("data-visible", isVisible ? "true" : "false");
    layerEl.setAttribute("aria-hidden", isVisible ? "false" : "true");
    if (layerEl.style) {
      layerEl.style.display = isVisible ? "" : "none";
    }
  }

  function renderAllClothingLayers(options) {
    renderSlotLayer("bottom");
    renderSlotLayer("top");
    renderSlotLayer("dress");
    renderSlotLayer("outerwear");
    syncFemaleTryonPhoto(false, options);
  }

  function appendTryonAssetVersion(url) {
    if (typeof url !== "string" || !url) return url;
    if (url.indexOf("assets/tryon/") === -1 && url.indexOf("assets/tryon-male/") === -1) {
      return url;
    }
    if (/[?&]v=/.test(url)) return url;
    var hashIdx = url.indexOf("#");
    var base = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
    var hash = hashIdx >= 0 ? url.slice(hashIdx) : "";
    return base + (base.indexOf("?") === -1 ? "?" : "&") + "v=" + TRYON_ASSET_VERSION + hash;
  }

  function resolveTryonAssetUrl(rawUrl) {
    if (typeof rawUrl !== "string") return "";
    var trimmed = rawUrl.trim();
    if (!trimmed) return "";
    var ds = globalScope && globalScope.OOTDApp && globalScope.OOTDApp.DataService;
    var resolved = (ds && typeof ds.resolveAssetUrl === "function")
      ? ds.resolveAssetUrl(trimmed)
      : trimmed;
    return appendTryonAssetVersion(resolved);
  }

  function preloadImageUrl(url) {
    var resolved = resolveTryonAssetUrl(url);
    if (!resolved || typeof resolved !== "string" || preloadedUrlSet[resolved]) return;
    preloadedUrlSet[resolved] = true;
    if (typeof Image !== "function") return;
    var img = new Image();
    img.decoding = "async";
    img.src = resolved;
  }

  function preloadFemaleTryonAssets() {
    if (preloadedTryonUrls || typeof Image !== "function") return;
    preloadedTryonUrls = true;
    var tops = ["NONE"].concat(TRYON_TOP_IDS);
    var bottoms = ["NONE"].concat(TRYON_BOTTOM_IDS);
    for (var i = 0; i < tops.length; i += 1) {
      for (var j = 0; j < bottoms.length; j += 1) {
        preloadImageUrl(TRYON_ASSET_BASE + tops[i] + "_" + bottoms[j] + ".webp");
      }
    }
    var femaleHidden = DEFAULT_HIDDEN_SETS_BY_GENDER.female || [];
    for (var fi = 0; fi < femaleHidden.length; fi += 1) {
      if (femaleHidden[fi] && femaleHidden[fi].transformImageUrl) {
        preloadImageUrl(femaleHidden[fi].transformImageUrl);
      }
    }
  }

  function preloadMaleTryonAssets() {
    if (preloadedMaleTryonUrls || typeof Image !== "function") return;
    preloadedMaleTryonUrls = true;
    var tops = ["NONE"].concat(MALE_TRYON_TOP_IDS);
    var bottoms = ["NONE"].concat(MALE_TRYON_BOTTOM_IDS);
    for (var i = 0; i < tops.length; i += 1) {
      for (var j = 0; j < bottoms.length; j += 1) {
        preloadImageUrl(MALE_TRYON_ASSET_BASE + tops[i] + "_" + bottoms[j] + ".webp");
      }
    }
    var maleHidden = DEFAULT_HIDDEN_SETS_BY_GENDER.male || [];
    for (var mi = 0; mi < maleHidden.length; mi += 1) {
      if (maleHidden[mi] && maleHidden[mi].transformImageUrl) {
        preloadImageUrl(maleHidden[mi].transformImageUrl);
      }
    }
  }

  function clonePendingState(s) {
    return {
      pending: Boolean(s && s.pending),
      reason: (s && s.reason) || "",
      gender: (s && s.gender) || "female",
      topId: (s && s.topId) || null,
      bottomId: (s && s.bottomId) || null
    };
  }

  function getHiddenStorage() {
    try {
      if (globalScope && globalScope.localStorage) {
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

  function readUnlockedHiddenIds() {
    var storage = getHiddenStorage();
    if (!storage) return [];
    try {
      var raw = storage.getItem(HIDDEN_UNLOCK_STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var ids = [];
      var seen = {};
      for (var i = 0; i < parsed.length; i += 1) {
        var val = parsed[i];
        if (typeof val === "string" && val && !seen[val]) {
          seen[val] = true;
          ids.push(val);
        }
      }
      return ids;
    } catch (_err2) {
      return [];
    }
  }

  function writeUnlockedHiddenIds(ids) {
    var storage = getHiddenStorage();
    if (!storage) return;
    try {
      storage.setItem(HIDDEN_UNLOCK_STORAGE_KEY, JSON.stringify(Array.isArray(ids) ? ids : []));
    } catch (_err) {
      // Ignore storage failures under restricted browsing modes
    }
  }

  function notifyHiddenSetUnlock(setId, rule, gender, isNewUnlock) {
    if (!Array.isArray(state.hiddenListeners) || state.hiddenListeners.length === 0) {
      return;
    }
    var listeners = state.hiddenListeners.slice();
    var payload = {
      setId: setId,
      rule: rule,
      gender: gender,
      isNewUnlock: isNewUnlock
    };
    for (var i = 0; i < listeners.length; i += 1) {
      var listener = listeners[i];
      if (typeof listener === "function") {
        try {
          listener(payload);
        } catch (_err) {
          // ignore listener errors
        }
      }
    }
  }

  function triggerHiddenSetUnlock(setId, rule, gender) {
    if (state.hiddenTransformTimer !== null) {
      clearTimeout(state.hiddenTransformTimer);
      state.hiddenTransformTimer = null;
    }
    var unlockedIds = readUnlockedHiddenIds();
    var isNewUnlock = unlockedIds.indexOf(setId) === -1;
    if (isNewUnlock) {
      unlockedIds.push(setId);
      writeUnlockedHiddenIds(unlockedIds);
    }
    if (state.stageEl && state.stageEl.classList) {
      state.stageEl.classList.add("is-hidden-transform");
      state.hiddenTransformTimer = setTimeout(function () {
        state.hiddenTransformTimer = null;
        if (state.stageEl && state.stageEl.classList) {
          state.stageEl.classList.remove("is-hidden-transform");
        }
      }, HIDDEN_TRANSFORM_DURATION_MS);
    }
    notifyHiddenSetUnlock(setId, rule, gender, isNewUnlock);
  }

  function syncPendingPill(isPending) {
    if (!state.pendingPillEl) return;
    state.pendingPillEl.hidden = !Boolean(isPending);
  }

  function setPendingTryonState(nextState) {
    var normalized = clonePendingState(nextState);
    var prev = state.pendingTryonState;
    var changed = !prev ||
      prev.pending !== normalized.pending ||
      prev.reason !== normalized.reason ||
      prev.gender !== normalized.gender ||
      prev.topId !== normalized.topId ||
      prev.bottomId !== normalized.bottomId;

    state.pendingTryonState = normalized;
    syncPendingPill(normalized.pending);

    if (changed && Array.isArray(state.pendingListeners) && state.pendingListeners.length > 0) {
      for (var i = 0; i < state.pendingListeners.length; i += 1) {
        var listener = state.pendingListeners[i];
        if (typeof listener === "function") {
          try {
            listener(clonePendingState(normalized));
          } catch (_err) {
            // ignore listener errors
          }
        }
      }
    }
  }

  function getTryonPendingState() {
    return clonePendingState(state.pendingTryonState);
  }

  function onPendingComboChange(cb) {
    if (typeof cb !== "function") {
      return function () {};
    }
    state.pendingListeners.push(cb);
    return function () {
      state.pendingListeners = state.pendingListeners.filter(function (fn) {
        return fn !== cb;
      });
    };
  }

  function onHiddenSetUnlock(cb) {
    if (typeof cb !== "function") {
      return function () {};
    }
    state.hiddenListeners.push(cb);
    return function () {
      state.hiddenListeners = state.hiddenListeners.filter(function (fn) {
        return fn !== cb;
      });
    };
  }

  function normalizeHiddenSetRule(raw) {
    if (!raw || typeof raw !== "object") return null;
    var setId = typeof raw.setId === "string" ? raw.setId.trim() : "";
    var requiredTopId = typeof raw.requiredTopId === "string" ? raw.requiredTopId.trim() : "";
    var requiredBottomId = typeof raw.requiredBottomId === "string" ? raw.requiredBottomId.trim() : "";
    var transformImageUrl = typeof raw.transformImageUrl === "string" ? raw.transformImageUrl.trim() : "";
    if (!setId || !requiredTopId || !requiredBottomId || !transformImageUrl) {
      return null;
    }
    var copy = {};
    var keys = Object.keys(raw);
    for (var i = 0; i < keys.length; i += 1) {
      copy[keys[i]] = raw[keys[i]];
    }
    copy.setId = setId;
    copy.requiredTopId = requiredTopId;
    copy.requiredBottomId = requiredBottomId;
    copy.transformImageUrl = transformImageUrl;
    return copy;
  }

  function resolveStaticHiddenImageUrl(gender, rule) {
    if (!rule || typeof rule.transformImageUrl !== "string") return "";
    var raw = rule.transformImageUrl.trim().split("?")[0];
    var slashIdx = raw.lastIndexOf("/");
    var filename = slashIdx >= 0 ? raw.slice(slashIdx + 1) : raw;
    if (!filename || !/^HIDDEN_[A-Za-z0-9_-]+\.webp$/i.test(filename)) {
      return "";
    }
    var base = gender === "male" ? MALE_TRYON_ASSET_BASE : TRYON_ASSET_BASE;
    return base + filename;
  }

  function setTryonWardrobe(gender, wardrobeData, options) {
    var g = (typeof gender === "string" && gender.trim().toLowerCase() === "male") ? "male" : "female";
    if (!wardrobeData || typeof wardrobeData !== "object") {
      wardrobeStore[g] = createDefaultGenderWardrobe(g);
      if (state.gender === g && state.stageEl && state.tryonStageEl) {
        syncFemaleTryonPhoto(false, options);
      }
      return wardrobeStore[g];
    }

    var nextStore = createDefaultGenderWardrobe(g);
    if (Array.isArray(wardrobeData.tops)) {
      for (var ti = 0; ti < wardrobeData.tops.length; ti += 1) {
        var tItem = wardrobeData.tops[ti];
        if (tItem && tItem.itemId) {
          nextStore.topSet[String(tItem.itemId)] = true;
        }
      }
    }
    if (Array.isArray(wardrobeData.bottoms)) {
      for (var bi = 0; bi < wardrobeData.bottoms.length; bi += 1) {
        var bItem = wardrobeData.bottoms[bi];
        if (bItem && bItem.itemId) {
          nextStore.bottomSet[String(bItem.itemId)] = true;
        }
      }
    }
    if (wardrobeData.matrixMap && typeof wardrobeData.matrixMap === "object") {
      var keys = Object.keys(wardrobeData.matrixMap);
      for (var ki = 0; ki < keys.length; ki += 1) {
        var k = keys[ki];
        var val = wardrobeData.matrixMap[k];
        if (typeof val === "string" && val.trim()) {
          var rawClean = val.trim();
          var cleanUrl = resolveTryonAssetUrl(rawClean);
          nextStore.matrixMap[k] = cleanUrl;
          var parts = k.split("_");
          if (parts.length === 2) {
            if (parts[0] && parts[0] !== "NONE") nextStore.topSet[parts[0]] = true;
            if (parts[1] && parts[1] !== "NONE") nextStore.bottomSet[parts[1]] = true;
          }
          if (rawClean.indexOf("/runtime-assets/") === 0 || cleanUrl.indexOf("/runtime-assets/") !== -1) {
            preloadImageUrl(cleanUrl);
          }
        }
      }
    }
    var normalizedHidden = [];
    if (Array.isArray(wardrobeData.hiddenSets)) {
      for (var hi = 0; hi < wardrobeData.hiddenSets.length; hi += 1) {
        var hiddenRule = normalizeHiddenSetRule(wardrobeData.hiddenSets[hi]);
        if (hiddenRule) {
          normalizedHidden.push(hiddenRule);
        }
      }
    }
    if (normalizedHidden.length > 0) {
      nextStore.hiddenSets = normalizedHidden;
      for (var pi = 0; pi < normalizedHidden.length; pi += 1) {
        var ruleImgUrl = resolveTryonAssetUrl(normalizedHidden[pi].transformImageUrl);
        if (ruleImgUrl) {
          preloadImageUrl(ruleImgUrl);
        }
        var staticHiddenUrl = resolveStaticHiddenImageUrl(g, normalizedHidden[pi]);
        if (staticHiddenUrl) {
          preloadImageUrl(staticHiddenUrl);
        }
      }
    }

    wardrobeStore[g] = nextStore;
    if (state.gender === g && state.stageEl && state.tryonStageEl) {
      syncFemaleTryonPhoto(false, options);
    }
    return nextStore;
  }

  function resolveFallbackSoloSrc(store, topId, bottomId, gender) {
    var topSolo = topId ? store.matrixMap[topId + "_NONE"] : null;
    var bottomSolo = bottomId ? store.matrixMap["NONE_" + bottomId] : null;
    var topSoloReady = typeof topSolo === "string" && Boolean(topSolo);
    var bottomSoloReady = typeof bottomSolo === "string" && Boolean(bottomSolo);
    var topIsCustom = Boolean(state.equipped.top && state.equipped.top.custom);
    var bottomIsCustom = Boolean(state.equipped.bottom && state.equipped.bottom.custom);

    var preferred = [];
    if (topIsCustom && !bottomIsCustom && topSoloReady) {
      preferred.push(topSolo);
      if (bottomSoloReady) preferred.push(bottomSolo);
    } else if (bottomIsCustom && !topIsCustom && bottomSoloReady) {
      preferred.push(bottomSolo);
      if (topSoloReady) preferred.push(topSolo);
    } else if (state.lastEquippedSlot === "top" && topId) {
      preferred.push(topSolo);
      if (bottomId) preferred.push(bottomSolo);
    } else if (state.lastEquippedSlot === "bottom" && bottomId) {
      preferred.push(bottomSolo);
      if (topId) preferred.push(topSolo);
    } else {
      if (topId) preferred.push(topSolo);
      if (bottomId) preferred.push(bottomSolo);
    }

    for (var i = 0; i < preferred.length; i += 1) {
      if (typeof preferred[i] === "string" && preferred[i]) {
        return preferred[i];
      }
    }

    var genderMarker = gender === "male" ? "tryon-male" : "tryon/";
    if (
      state.currentPhotoSrc &&
      (state.currentPhotoSrc.indexOf(genderMarker) !== -1 || state.currentPhotoSrc.indexOf("/runtime-assets/tryon/" + gender + "/") !== -1)
    ) {
      return state.currentPhotoSrc;
    }

    return store.matrixMap.NONE_NONE || (gender === "male" ? MALE_TRYON_ASSET_BASE : TRYON_ASSET_BASE) + "NONE_NONE.webp";
  }

  function resolveTryonPhotoPlan(gender) {
    var g = gender === "male" ? "male" : "female";
    if (state.equipped.dress || state.equipped.outerwear) {
      return { mode: "svg", src: null, exact: false, pending: false, reason: "", topId: null, bottomId: null, fallbackSrc: null };
    }
    var topItem = state.equipped.top;
    var bottomItem = state.equipped.bottom;
    var topId = topItem ? topItem.itemId : null;
    var bottomId = bottomItem ? bottomItem.itemId : null;
    var store = wardrobeStore[g] || createDefaultGenderWardrobe(g);

    var topCustomMatch = Boolean(topItem && topItem.custom && (!topItem.gender || topItem.gender === g));
    var bottomCustomMatch = Boolean(bottomItem && bottomItem.custom && (!bottomItem.gender || bottomItem.gender === g));
    var topKnown = !topId || Boolean(store.topSet[topId]) || topCustomMatch;
    var bottomKnown = !bottomId || Boolean(store.bottomSet[bottomId]) || bottomCustomMatch;
    if (!topKnown || !bottomKnown) {
      return { mode: "svg", src: null, exact: false, pending: false, reason: "", topId: topId, bottomId: bottomId, fallbackSrc: null };
    }

    var exactKey = (topId || "NONE") + "_" + (bottomId || "NONE");
    if (topId && bottomId && Array.isArray(store.hiddenSets) && store.hiddenSets.length > 0) {
      for (var hi = 0; hi < store.hiddenSets.length; hi += 1) {
        var hiddenRule = store.hiddenSets[hi];
        if (
          hiddenRule &&
          hiddenRule.requiredTopId === topId &&
          hiddenRule.requiredBottomId === bottomId
        ) {
          var hiddenPrimarySrc = resolveTryonAssetUrl(hiddenRule.transformImageUrl);
          var staticHiddenFallback = resolveStaticHiddenImageUrl(g, hiddenRule);
          var rawChain = [
            staticHiddenFallback ? resolveTryonAssetUrl(staticHiddenFallback) : "",
            store.matrixMap[exactKey] || "",
            store.matrixMap.NONE_NONE || ""
          ];
          var fallbackChain = [];
          var seenChain = {};
          if (hiddenPrimarySrc) seenChain[hiddenPrimarySrc] = true;
          for (var fc = 0; fc < rawChain.length; fc += 1) {
            var cand = rawChain[fc];
            if (typeof cand === "string" && cand && !seenChain[cand]) {
              seenChain[cand] = true;
              fallbackChain.push(cand);
            }
          }
          return {
            mode: "photo",
            src: hiddenPrimarySrc,
            exact: true,
            pending: false,
            reason: "",
            hiddenSetId: hiddenRule.setId,
            hiddenSet: hiddenRule,
            topId: topId,
            bottomId: bottomId,
            fallbackSrc: fallbackChain[0] || store.matrixMap.NONE_NONE,
            fallbackChain: fallbackChain
          };
        }
      }
    }
    var exactSrc = store.matrixMap[exactKey];
    var fallbackSrc = resolveFallbackSoloSrc(store, topId, bottomId, g);

    if (typeof exactSrc === "string" && exactSrc) {
      return {
        mode: "photo",
        src: exactSrc,
        exact: true,
        pending: false,
        reason: "",
        topId: topId,
        bottomId: bottomId,
        fallbackSrc: fallbackSrc
      };
    }

    return {
      mode: "photo",
      src: fallbackSrc,
      exact: false,
      pending: true,
      reason: "matrix_pending",
      topId: topId,
      bottomId: bottomId,
      fallbackSrc: store.matrixMap.NONE_NONE || fallbackSrc
    };
  }

  function syncFemaleHitZones() {
    if (state.hitZones.top) {
      state.hitZones.top.hidden = !Boolean(state.equipped.top);
    }
    if (state.hitZones.bottom) {
      state.hitZones.bottom.hidden = !Boolean(state.equipped.bottom);
    }
  }

  function loadPhotoLayerSafely(src, fallbackChainOrSrc, immediate, pendingMetaOnFail) {
    var resolvedSrc = resolveTryonAssetUrl(src) || src;
    var rawList = Array.isArray(fallbackChainOrSrc)
      ? fallbackChainOrSrc
      : (fallbackChainOrSrc ? [fallbackChainOrSrc] : []);
    var queue = [];
    var seen = {};
    if (resolvedSrc) seen[resolvedSrc] = true;
    for (var qi = 0; qi < rawList.length; qi += 1) {
      var cand = rawList[qi];
      if (typeof cand !== "string" || !cand.trim()) continue;
      var resolvedCand = resolveTryonAssetUrl(cand) || cand.trim();
      if (resolvedCand && !seen[resolvedCand]) {
        seen[resolvedCand] = true;
        queue.push(resolvedCand);
      }
    }
    var seq = state.photoSeq + 1;
    state.photoSeq = seq;
    state.targetPhotoSrc = resolvedSrc;

    var currIdx = state.activePhotoIdx;
    var nextIdx = 1 - currIdx;
    var currImg = state.photoLayers[currIdx];
    var nextImg = state.photoLayers[nextIdx];

    var commitSwap = function (loadedSrc) {
      if (state.photoSeq !== seq) return;
      nextImg.classList.add("is-active");
      currImg.classList.remove("is-active");
      state.activePhotoIdx = nextIdx;
      state.currentPhotoSrc = loadedSrc;
    };

    var handleLoadError = function () {
      if (state.photoSeq !== seq) return;
      nextImg.onload = null;
      nextImg.onerror = null;
      var nextFallback = queue.length > 0 ? queue[0] : null;
      var remainingQueue = queue.length > 1 ? queue.slice(1) : [];
      var fallingBackToStaticHidden = Boolean(
        nextFallback && /\/HIDDEN_[A-Za-z0-9_-]+\.webp(\?|$)/i.test(nextFallback)
      );
      // Never set data-tryon-fallback="true" and never display broken img
      if (pendingMetaOnFail && !fallingBackToStaticHidden) {
        setPendingTryonState(pendingMetaOnFail);
      }
      if (nextFallback) {
        loadPhotoLayerSafely(
          nextFallback,
          remainingQueue,
          immediate,
          fallingBackToStaticHidden ? pendingMetaOnFail : null
        );
      }
    };

    if (immediate) {
      currImg.classList.remove("is-active");
    }

    nextImg.onload = null;
    nextImg.onerror = null;
    nextImg.src = resolvedSrc;

    if (nextImg.complete && nextImg.naturalWidth > 0) {
      commitSwap(resolvedSrc);
    } else {
      nextImg.onload = function () {
        commitSwap(resolvedSrc);
      };
      nextImg.onerror = handleLoadError;
    }
  }

  function syncFemaleTryonPhoto(immediate, options) {
    var silentUnlock = Boolean(options && options.silentHiddenUnlock);
    syncFemaleHitZones();
    if (!state.stageEl || !state.tryonStageEl || state.photoLayers.length < 2) {
      return;
    }
    var g = state.gender === "male" ? "male" : "female";
    var isMale = g === "male";
    if (state.tryonStageEl.classList) {
      state.tryonStageEl.classList.toggle("is-male", isMale);
    }
    if (typeof state.tryonStageEl.setAttribute === "function") {
      state.tryonStageEl.setAttribute("aria-label", isMale ? "真人男性试穿模特" : "真人女性试穿模特");
    }
    var layerAlt = isMale ? "男装试穿模特" : "女装试穿模特";
    for (var li = 0; li < state.photoLayers.length; li += 1) {
      if (state.photoLayers[li]) {
        state.photoLayers[li].alt = layerAlt;
      }
    }

    var plan = resolveTryonPhotoPlan(g);
    if (plan.mode === "svg" || !plan.src) {
      state.lastHiddenSetId = null;
      setPendingTryonState({
        pending: false,
        reason: "",
        gender: g,
        topId: null,
        bottomId: null
      });
      state.stageEl.setAttribute("data-tryon-fallback", "true");
      return;
    }

    state.stageEl.removeAttribute("data-tryon-fallback");
    setPendingTryonState({
      pending: plan.pending,
      reason: plan.reason,
      gender: g,
      topId: plan.topId,
      bottomId: plan.bottomId
    });

    if (plan.hiddenSetId) {
      if (silentUnlock) {
        state.lastHiddenSetId = plan.hiddenSetId;
      } else if (state.lastHiddenSetId !== plan.hiddenSetId) {
        state.lastHiddenSetId = plan.hiddenSetId;
        triggerHiddenSetUnlock(plan.hiddenSetId, plan.hiddenSet, g);
      }
    } else {
      state.lastHiddenSetId = null;
    }

    if (plan.src === state.currentPhotoSrc) {
      state.photoSeq += 1;
      state.targetPhotoSrc = plan.src;
      var activeImg = state.photoLayers[state.activePhotoIdx];
      if (activeImg && activeImg.classList) {
        activeImg.classList.add("is-active");
      }
      var idleImg = state.photoLayers[1 - state.activePhotoIdx];
      if (idleImg) {
        idleImg.onload = null;
        idleImg.onerror = null;
        if (idleImg.classList) {
          idleImg.classList.remove("is-active");
        }
      }
      return;
    }

    var store = wardrobeStore[g] || createDefaultGenderWardrobe(g);
    var safeFallbackChain = Array.isArray(plan.fallbackChain) && plan.fallbackChain.length > 0
      ? plan.fallbackChain
      : [(plan.fallbackSrc && plan.fallbackSrc !== plan.src) ? plan.fallbackSrc : store.matrixMap.NONE_NONE];
    var failPendingMeta = {
      pending: true,
      reason: "image_error",
      gender: g,
      topId: plan.topId,
      bottomId: plan.bottomId
    };
    loadPhotoLayerSafely(plan.src, safeFallbackChain, Boolean(immediate), failPendingMeta);
  }

  function buildFemaleTryonStage(cardEl) {
    var existing = typeof cardEl.querySelector === "function"
      ? cardEl.querySelector(".tryon-photo-stage")
      : null;
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    var isMale = state.gender === "male";
    var stage = document.createElement("div");
    stage.className = isMale ? "tryon-photo-stage is-male" : "tryon-photo-stage";
    stage.setAttribute("aria-label", isMale ? "真人男性试穿模特" : "真人女性试穿模特");

    var floorShadow = document.createElement("div");
    floorShadow.className = "tryon-floor-shadow";
    floorShadow.setAttribute("aria-hidden", "true");
    stage.appendChild(floorShadow);

    var initialSrc = (isMale ? MALE_TRYON_ASSET_BASE : TRYON_ASSET_BASE) + "NONE_NONE.webp";
    var initialAlt = isMale ? "男装试穿模特" : "女装试穿模特";
    var img0 = document.createElement("img");
    img0.className = "tryon-photo-layer is-active";
    img0.alt = initialAlt;
    img0.draggable = false;
    img0.decoding = "async";
    img0.src = initialSrc;

    var img1 = document.createElement("img");
    img1.className = "tryon-photo-layer";
    img1.alt = initialAlt;
    img1.draggable = false;
    img1.decoding = "async";
    img1.src = initialSrc;

    var hitTop = document.createElement("div");
    hitTop.className = "tryon-hit-zone tryon-hit-zone--top";
    hitTop.setAttribute("data-slot-hit", "top");
    hitTop.setAttribute("role", "button");
    hitTop.setAttribute("aria-label", "点击脱下上衣");
    hitTop.hidden = true;

    var hitBottom = document.createElement("div");
    hitBottom.className = "tryon-hit-zone tryon-hit-zone--bottom";
    hitBottom.setAttribute("data-slot-hit", "bottom");
    hitBottom.setAttribute("role", "button");
    hitBottom.setAttribute("aria-label", "点击脱下下装");
    hitBottom.hidden = true;

    var pendingPill = document.createElement("div");
    pendingPill.className = "tryon-pending-pill";
    pendingPill.setAttribute("role", "status");
    pendingPill.setAttribute("aria-live", "polite");
    pendingPill.textContent = "组合补图中，稍候可试穿";
    pendingPill.hidden = true;

    stage.appendChild(img0);
    stage.appendChild(img1);
    stage.appendChild(hitTop);
    stage.appendChild(hitBottom);
    stage.appendChild(pendingPill);
    cardEl.appendChild(stage);

    state.tryonStageEl = stage;
    state.photoLayers = [img0, img1];
    state.activePhotoIdx = 0;
    state.currentPhotoSrc = initialSrc;
    state.targetPhotoSrc = initialSrc;
    state.photoSeq = 0;
    state.hitZones = { top: hitTop, bottom: hitBottom };
    state.pendingPillEl = pendingPill;
  }

  function triggerChangePulse() {
    var target = state.cardEl || state.stageEl;
    if (!target || !target.classList) return;
    if (isReducedMotion()) {
      target.classList.remove("is-changing");
      return;
    }
    if (state.changeTimer) {
      clearTimeout(state.changeTimer);
      state.changeTimer = null;
    }
    target.classList.remove("is-changing");
    // Force reflow so rapid consecutive clicks replay the pulse cleanly
    void target.offsetWidth;
    target.classList.add("is-changing");
    state.changeTimer = setTimeout(function () {
      if (target && target.classList) {
        target.classList.remove("is-changing");
      }
      state.changeTimer = null;
    }, 420);
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function clampAngle(deg, limit) {
    var num = Number(deg);
    if (!Number.isFinite(num)) return 0;
    return Math.max(-limit, Math.min(limit, num));
  }

  function applyTilt(tiltY, tiltX, shadowX, updateDatasetAngle) {
    if (!state.stageEl) return;

    if (updateDatasetAngle) {
      state.stageEl.setAttribute("data-angle", String(tiltY));
      if (state.stageEl.dataset) {
        state.stageEl.dataset.angle = String(tiltY);
      }
    }

    if (state.stageEl.style && typeof state.stageEl.style.setProperty === "function") {
      state.stageEl.style.setProperty("--tilt-y", tiltY + "deg");
      state.stageEl.style.setProperty("--tilt-x", tiltX + "deg");
      state.stageEl.style.setProperty("--shadow-x", shadowX + "px");
    }

    if (state.svgEl) {
      var groundShadow = state.svgEl.querySelector
        ? state.svgEl.querySelector("#mannequin-ground-shadow")
        : null;
      if (groundShadow) {
        groundShadow.setAttribute("transform", "translate(" + shadowX + ", 0)");
      }
      var depthOverlay = state.svgEl.querySelector
        ? state.svgEl.querySelector("#depth-body-overlay")
        : null;
      if (depthOverlay) {
        depthOverlay.setAttribute("transform", "translate(" + round1(tiltY * 0.18) + ", 0)");
      }
      var depthOverlayMale = state.svgEl.querySelector
        ? state.svgEl.querySelector("#depth-body-overlay-male")
        : null;
      if (depthOverlayMale) {
        depthOverlayMale.setAttribute("transform", "translate(" + round1(tiltY * 0.18) + ", 0)");
      }
    }
  }

  function setAngle(deg) {
    var clamped = clampAngle(deg, 15);
    state.presetAngle = clamped;
    var tiltX = clamped === 0 ? 0 : 2;
    var shadowX = round1((-clamped / 14) * 10);
    applyTilt(clamped, tiltX, shadowX, true);
    return clamped;
  }

  function updateTiltFromPoint(clientX, clientY) {
    if (!state.stageEl || isReducedMotion()) return;
    if (typeof state.stageEl.getBoundingClientRect !== "function") return;
    var rect = state.stageEl.getBoundingClientRect();
    if (!rect || !rect.width) return;

    var normX = ((clientX - rect.left) / rect.width - 0.5) * 2;
    normX = Math.max(-1, Math.min(1, normX));
    var normY = rect.height > 0 ? ((clientY - rect.top) / rect.height - 0.5) * 2 : 0;
    normY = Math.max(-1, Math.min(1, normY));

    var tiltY = round1(normX * 15);
    var tiltX = round1(-normY * 4);
    var shadowX = round1(-normX * 11);
    applyTilt(tiltY, tiltX, shadowX, false);
  }

  function attachStageListeners(stageEl) {
    if (!stageEl || typeof stageEl.addEventListener !== "function") return;
    if (boundStages && boundStages.has(stageEl)) return;
    if (!boundStages && stageEl.__mannequinTiltBound) return;

    if (boundStages) {
      boundStages.add(stageEl);
    } else {
      stageEl.__mannequinTiltBound = true;
    }

    stageEl.addEventListener("pointermove", function (e) {
      if (e && typeof e.clientX === "number") {
        updateTiltFromPoint(e.clientX, e.clientY || 0);
      }
    });

    stageEl.addEventListener("touchmove", function (e) {
      if (e && e.touches && e.touches.length > 0) {
        updateTiltFromPoint(e.touches[0].clientX, e.touches[0].clientY || 0);
      }
    }, { passive: true });

    var resetToPreset = function () {
      setAngle(state.presetAngle);
    };

    stageEl.addEventListener("pointerleave", resetToPreset);
    stageEl.addEventListener("pointercancel", resetToPreset);
    stageEl.addEventListener("touchend", resetToPreset, { passive: true });
    stageEl.addEventListener("touchcancel", resetToPreset, { passive: true });
  }

  function verifySvgLayers(svgEl) {
    if (!svgEl) return false;
    var children = svgEl.children || svgEl.childNodes;
    if (!children) return false;

    var foundIds = [];
    var hasDefs = false;
    for (var i = 0; i < children.length; i += 1) {
      var node = children[i];
      if (!node || node.nodeType !== 1) continue;
      var tag = String(node.tagName || "").toLowerCase();
      if (tag === "defs") {
        hasDefs = true;
      } else if (tag === "g" && node.getAttribute) {
        foundIds.push(node.getAttribute("id"));
      }
    }

    if (!hasDefs || foundIds.length !== LAYER_ORDER.length) return false;
    for (var j = 0; j < LAYER_ORDER.length; j += 1) {
      if (foundIds[j] !== LAYER_ORDER[j]) return false;
    }
    return true;
  }

  function syncBareState() {
    if (!state.stageEl) return;
    var isBare = !(
      state.equipped.top ||
      state.equipped.bottom ||
      state.equipped.dress ||
      state.equipped.outerwear
    );
    state.stageEl.setAttribute("data-bare", isBare ? "true" : "false");
    if (state.stageEl.dataset) {
      state.stageEl.dataset.bare = isBare ? "true" : "false";
    }
  }

  function applyGenderAriaLabel(gender) {
    if (!state.svgEl) return;
    var genderWord = gender === "male" ? "男性" : "女性";
    var label = state.svgEl.getAttribute("aria-label") || "2.5D OOTD 穿搭立体模特";
    var nextLabel = label.replace(/男性|女性/g, genderWord);
    if (nextLabel === label && label.indexOf(genderWord) === -1) {
      nextLabel = label.indexOf("模特") !== -1
        ? label.replace("模特", genderWord + "模特")
        : label + genderWord;
    }
    state.svgEl.setAttribute("aria-label", nextLabel);
  }

  function setGender(gender) {
    if (gender !== "male" && gender !== "female") return false;
    state.gender = gender;
    state.lastHiddenSetId = null;
    if (state.stageEl) {
      state.stageEl.setAttribute("data-gender", gender);
    }
    if (state.svgEl) {
      state.svgEl.setAttribute("data-gender", gender);
      applyGenderAriaLabel(gender);
    }
    syncFemaleTryonPhoto(true);
    triggerChangePulse();
    return true;
  }

  function mount(stageEl) {
    if (!stageEl || typeof document === "undefined") return null;

    state.equipped = {
      top: null,
      bottom: null,
      dress: null,
      outerwear: null
    };
    state.outerwearVisible = false;
    state.stageEl = stageEl;
    if (stageEl.classList && typeof stageEl.classList.add === "function") {
      stageEl.classList.add("mannequin-stage");
    }

    var cardEl = typeof stageEl.querySelector === "function"
      ? stageEl.querySelector(".mannequin-3d-card")
      : null;

    if (!cardEl) {
      cardEl = document.createElement("div");
      cardEl.className = "mannequin-3d-card";
      stageEl.appendChild(cardEl);
    }
    state.cardEl = cardEl;

    var svgEl = typeof cardEl.querySelector === "function"
      ? cardEl.querySelector("#mannequin-svg")
      : null;

    if (!svgEl) {
      svgEl = createSvgEl("svg", {
        id: "mannequin-svg",
        viewBox: "0 0 320 520",
        role: "img",
        "aria-label": "2.5D OOTD 穿搭立体模特"
      });
      cardEl.appendChild(svgEl);
    } else {
      svgEl.setAttribute("viewBox", "0 0 320 520");
      svgEl.setAttribute("role", "img");
      svgEl.setAttribute("aria-label", "2.5D OOTD 穿搭立体模特");
    }
    state.svgEl = svgEl;
    svgEl.setAttribute("data-gender", state.gender || "female");
    stageEl.setAttribute("data-gender", state.gender || "female");
    applyGenderAriaLabel(state.gender || "female");
    buildFemaleTryonStage(cardEl);
    preloadFemaleTryonAssets();
    preloadMaleTryonAssets();

    var validStructure = verifySvgLayers(svgEl);
    if (!validStructure) {
      clearElement(svgEl);
      svgEl.appendChild(buildDefs());
      state.layers = {};
      for (var i = 0; i < LAYER_ORDER.length; i += 1) {
        var layerId = LAYER_ORDER[i];
        var g = createSvgEl("g", { id: layerId });
        if (layerId === "layer-top") {
          g.setAttribute("data-slot-hit", "top");
        } else if (layerId === "layer-bottom") {
          g.setAttribute("data-slot-hit", "bottom");
        }
        svgEl.appendChild(g);
        state.layers[layerId] = g;
      }
      renderBackdropGlow(state.layers["layer-backdrop-glow"]);
      renderMannequinBase(state.layers["mannequin-base"]);
      renderDepthShading(state.layers["layer-depth-shading"]);
    } else {
      state.layers = {};
      for (var j = 0; j < LAYER_ORDER.length; j += 1) {
        var id = LAYER_ORDER[j];
        state.layers[id] = svgEl.querySelector("#" + id);
      }
      if (state.layers["layer-top"]) {
        state.layers["layer-top"].setAttribute("data-slot-hit", "top");
      }
      if (state.layers["layer-bottom"]) {
        state.layers["layer-bottom"].setAttribute("data-slot-hit", "bottom");
      }
      if (state.layers["mannequin-base"] && !state.layers["mannequin-base"].firstChild) {
        renderBackdropGlow(state.layers["layer-backdrop-glow"]);
        renderMannequinBase(state.layers["mannequin-base"]);
        renderDepthShading(state.layers["layer-depth-shading"]);
      }
    }

    attachStageListeners(stageEl);
    setAngle(state.presetAngle);
    renderAllClothingLayers();
    syncBareState();

    return {
      stageEl: state.stageEl,
      cardEl: state.cardEl,
      svgEl: state.svgEl,
      layers: state.layers
    };
  }

  // =========================================================================
  // STRICT LAYERING & STATE API
  // =========================================================================

  function isWearableItem(item) {
    return Boolean(
      item &&
      typeof item === "object" &&
      item.wearable === true &&
      item.slot &&
      item.slot !== "accessory" &&
      VALID_SLOTS[item.slot]
    );
  }

  function equipItem(item) {
    if (!isWearableItem(item)) {
      return { changed: false, reason: "non_wearable" };
    }

    var slot = item.slot;
    var cloned = cloneItem(item);
    state.lastEquippedSlot = slot;

    if (slot === "dress") {
      state.equipped.top = null;
      state.equipped.bottom = null;
      state.equipped.dress = cloned;
      clearElement(state.layers["layer-top"]);
      clearElement(state.layers["layer-bottom"]);
      renderSlotLayer("dress");
    } else if (slot === "top" || slot === "bottom") {
      state.equipped.dress = null;
      state.equipped[slot] = cloned;
      clearElement(state.layers["layer-dress"]);
      renderSlotLayer(slot);
    } else if (slot === "outerwear") {
      state.equipped.outerwear = cloned;
      state.outerwearVisible = true;
      renderSlotLayer("outerwear");
    }

    syncFemaleTryonPhoto(false);
    syncBareState();
    triggerChangePulse();
    return {
      changed: true,
      slot: slot,
      equipped: getEquippedState()
    };
  }

  function unequipSlot(slotName) {
    var slot = typeof slotName === "string" ? slotName.trim().toLowerCase() : "";
    if (!VALID_SLOTS[slot]) {
      return {
        changed: false,
        slot: slot,
        equipped: getEquippedState()
      };
    }

    if (!state.equipped[slot]) {
      syncBareState();
      return {
        changed: false,
        slot: slot,
        equipped: getEquippedState()
      };
    }

    state.equipped[slot] = null;
    if (state.lastEquippedSlot === slot) {
      state.lastEquippedSlot = "";
    }
    if (slot === "outerwear") {
      state.outerwearVisible = false;
    }
    renderSlotLayer(slot);
    syncFemaleTryonPhoto(false);
    syncBareState();
    triggerChangePulse();
    return {
      changed: true,
      slot: slot,
      equipped: getEquippedState()
    };
  }

  function resolveFromMap(ref, itemsById) {
    if (!ref) return null;
    if (typeof ref === "string") {
      if (!itemsById) return null;
      if (typeof itemsById.get === "function") return itemsById.get(ref) || null;
      if (Array.isArray(itemsById)) {
        for (var i = 0; i < itemsById.length; i += 1) {
          if (itemsById[i] && itemsById[i].itemId === ref) return itemsById[i];
        }
        return null;
      }
      return itemsById[ref] || null;
    }
    if (typeof ref === "object") {
      if (ref.itemId && itemsById && !ref.slot) {
        var found = resolveFromMap(ref.itemId, itemsById);
        return found || ref;
      }
      return ref;
    }
    return null;
  }

  function equipSet(setObj, itemsById, options) {
    var silentUnlock = Boolean(options && options.silentHiddenUnlock);
    if (!silentUnlock) {
      state.lastHiddenSetId = null;
    }
    state.equipped = {
      top: null,
      bottom: null,
      dress: null,
      outerwear: null
    };
    state.outerwearVisible = false;
    state.lastEquippedSlot = "";

    if (setObj && typeof setObj === "object") {
      if (setObj.slots && typeof setObj.slots === "object") {
        var dressItem = resolveFromMap(setObj.slots.dress, itemsById);
        var topItem = resolveFromMap(setObj.slots.top, itemsById);
        var bottomItem = resolveFromMap(setObj.slots.bottom, itemsById);
        var outerItem = resolveFromMap(setObj.slots.outerwear, itemsById);

        if (isWearableItem(dressItem) && dressItem.slot === "dress") {
          state.equipped.dress = cloneItem(dressItem);
        } else {
          if (isWearableItem(topItem) && topItem.slot === "top") {
            state.equipped.top = cloneItem(topItem);
          }
          if (isWearableItem(bottomItem) && bottomItem.slot === "bottom") {
            state.equipped.bottom = cloneItem(bottomItem);
          }
        }
        if (isWearableItem(outerItem) && outerItem.slot === "outerwear") {
          state.equipped.outerwear = cloneItem(outerItem);
        }
      } else if (Array.isArray(setObj.itemIds)) {
        for (var i = 0; i < setObj.itemIds.length; i += 1) {
          var item = resolveFromMap(setObj.itemIds[i], itemsById);
          if (!isWearableItem(item)) continue;
          if (item.slot === "dress") {
            state.equipped.top = null;
            state.equipped.bottom = null;
            state.equipped.dress = cloneItem(item);
          } else if (item.slot === "top" || item.slot === "bottom") {
            state.equipped.dress = null;
            state.equipped[item.slot] = cloneItem(item);
          } else if (item.slot === "outerwear") {
            state.equipped.outerwear = cloneItem(item);
          }
        }
      }
    }

    state.outerwearVisible = Boolean(state.equipped.outerwear);
    renderAllClothingLayers(options);
    syncBareState();
    triggerChangePulse();
    return getEquippedState();
  }

  function toggleOuterwear() {
    var hasOuterwear = Boolean(state.equipped.outerwear);
    if (!hasOuterwear) {
      state.outerwearVisible = false;
      return { outerwearVisible: false, hasOuterwear: false };
    }

    state.outerwearVisible = !state.outerwearVisible;
    applyOuterwearVisibility();
    triggerChangePulse();
    return {
      outerwearVisible: state.outerwearVisible,
      hasOuterwear: true
    };
  }

  function getEquippedState() {
    return {
      top: cloneItem(state.equipped.top),
      bottom: cloneItem(state.equipped.bottom),
      dress: cloneItem(state.equipped.dress),
      outerwear: cloneItem(state.equipped.outerwear),
      outerwearVisible: Boolean(state.equipped.outerwear && state.outerwearVisible)
    };
  }

  function getHiddenSetsForGender(gender) {
    var g = gender === "male" ? "male" : "female";
    var store = wardrobeStore[g];
    var list = store && Array.isArray(store.hiddenSets) && store.hiddenSets.length > 0
      ? store.hiddenSets
      : DEFAULT_HIDDEN_SETS_BY_GENDER[g] || [];
    var out = [];
    for (var i = 0; i < list.length; i += 1) {
      var cloned = cloneHiddenSetRule(list[i]);
      if (cloned) out.push(cloned);
    }
    return out;
  }

  function getHiddenCollection() {
    var femaleCount = getHiddenSetsForGender("female").length;
    var maleCount = getHiddenSetsForGender("male").length;
    return {
      unlockedIds: readUnlockedHiddenIds(),
      total: femaleCount + maleCount
    };
  }

  function getCurrentPhotoSrc() {
    return state.currentPhotoSrc || null;
  }

  function getSummaryItems() {
    var list = [];
    if (state.equipped.dress) {
      list.push(cloneItem(state.equipped.dress));
    } else {
      if (state.equipped.top) list.push(cloneItem(state.equipped.top));
      if (state.equipped.bottom) list.push(cloneItem(state.equipped.bottom));
    }
    if (state.equipped.outerwear) {
      var outer = cloneItem(state.equipped.outerwear);
      outer.outerwearVisible = state.outerwearVisible;
      list.push(outer);
    }
    return list;
  }

  function clearAll() {
    state.equipped = {
      top: null,
      bottom: null,
      dress: null,
      outerwear: null
    };
    state.outerwearVisible = false;
    state.lastEquippedSlot = "";
    state.lastHiddenSetId = null;
    renderAllClothingLayers();
    syncBareState();
    return getEquippedState();
  }

  var MannequinEngine = {
    mount: mount,
    equipItem: equipItem,
    equipSet: equipSet,
    unequipSlot: unequipSlot,
    toggleOuterwear: toggleOuterwear,
    getEquippedState: getEquippedState,
    getSummaryItems: getSummaryItems,
    clearAll: clearAll,
    setAngle: setAngle,
    setGender: setGender,
    setTryonWardrobe: setTryonWardrobe,
    getTryonPendingState: getTryonPendingState,
    onPendingComboChange: onPendingComboChange,
    onHiddenSetUnlock: onHiddenSetUnlock,
    getHiddenSetsForGender: getHiddenSetsForGender,
    getHiddenCollection: getHiddenCollection,
    getCurrentPhotoSrc: getCurrentPhotoSrc,
    buildGarmentSvg: buildGarmentSvg,
    buildGarmentThumbnailSvg: buildGarmentThumbnailSvg
  };

  var root = typeof window !== "undefined" ? window : globalScope;
  root.OOTDApp = root.OOTDApp || {};
  root.OOTDApp.MannequinEngine = MannequinEngine;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = MannequinEngine;
  }
})(typeof window !== "undefined" ? window : globalThis);

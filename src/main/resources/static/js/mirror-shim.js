/* 三屏镜像运行时垫片（仅在 mirror.html 的 iframe 内生效，单屏访问零开销零副作用）：
 * 1. 独立内存 localStorage / sessionStorage（挂在 top.__mirrorStorage[idx]，跨页保留、三台隔离）
 * 2. 确定性同种子 Math.random（保证三台衣架排序、guest userId 与动画路径 100% 一致）
 * 3. 非 GET fetch 主从代理（仅中屏 mirrorIdx=2 向后端发写请求/抽奖，左右从屏复用同一真实响应）
 * 4. 左右从屏静音（避免三份音效叠加回声）
 */
(function () {
  var idx = "";
  try {
    var search = window.location && window.location.search ? window.location.search : "";
    if (search && typeof URLSearchParams === "function") {
      idx = String(new URLSearchParams(search).get("mirrorIdx") || "").trim();
    } else if (search) {
      var m = /[?&]mirrorIdx=([^&]+)/.exec(search);
      if (m) idx = decodeURIComponent(m[1]).trim();
    }
  } catch (_err) {
    idx = "";
  }
  if (!idx || idx === "0") {
    try {
      var nm = /^mirror_([1-9]\d*)$/.exec(String(window.name || ""));
      if (nm) idx = nm[1];
    } catch (_err2) {
      idx = "";
    }
  }
  if (!idx || idx === "0") return;

  try {
    window.name = "mirror_" + idx;
  } catch (_err3) {}

  var topWin = null;
  var rootBucket = null;
  try {
    if (window.top && window.top !== window) {
      topWin = window.top;
      if (!topWin.__mirrorStorage || typeof topWin.__mirrorStorage !== "object") {
        topWin.__mirrorStorage = {};
      }
      if (!topWin.__mirrorStorage[idx]) {
        topWin.__mirrorStorage[idx] = { localStorage: {}, sessionStorage: {} };
      }
      rootBucket = topWin.__mirrorStorage[idx];
    }
  } catch (_err4) {
    topWin = null;
    rootBucket = null;
  }

  /* 1. 独立内存存储垫片 */
  function installStorageShim(storeName) {
    var mem = (rootBucket && rootBucket[storeName]) ? rootBucket[storeName] : {};
    var shim = {
      getItem: function (k) {
        var key = String(k);
        return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
      },
      setItem: function (k, v) {
        mem[String(k)] = String(v);
      },
      removeItem: function (k) {
        delete mem[String(k)];
      },
      clear: function () {
        var keys = Object.keys(mem);
        for (var i = 0; i < keys.length; i += 1) {
          delete mem[keys[i]];
        }
      },
      key: function (i) {
        var keys = Object.keys(mem);
        return (i >= 0 && i < keys.length) ? keys[i] : null;
      }
    };
    Object.defineProperty(shim, "length", {
      get: function () {
        return Object.keys(mem).length;
      }
    });
    try {
      Object.defineProperty(window, storeName, {
        value: shim,
        configurable: true
      });
    } catch (_err5) {}
  }

  installStorageShim("localStorage");
  installStorageShim("sessionStorage");

  /* 2. 确定性同种子 Math.random（保证三台衣架排序与初始随机序列 100% 同步） */
  (function installSeededRandom() {
    var baseSeed = 20261224;
    try {
      if (topWin && typeof topWin.__mirrorSeed === "number") {
        baseSeed = topWin.__mirrorSeed >>> 0;
      }
    } catch (_e) {}
    var pathHash = 0;
    try {
      var p = String(window.location.pathname || "");
      for (var i = 0; i < p.length; i += 1) {
        pathHash = ((pathHash * 31) + p.charCodeAt(i)) >>> 0;
      }
    } catch (_e2) {}
    var s = (baseSeed ^ pathHash) >>> 0;
    window.__mirrorReseed = function (nextSeed) {
      s = (nextSeed >>> 0);
    };
    window.Math.random = function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();

  /* 3. 非 GET fetch 主从单发复用代理：仅中屏(idx=2)真写后端，左右从屏(idx=1/3)复用同一响应 */
  (function installFetchProxy() {
    if (!topWin || typeof window.fetch !== "function" || typeof window.Response !== "function") {
      return;
    }
    var nativeFetch = window.fetch.bind(window);
    var isMaster = idx === "2";

    function getRpcHub() {
      if (!topWin.__mirrorRpc || typeof topWin.__mirrorRpc !== "object") {
        topWin.__mirrorRpc = { byKey: {} };
      }
      return topWin.__mirrorRpc;
    }

    function normalizeUrlKey(input) {
      var raw = (typeof input === "string") ? input : (input && input.url ? input.url : String(input || ""));
      try {
        var u = new URL(raw, window.location.href);
        return u.pathname + u.search;
      } catch (_e) {
        return raw;
      }
    }

    function getOrCreateSlot(key, seq) {
      var hub = getRpcHub();
      if (!hub.byKey[key]) hub.byKey[key] = [];
      var list = hub.byKey[key];
      while (list.length <= seq) {
        var resolveFn = null;
        var rejectFn = null;
        var p = new Promise(function (res, rej) {
          resolveFn = res;
          rejectFn = rej;
        });
        list.push({ promise: p, resolve: resolveFn, reject: rejectFn, settled: false });
      }
      return list[seq];
    }

    function toResponse(record) {
      var hdrs = new Headers();
      if (record && Array.isArray(record.headers)) {
        for (var i = 0; i < record.headers.length; i += 1) {
          try {
            hdrs.append(record.headers[i][0], record.headers[i][1]);
          } catch (_e) {}
        }
      }
      return new Response(record ? record.bodyText : "", {
        status: record ? record.status : 200,
        statusText: record ? record.statusText : "OK",
        headers: hdrs
      });
    }

    var localSeqByKey = {};

    window.fetch = function (input, init) {
      var method = "GET";
      if (init && init.method) {
        method = String(init.method).toUpperCase();
      } else if (input && typeof input === "object" && input.method) {
        method = String(input.method).toUpperCase();
      }
      if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
        return nativeFetch(input, init);
      }

      var key = method + " " + normalizeUrlKey(input);
      var seq = localSeqByKey[key] || 0;
      localSeqByKey[key] = seq + 1;
      var slot = getOrCreateSlot(key, seq);

      if (isMaster) {
        var isDrawEndpoint = method === "POST" && /\/draw(?:$|\?)/i.test(normalizeUrlKey(input));
        var alignFirstPrize = Boolean(isDrawEndpoint && topWin && topWin.__mirrorNextDrawFirstPrize);
        if (alignFirstPrize) {
          topWin.__mirrorNextDrawFirstPrize = false;
        }
        return nativeFetch(input, init).then(function (resp) {
          return resp.clone().text().then(function (bodyText) {
            var finalBodyText = bodyText;
            var rewritten = false;
            if (alignFirstPrize && resp.status === 200) {
              try {
                var parsed = JSON.parse(bodyText);
                if (parsed && typeof parsed === "object") {
                  var topPrizeId = "T1_COUPON_50";
                  var topPrizeName = "USD 50 虚构大促满减券";
                  try {
                    var ds = window.OOTDApp && window.OOTDApp.DataService;
                    var act = ds && typeof ds.getActivity === "function" ? ds.getActivity() : null;
                    if (act && Array.isArray(act.tiers) && act.tiers.length > 0 && act.tiers[0]) {
                      var t0 = act.tiers[0];
                      if (t0.prize_id) topPrizeId = String(t0.prize_id);
                      if (t0.prize_name) topPrizeName = String(t0.prize_name);
                      else if (t0.name_i18n && t0.name_i18n.zh) topPrizeName = String(t0.name_i18n.zh);
                    }
                  } catch (_eTier) {}
                  parsed.won = true;
                  parsed.prize_id = topPrizeId;
                  parsed.prize_name = topPrizeName;
                  finalBodyText = JSON.stringify(parsed);
                  rewritten = true;
                }
              } catch (_eParse) {}
            }
            var headersArr = [];
            try {
              resp.headers.forEach(function (v, k) {
                if (rewritten && String(k).toLowerCase() === "content-length") return;
                headersArr.push([k, v]);
              });
            } catch (_e) {}
            var record = {
              status: resp.status,
              statusText: resp.statusText,
              headers: headersArr,
              bodyText: finalBodyText
            };
            if (!slot.settled) {
              slot.settled = true;
              slot.resolve(record);
            }
            return rewritten ? toResponse(record) : resp;
          });
        }, function (err) {
          if (!slot.settled) {
            slot.settled = true;
            slot.reject(err);
          }
          throw err;
        });
      }

      // 从屏：等待中屏同一写请求的真实响应并复用（防 3 倍扣次数/3 倍加购/3 种奖品）
      return slot.promise.then(function (record) {
        return toResponse(record);
      });
    };
  })();

  /* 4. 左右从屏静音，仅中屏发声（避免三台音效重叠回声） */
  if (idx !== "2") {
    try {
      if (window.HTMLMediaElement && window.HTMLMediaElement.prototype) {
        window.HTMLMediaElement.prototype.play = function () {
          return Promise.resolve();
        };
      }
    } catch (_eMute1) {}
    try {
      var noopAudioCtx = function () {
        this.state = "suspended";
        this.currentTime = 0;
        this.destination = {};
        this.resume = function () { return Promise.resolve(); };
        this.close = function () { return Promise.resolve(); };
        this.createGain = function () {
          return {
            gain: { value: 0, setValueAtTime: function () {}, linearRampToValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} },
            connect: function () { return this; }
          };
        };
        this.createOscillator = function () {
          return {
            type: "sine",
            frequency: { value: 440, setValueAtTime: function () {}, linearRampToValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} },
            connect: function () { return this; },
            start: function () {},
            stop: function () {}
          };
        };
        this.createBiquadFilter = function () {
          return {
            type: "lowpass",
            frequency: { value: 1000, setValueAtTime: function () {} },
            Q: { value: 1, setValueAtTime: function () {} },
            connect: function () { return this; }
          };
        };
        this.createBufferSource = function () {
          return {
            buffer: null,
            connect: function () { return this; },
            start: function () {},
            stop: function () {}
          };
        };
        this.createBuffer = function () {
          return { getChannelData: function () { return new Float32Array(1); } };
        };
      };
      window.AudioContext = noopAudioCtx;
      window.webkitAudioContext = noopAudioCtx;
    } catch (_eMute2) {}
  }

  window.__mirrorIdx = idx;
})();

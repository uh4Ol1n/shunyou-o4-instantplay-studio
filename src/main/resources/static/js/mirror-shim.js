/* 演示版抽奖策略辅助（仅存在于 show 演示分支，finals/dev 决赛版不含此文件）：
 * 每次演示会话中，第 1 次拆礼盒（无论点哪一个礼盒）必定抽中当前活动一等奖；
 * 第 2 次及以后全部完全走后端真实随机概率（或本地原生随机）。
 */
(function () {
  var FIRST_DRAW_DONE_KEY = "ootd_demo_first_draw_done_v1";
  var firstDrawUsed = false;
  try {
    if (window.sessionStorage && window.sessionStorage.getItem(FIRST_DRAW_DONE_KEY) === "1") {
      firstDrawUsed = true;
    }
  } catch (_err) {}

  function markFirstDrawUsed() {
    firstDrawUsed = true;
    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem(FIRST_DRAW_DONE_KEY, "1");
      }
    } catch (_err2) {}
  }

  var nextDrawFirstPrize = false;
  var nativeRandom = Math.random;

  function seedMockFirstPrizeOnce() {
    var s = 7 >>> 0;
    var calls = 0;
    window.Math.random = function () {
      calls += 1;
      if (calls > 20) {
        window.Math.random = nativeRandom;
        return nativeRandom();
      }
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    window.setTimeout(function () {
      window.Math.random = nativeRandom;
    }, 800);
  }

  document.addEventListener("click", function (e) {
    var el = e.target;
    if (!el || el.nodeType !== 1 || typeof el.closest !== "function") return;
    var box = el.closest(".gift-shell-box[data-box-idx]");
    if (!box) return;
    if (!firstDrawUsed) {
      nextDrawFirstPrize = true;
      seedMockFirstPrizeOnce();
      // mock 模式不走 /api/draw，点击即视为消耗首次必中
      var search = window.location && window.location.search ? window.location.search : "";
      if (/(?:[?&])mode=mock(?:&|$)/i.test(search)) {
        markFirstDrawUsed();
      }
    } else {
      nextDrawFirstPrize = false;
      window.Math.random = nativeRandom;
    }
  }, true);

  if (typeof window.fetch === "function" && typeof window.Response === "function") {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var method = "GET";
      if (init && init.method) method = String(init.method).toUpperCase();
      else if (input && typeof input === "object" && input.method) method = String(input.method).toUpperCase();

      var rawUrl = (typeof input === "string") ? input : (input && input.url ? input.url : "");
      var isDraw = method === "POST" && /\/draw(?:$|\?)/i.test(rawUrl);
      if (!isDraw || firstDrawUsed || !nextDrawFirstPrize) {
        return nativeFetch(input, init);
      }
      nextDrawFirstPrize = false;

      return nativeFetch(input, init).then(function (resp) {
        if (resp.status !== 200) return resp;
        markFirstDrawUsed();
        return resp.clone().text().then(function (bodyText) {
          try {
            var parsed = JSON.parse(bodyText);
            if (!parsed || typeof parsed !== "object") return resp;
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
            var hdrs = new Headers();
            resp.headers.forEach(function (v, k) {
              if (String(k).toLowerCase() !== "content-length") {
                try { hdrs.append(k, v); } catch (_eH) {}
              }
            });
            return new Response(JSON.stringify(parsed), {
              status: resp.status,
              statusText: resp.statusText,
              headers: hdrs
            });
          } catch (_eParse) {
            return resp;
          }
        });
      });
    };
  }
})();
